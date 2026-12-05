"""Bailey-Welch Wave MILP optimizer and mid-day re-optimizer using SciPy HiGHS."""

from __future__ import annotations

import csv
import logging
import os
import sys
import time
from collections import defaultdict
from datetime import date
from pathlib import Path
from typing import Any, Sequence

import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp
from scipy.sparse import csc_matrix

if __package__ in (None, ""):
    _project_root = str(Path(__file__).resolve().parents[2])
    if _project_root not in sys.path:
        sys.path.insert(0, _project_root)

from app.schemas import (
    CaseInput,
    ReoptimizeRequest,
    SidecarCaseInput,
    SidecarReoptimizeRequest,
    SidecarSolveRequest,
    SidecarSolveResponse,
    SidecarWaveSlotDto,
    SolveWavesRequest,
    SolveWavesResponse,
)
from app.solver.baselines import (
    evaluate_milp_metrics,
    evaluate_per_court_greedy,
    evaluate_static_1030,
)
from app.solver.generator import (
    DEFAULT_DOCKET_CSV_PATH,
    count_advocate_clashes,
    count_vc_blocks,
)

logger = logging.getLogger("nyayataranga.solver")

# 6 arrival waves: 10:30, 11:30, 12:30, 14:00, 15:00, 16:00.
WAVE_START_TIMES: tuple[str, ...] = (
    "10:30",
    "11:30",
    "12:30",
    "14:00",
    "15:00",
    "16:00",
)
NUM_WAVES: int = len(WAVE_START_TIMES)

# Bailey-Welch 1.10x wave buffer per court (60 min * 1.10 = 66 min).
BAILEY_WELCH_WAVE_MINUTES: int = 66

# Calibrated time-decay weights α_w (Playbook Sec 4) + Tier-1 morning boost γ = 1.25.
WAVE_WEIGHTS: tuple[float, ...] = (1.00, 0.96, 0.92, 0.88, 0.84, 0.80)
TIER1_MORNING_BOOST: float = 1.25

DEFAULT_TIER_WEIGHTS: dict[int, float] = {1: 750.0, 2: 105.0, 3: 14.0, 4: 1.0}
DEFAULT_LAMBDA_HOP: float = 0.20
SOLVE_TIME_LIMIT_SEC: float = 1.25
REOPT_TIME_LIMIT_SEC: float = 0.45
SOLVE_MIP_REL_GAP: float = 0.01
REOPT_MIP_REL_GAP: float = 0.02

GENERIC_PROSECUTORS: frozenset[str] = frozenset(
    {
        "PP",
        "APP",
        "P P",
        "A P P",
        "STATE",
        "STATE OF ODISHA",
        "PUBLIC PROSECUTOR",
        "ADDL PP",
        "GOVT PLEADER",
        "UNREPRESENTED",
    }
)

STAGE_MATURITY: dict[str, float] = {
    "ARGUMENTS": 1.0,
    "FINAL_ARGS": 1.0,
    "EVIDENCE": 0.7,
    "BAIL": 0.6,
    "URGENT": 0.6,
    "CHARGE": 0.4,
    "IA": 0.3,
    "APPEARANCE": 0.1,
    "NOTICE": 0.1,
    "ADMISSION": 0.1,
}

_STAGE_FALLBACK_MINUTES: dict[str, int] = {
    "APPEARANCE": 6,
    "NOTICE": 6,
    "ADMISSION": 6,
    "BAIL": 15,
    "URGENT": 15,
    "CHARGE": 18,
    "IA": 15,
    "EVIDENCE": 30,
    "FINAL_ARGS": 35,
    "ARGUMENTS": 35,
}


def _get_default_vc_booth_cap() -> int:
    raw = os.getenv("DEFAULT_VC_BOOTH_CAP", "3")
    try:
        return max(1, int(raw))
    except ValueError:
        return 3


def _normalize_advocate(advocate: str) -> str:
    return " ".join(advocate.strip().upper().split())


def _is_generic_prosecutor(advocate: str) -> bool:
    norm = " ".join(advocate.strip().upper().replace(".", " ").split())
    return norm in GENERIC_PROSECUTORS


def _effective_advocates(case: CaseInput) -> list[str]:
    """Return normalized deduplicated named advocates, treating explicit [] as empty."""
    if case.advocate_ids is not None:
        raw = case.advocate_ids
    else:
        raw = [case.advocate_id] if case.advocate_id else []
    seen: list[str] = []
    for adv in raw:
        norm = _normalize_advocate(adv)
        if norm and not _is_generic_prosecutor(norm) and norm not in seen:
            seen.append(norm)
    return seen


def _priority_weight(case: CaseInput, tier_weights: dict[str | int, float]) -> float:
    default_val = DEFAULT_TIER_WEIGHTS.get(case.urgency_tier, 1.0)
    raw = tier_weights.get(
        str(case.urgency_tier),
        tier_weights.get(case.urgency_tier, default_val),
    )
    tier_base = max(0.01, float(raw))
    current_year = date.today().year
    age_norm = min(max(current_year - case.filing_year, 0) / 10.0, 1.0)
    adj_norm = min(max(case.adjournments_used, 0) / 5.0, 1.0)
    stage_mat = STAGE_MATURITY.get(case.stage.strip().upper(), 0.1)
    tie_break = 0.40 * age_norm + 0.35 * adj_norm + 0.20 * stage_mat
    return tier_base + tie_break


def _duration_factor(est_minutes: int) -> float:
    return 0.995 * (max(1, est_minutes) / 15.0) + 0.005


def _build_schedule_reason(case: CaseInput) -> str:
    current_year = date.today().year
    parts: list[str] = [f"Tier {case.urgency_tier}"]
    if case.needs_jail_vc:
        parts.append("Custody/Jail-VC")
    elif case.urgency_tier == 1:
        parts.append("Urgent/Bail")
    if case.filing_year <= current_year - 5:
        parts.append(f"{case.filing_year} arrear")
    if case.adjournments_used > 0:
        noun = "adjournment" if case.adjournments_used == 1 else "adjournments"
        parts.append(f"{case.adjournments_used} prior {noun}")
    upper_stage = case.stage.strip().upper()
    if upper_stage in {"ARGUMENTS", "FINAL_ARGS", "EVIDENCE"}:
        label = "Arguments" if upper_stage == "FINAL_ARGS" else case.stage.strip().title()
        parts.append(f"mature stage ({label})")
    return " • ".join(parts)


def _greedy_fallback(
    cases: Sequence[CaseInput],
    tier_weights: dict[str | int, float],
    vc_booth_cap: int,
    wave_indices: Sequence[int],
    court_wave_caps: dict[tuple[str, int], int],
    min_wave_by_cnr: dict[str, int],
    pinned_cnr_wave: dict[str, int] | None = None,
    default_wave_cap: int = BAILEY_WELCH_WAVE_MINUTES,
) -> dict[int, list[dict[str, Any]]]:
    """Constraint-aware greedy fallback if HiGHS terminates without an integer point."""
    buckets: dict[int, list[dict[str, Any]]] = {w: [] for w in wave_indices}
    adv_court_in_wave: dict[tuple[str, int], str] = {}
    vc_in_wave: dict[int, int] = {w: 0 for w in wave_indices}
    court_mins: dict[tuple[str, int], int] = defaultdict(int)
    pins = pinned_cnr_wave or {}

    ordered = sorted(
        cases,
        key=lambda c: (
            0 if c.cnr in pins else 1,
            0 if c.notified_locked else 1,
            -_priority_weight(c, tier_weights),
            c.est_minutes,
            c.cnr,
        ),
    )
    for case in ordered:
        advs = _effective_advocates(case)
        dumped = case.model_dump()
        dumped["schedule_reason"] = _build_schedule_reason(case)
        if case.cnr in pins:
            pinned_w = pins[case.cnr]
            if pinned_w in buckets:
                buckets[pinned_w].append(dumped)
                for adv in advs:
                    adv_court_in_wave[(adv, pinned_w)] = case.court_id
                if case.needs_jail_vc:
                    vc_in_wave[pinned_w] += 1
                court_mins[(case.court_id, pinned_w)] += case.est_minutes
            continue
        min_w = min_wave_by_cnr.get(case.cnr, wave_indices[0])
        if case.notified_locked and case.notified_wave is not None:
            clamped_nw = max(0, min(NUM_WAVES - 1, case.notified_wave))
            min_w = max(min_w, clamped_nw)
        for w in wave_indices:
            if w < min_w:
                continue
            if any(
                adv_court_in_wave.get((adv, w)) not in (None, case.court_id)
                for adv in advs
            ):
                continue
            if case.needs_jail_vc and vc_in_wave[w] >= vc_booth_cap:
                continue
            cap = court_wave_caps.get((case.court_id, w), default_wave_cap)
            if court_mins[(case.court_id, w)] + case.est_minutes > cap:
                continue

            buckets[w].append(dumped)
            for adv in advs:
                adv_court_in_wave[(adv, w)] = case.court_id
            if case.needs_jail_vc:
                vc_in_wave[w] += 1
            court_mins[(case.court_id, w)] += case.est_minutes
            break
    return buckets


def _run_bailey_welch_milp(
    cases: Sequence[CaseInput],
    tier_weights: dict[str | int, float],
    vc_booth_cap: int,
    wave_indices: Sequence[int],
    time_limit_sec: float,
    mip_rel_gap: float = SOLVE_MIP_REL_GAP,
    court_wave_caps: dict[tuple[str, int], int] | None = None,
    min_wave_by_cnr: dict[str, int] | None = None,
    pinned_cnr_wave: dict[str, int] | None = None,
    default_wave_cap: int = BAILEY_WELCH_WAVE_MINUTES,
) -> tuple[list[dict[str, Any]], int, float]:
    """Solve Bailey-Welch wave assignment MILP and return (waves, solver_status, mip_gap)."""
    wave_indices = list(wave_indices)
    if not wave_indices:
        return [], 0, 0.0

    if not cases:
        return (
            [
                {
                    "wave_index": w,
                    "start_time": WAVE_START_TIMES[w],
                    "total_minutes": 0,
                    "vc_count": 0,
                    "cases": [],
                }
                for w in wave_indices
            ],
            0,
            0.0,
        )

    n_cases = len(cases)
    n_waves = len(wave_indices)
    caps = court_wave_caps or {}
    min_waves = min_wave_by_cnr or {}
    pinned = pinned_cnr_wave or {}

    # Active (advocate, court) pairs appearing in cases; generic prosecutors excluded.
    case_advocates = [_effective_advocates(c) for c in cases]
    adv_court_pairs = sorted(
        {(adv, c.court_id) for c, advs in zip(cases, case_advocates) for adv in advs}
    )
    pair_idx_map = {pair: idx for idx, pair in enumerate(adv_court_pairs)}
    n_pairs = len(adv_court_pairs)

    n_x = n_cases * n_waves
    n_y = n_pairs * n_waves
    n_vars = n_x + n_y

    weights = [_priority_weight(c, tier_weights) for c in cases]
    # Keep lambda_hop bounded in [0.15, 0.25] so lawyer clustering never overrides tier or age.
    lambda_hop = min(0.25, max(0.15, DEFAULT_LAMBDA_HOP))

    costs = np.zeros(n_vars, dtype=float)
    lb = np.zeros(n_vars, dtype=float)
    ub = np.ones(n_vars, dtype=float)

    for i, case in enumerate(cases):
        min_w = min_waves.get(case.cnr, wave_indices[0])
        if case.notified_locked and case.notified_wave is not None:
            clamped_nw = max(0, min(NUM_WAVES - 1, case.notified_wave))
            min_w = max(min_w, clamped_nw)
        pin_w = pinned.get(case.cnr)
        is_tier1 = case.urgency_tier == 1
        dur_factor = _duration_factor(case.est_minutes)
        for p_idx, w in enumerate(wave_indices):
            var_col = i * n_waves + p_idx
            a_w = WAVE_WEIGHTS[w]
            gamma = TIER1_MORNING_BOOST if (is_tier1 and w in (0, 1)) else 1.0
            costs[var_col] = -(a_w * gamma * weights[i] * dur_factor)
            if w < min_w and pin_w != w:
                ub[var_col] = 0.0
            if pin_w is not None:
                if w == pin_w:
                    lb[var_col] = 1.0
                else:
                    ub[var_col] = 0.0

    # +lambda_hop in minimization == -lambda_hop in maximization.
    costs[n_x:] = lambda_hop

    # Build sparse constraint matrix in COO lists for fast CSC assembly.
    rows: list[int] = []
    cols: list[int] = []
    data: list[float] = []
    c_lb: list[float] = []
    c_ub: list[float] = []
    row_idx = 0

    def add_row(entries: Sequence[tuple[int, float]], lower: float, upper: float) -> None:
        nonlocal row_idx
        for col, val in entries:
            rows.append(row_idx)
            cols.append(col)
            data.append(val)
        c_lb.append(lower)
        c_ub.append(upper)
        row_idx += 1

    # 1. Each ready case scheduled at most once: sum_w x[i, w] <= 1.
    for i in range(n_cases):
        base = i * n_waves
        add_row([(base + p, 1.0) for p in range(n_waves)], 0.0, 1.0)

    # 2. Bailey-Welch 1.10x wave buffer per court: sum_{i in court c} est_minutes[i] * x[i, w] <= cap.
    cases_by_court: dict[str, list[int]] = defaultdict(list)
    for i, case in enumerate(cases):
        cases_by_court[case.court_id].append(i)

    for court_id in sorted(cases_by_court.keys()):
        c_indices = cases_by_court[court_id]
        for p_idx, w in enumerate(wave_indices):
            cap = float(caps.get((court_id, w), default_wave_cap))
            entries = [(i * n_waves + p_idx, float(cases[i].est_minutes)) for i in c_indices]
            add_row(entries, -np.inf, max(0.0, cap))

    # 3a. Link case assignment to advocate presence: x[i, w] - y[a, court(i), w] <= 0 for every named advocate.
    for i, case in enumerate(cases):
        for adv in case_advocates[i]:
            pair_id = pair_idx_map[(adv, case.court_id)]
            for p_idx in range(n_waves):
                x_col = i * n_waves + p_idx
                y_col = n_x + pair_id * n_waves + p_idx
                add_row([(x_col, 1.0), (y_col, -1.0)], -np.inf, 0.0)

    # 3b. Zero cross-court advocate clashes: sum_c y[a, c, w] <= 1 for every advocate a and wave w.
    pairs_by_advocate: dict[str, list[int]] = defaultdict(list)
    for pair_id, (adv_id, _) in enumerate(adv_court_pairs):
        pairs_by_advocate[adv_id].append(pair_id)

    for adv_id in sorted(pairs_by_advocate.keys()):
        pair_ids = pairs_by_advocate[adv_id]
        for p_idx in range(n_waves):
            entries = [(n_x + pid * n_waves + p_idx, 1.0) for pid in pair_ids]
            add_row(entries, -np.inf, 1.0)

    # 4. Shared Jail-VC booth cap: sum_{i needs_jail_vc} x[i, w] <= vc_booth_cap.
    vc_indices = [i for i, c in enumerate(cases) if c.needs_jail_vc]
    if vc_indices:
        for p_idx in range(n_waves):
            entries = [(i * n_waves + p_idx, 1.0) for i in vc_indices]
            add_row(entries, -np.inf, float(vc_booth_cap))

    a_matrix = csc_matrix((data, (rows, cols)), shape=(row_idx, n_vars), dtype=float)
    constraint = LinearConstraint(a_matrix, np.array(c_lb, dtype=float), np.array(c_ub, dtype=float))

    result = milp(
        c=costs,
        integrality=np.ones(n_vars, dtype=int),
        bounds=Bounds(lb, ub),
        constraints=constraint,
        options={"time_limit": time_limit_sec, "mip_rel_gap": mip_rel_gap, "presolve": True},
    )

    solver_status = int(getattr(result, "status", 0))
    raw_gap = getattr(result, "mip_gap", None)
    if raw_gap is not None:
        gap_val = float(raw_gap)
        mip_gap = round(max(0.0, gap_val), 6) if np.isfinite(gap_val) else 0.0
    else:
        mip_gap = 0.0

    if result.x is not None:
        sol = np.rint(result.x[:n_x]).astype(int)
        wave_buckets: dict[int, list[dict[str, Any]]] = {w: [] for w in wave_indices}
        for i, case in enumerate(cases):
            for p_idx, w in enumerate(wave_indices):
                if sol[i * n_waves + p_idx] == 1:
                    dumped = case.model_dump()
                    dumped["schedule_reason"] = _build_schedule_reason(case)
                    wave_buckets[w].append(dumped)
                    break
    else:
        wave_buckets = _greedy_fallback(
            cases=cases,
            tier_weights=tier_weights,
            vc_booth_cap=vc_booth_cap,
            wave_indices=wave_indices,
            court_wave_caps=caps,
            min_wave_by_cnr=min_waves,
            pinned_cnr_wave=pinned,
            default_wave_cap=default_wave_cap,
        )

    waves: list[dict[str, Any]] = []
    for w in wave_indices:
        bucket = wave_buckets[w]
        waves.append(
            {
                "wave_index": w,
                "start_time": WAVE_START_TIMES[w],
                "total_minutes": sum(item["est_minutes"] for item in bucket),
                "vc_count": sum(1 for item in bucket if item["needs_jail_vc"]),
                "cases": bucket,
            }
        )
    return waves, solver_status, mip_gap


def solve_waves(request: SolveWavesRequest) -> SolveWavesResponse:
    """Solve 6-wave Bailey-Welch court schedule allocation using HiGHS MILP."""
    start = time.perf_counter()

    ready_cases = [
        c
        for c in request.cases
        if c.readiness_status == "READY" and c.status not in {"HEARD", "ADJOURNED"}
    ]
    passover_count = len(request.cases) - len(ready_cases)

    static_metrics = evaluate_static_1030(ready_cases, vc_booth_cap=request.vc_booth_cap)
    greedy_metrics = evaluate_per_court_greedy(ready_cases, vc_booth_cap=request.vc_booth_cap)

    waves, solver_status, mip_gap = _run_bailey_welch_milp(
        cases=ready_cases,
        tier_weights=request.tier_weights,
        vc_booth_cap=request.vc_booth_cap,
        wave_indices=range(NUM_WAVES),
        time_limit_sec=SOLVE_TIME_LIMIT_SEC,
        mip_rel_gap=SOLVE_MIP_REL_GAP,
    )
    milp_metrics = evaluate_milp_metrics(waves, ready_cases, vc_booth_cap=request.vc_booth_cap)
    elapsed_ms = max(0.0, (time.perf_counter() - start) * 1000.0)
    logger.info(
        "[MILP] Solved %d ready cases in %.1f ms (clashes: %s -> %s, blocks: %s -> %s)",
        len(ready_cases),
        elapsed_ms,
        static_metrics["clashes"],
        milp_metrics["clashes"],
        static_metrics["vc_blocks"],
        milp_metrics["vc_blocks"],
    )
    return SolveWavesResponse(
        solve_time_ms=round(elapsed_ms, 3),
        status=solver_status,
        mip_gap=mip_gap,
        clashes_before=int(static_metrics["clashes"]),
        clashes_after=int(milp_metrics["clashes"]),
        blocks_before=int(static_metrics["vc_blocks"]),
        blocks_after=int(milp_metrics["vc_blocks"]),
        ready_count=len(ready_cases),
        passover_count=passover_count,
        baselines={
            "static": static_metrics,
            "greedy": greedy_metrics,
            "milp": {k: v for k, v in milp_metrics.items() if k != "overflow_cases"},
        },
        waves=waves,
    )


def reoptimize_waves(
    request: ReoptimizeRequest,
    vc_booth_cap: int | None = None,
) -> SolveWavesResponse:
    """Re-optimize remaining waves after OVERRUN, EARLY_FINISH, or HRMS_RESCHEDULE."""
    start = time.perf_counter()
    effective_vc_cap = (
        max(1, vc_booth_cap) if vc_booth_cap is not None else _get_default_vc_booth_cap()
    )

    if request.current_wave_index >= NUM_WAVES:
        raise ValueError(
            f"current_wave_index must be between 0 and {NUM_WAVES - 1}"
        )

    remaining_wave_indices = list(range(request.current_wave_index, NUM_WAVES))
    remaining_input_waves: list[dict[str, Any]] = []
    remaining_cases: list[CaseInput] = []
    standby_candidates: list[CaseInput] = []
    standby_set = set(request.standby_cnrs)
    locked_set = set(request.locked_cnrs)
    original_wave_by_cnr: dict[str, int | None] = {}
    affected_dropped: list[str] = []

    min_wave_by_cnr: dict[str, int] = {}
    pinned_cnr_wave: dict[str, int] = {}

    for wave in request.current_schedule:
        wave_idx = int(wave.get("wave_index", 0))
        raw_cases = list(wave.get("cases", []))

        if wave_idx < request.current_wave_index:
            # Past waves may still hold standby candidates if tagged STANDBY/UNREADY.
            for item in raw_cases:
                case = CaseInput(**item)
                if case.cnr in standby_set and (
                    case.status == "STANDBY" or case.readiness_status == "UNREADY"
                ):
                    original_wave_by_cnr[case.cnr] = wave_idx
                    standby_candidates.append(case)
            continue

        remaining_input_waves.append({**wave, "wave_index": wave_idx, "cases": raw_cases})
        for item in raw_cases:
            case = CaseInput(**item)
            if (
                request.disruption_type == "HRMS_RESCHEDULE"
                and request.affected_cnr
                and case.cnr == request.affected_cnr
            ):
                original_wave_by_cnr[case.cnr] = wave_idx
                affected_dropped.append(case.cnr)
                continue
            if case.cnr in standby_set and (
                case.status == "STANDBY" or case.readiness_status == "UNREADY"
            ):
                original_wave_by_cnr[case.cnr] = wave_idx
                standby_candidates.append(case)
                continue

            original_wave_by_cnr[case.cnr] = wave_idx
            if case.notified_locked or case.cnr in locked_set:
                # Trust Guarantee: notified_locked / locked_cnrs cases MUST NEVER move earlier.
                min_wave_by_cnr[case.cnr] = max(wave_idx, request.current_wave_index)
            if case.status == "HEARD":
                # Completed hearings remain pinned to their recorded wave.
                pinned_cnr_wave[case.cnr] = wave_idx
            remaining_cases.append(case)

    clashes_before = count_advocate_clashes(remaining_input_waves)
    blocks_before = count_vc_blocks(remaining_input_waves, effective_vc_cap)

    court_wave_caps: dict[tuple[str, int], int] = {}
    current_w = request.current_wave_index
    pulled_cnr: str | None = None

    heard_mins_current = sum(
        c.est_minutes
        for c in remaining_cases
        if c.court_id == request.court_id
        and c.status == "HEARD"
        and pinned_cnr_wave.get(c.cnr) == current_w
    )

    if request.disruption_type == "OVERRUN":
        overrun = max(0, request.delta_min)
        court_wave_caps[(request.court_id, current_w)] = max(
            heard_mins_current, BAILEY_WELCH_WAVE_MINUTES - overrun
        )
    elif request.disruption_type == "HRMS_RESCHEDULE" and not request.affected_cnr:
        # Judge unavailable in current wave for court_id; shift unlocked cases to later waves.
        court_wave_caps[(request.court_id, current_w)] = heard_mins_current
    elif request.disruption_type == "EARLY_FINISH":
        freed_minutes = abs(request.delta_min)
        # Current wave advocates/courts already occupying current_w (for clash & load checks).
        current_court_used = sum(
            c.est_minutes
            for w_dict in remaining_input_waves
            if int(w_dict.get("wave_index", -1)) == current_w
            for c in [CaseInput(**item) for item in w_dict.get("cases", [])]
            if c.court_id == request.court_id and c.cnr not in standby_set
        )
        current_w_adv_courts: dict[str, set[str]] = defaultdict(set)
        current_w_vc = 0
        for w_dict in remaining_input_waves:
            if int(w_dict.get("wave_index", -1)) == current_w:
                for item in w_dict.get("cases", []):
                    c = CaseInput(**item)
                    if c.cnr not in standby_set:
                        for adv in _effective_advocates(c):
                            current_w_adv_courts[adv].add(c.court_id)
                        if c.needs_jail_vc:
                            current_w_vc += 1

        # Select the highest-priority checked-in standby case that fits freed_minutes without a clash.
        sorted_standby = sorted(
            standby_candidates,
            key=lambda c: (
                0 if c.court_id == request.court_id else 1,
                -_priority_weight(c, DEFAULT_TIER_WEIGHTS),
                -c.est_minutes,
            ),
        )
        for cand in sorted_standby:
            if cand.court_id != request.court_id:
                continue
            if cand.est_minutes > freed_minutes:
                continue
            if any(
                c_id != cand.court_id
                for adv in _effective_advocates(cand)
                for c_id in current_w_adv_courts.get(adv, set())
            ):
                continue
            if cand.needs_jail_vc and current_w_vc >= effective_vc_cap:
                continue

            promoted = cand.model_copy(
                update={"readiness_status": "READY", "status": "SCHEDULED"}
            )
            remaining_cases.append(promoted)
            pinned_cnr_wave[promoted.cnr] = current_w
            pulled_cnr = promoted.cnr
            court_wave_caps[(request.court_id, current_w)] = max(
                BAILEY_WELCH_WAVE_MINUTES,
                current_court_used + promoted.est_minutes,
            )
            break

        if pulled_cnr is None and freed_minutes > 0:
            court_wave_caps[(request.court_id, current_w)] = (
                BAILEY_WELCH_WAVE_MINUTES + freed_minutes
            )

    # Cap remaining runtime so reoptimize stays well under 600 ms.
    elapsed_so_far_sec = time.perf_counter() - start
    remaining_budget_sec = max(0.05, REOPT_TIME_LIMIT_SEC - elapsed_so_far_sec)

    waves, solver_status, mip_gap = _run_bailey_welch_milp(
        cases=remaining_cases,
        tier_weights=DEFAULT_TIER_WEIGHTS,
        vc_booth_cap=effective_vc_cap,
        wave_indices=remaining_wave_indices,
        time_limit_sec=remaining_budget_sec,
        mip_rel_gap=REOPT_MIP_REL_GAP,
        court_wave_caps=court_wave_caps,
        min_wave_by_cnr=min_wave_by_cnr,
        pinned_cnr_wave=pinned_cnr_wave,
    )

    final_wave_by_cnr: dict[str, int] = {}
    for w_dict in waves:
        w_idx = int(w_dict["wave_index"])
        for item in w_dict.get("cases", []):
            final_wave_by_cnr[str(item["cnr"])] = w_idx

    change_log: list[dict[str, Any]] = []
    for cnr, old_w in original_wave_by_cnr.items():
        if cnr in affected_dropped:
            change_log.append(
                {"cnr": cnr, "from_wave": old_w, "to_wave": None, "reason": "HRMS_RESCHEDULE"}
            )
            continue
        new_w = final_wave_by_cnr.get(cnr)
        if cnr == pulled_cnr and new_w is not None:
            change_log.append(
                {"cnr": cnr, "from_wave": old_w, "to_wave": new_w, "reason": "STANDBY_PULLED"}
            )
        elif cnr not in standby_set and new_w != old_w:
            reason = "OVERFLOW_OR_DEFERRED" if new_w is None else request.disruption_type
            change_log.append(
                {"cnr": cnr, "from_wave": old_w, "to_wave": new_w, "reason": reason}
            )

    clashes_after = count_advocate_clashes(waves)
    blocks_after = count_vc_blocks(waves, effective_vc_cap)
    scheduled_count = sum(len(w["cases"]) for w in waves)
    pulled_into_schedule = 1 if (pulled_cnr and pulled_cnr in final_wave_by_cnr) else 0
    unscheduled_standby = max(0, len(standby_set) - pulled_into_schedule)
    elapsed_ms = max(0.0, (time.perf_counter() - start) * 1000.0)

    return SolveWavesResponse(
        solve_time_ms=round(elapsed_ms, 3),
        status=solver_status,
        mip_gap=mip_gap,
        clashes_before=clashes_before,
        clashes_after=clashes_after,
        blocks_before=blocks_before,
        blocks_after=blocks_after,
        ready_count=scheduled_count,
        passover_count=unscheduled_standby,
        pulled_standby_cnr=pulled_cnr if pulled_cnr in final_wave_by_cnr else None,
        change_log=change_log,
        waves=waves,
    )


def _to_sidecar_slot(
    item: dict[str, Any],
    wave_idx: int,
    meta_by_cnr: dict[str, SidecarCaseInput | SidecarWaveSlotDto],
) -> SidecarWaveSlotDto:
    """Convert an internal wave case dictionary into a Java WaveSlotDto."""
    cnr = str(item["cnr"])
    meta = meta_by_cnr.get(cnr)
    if isinstance(meta, SidecarCaseInput):
        orig_tier = meta.urgencyTier
        orig_mins = meta.estMins
        adj_used = meta.adjournmentsUsed
        slot_id = f"slot-{cnr}-w{wave_idx}"
        prompt = None
        filing_year = meta.filingYear if meta.filingYear is not None else int(item.get("filing_year", date.today().year))
        stage = meta.stage or str(item.get("stage", "Hearing"))
    elif isinstance(meta, SidecarWaveSlotDto):
        orig_tier = meta.urgencyTier
        orig_mins = meta.estMins
        adj_used = meta.adjournmentsUsed
        slot_id = meta.slotId or f"slot-{cnr}-w{wave_idx}"
        prompt = meta.judgePrivateAdjournmentPrompt
        filing_year = meta.filingYear if meta.filingYear is not None else int(item.get("filing_year", date.today().year))
        stage = meta.stage or str(item.get("stage", "Hearing"))
    else:
        orig_tier = int(item.get("urgency_tier", 1))
        orig_mins = int(item.get("est_minutes", 15))
        adj_used = int(item.get("adjournments_used", 0))
        slot_id = f"slot-{cnr}-w{wave_idx}"
        prompt = None
        filing_year = int(item.get("filing_year", date.today().year))
        stage = str(item.get("stage", "Hearing"))

    return SidecarWaveSlotDto(
        slotId=slot_id,
        cnr=cnr,
        courtId=str(item["court_id"]),
        waveIndex=wave_idx,
        waveLabel=WAVE_START_TIMES[wave_idx],
        advocateId=str(item["advocate_id"]),
        urgencyTier=orig_tier,
        estMins=orig_mins,
        needsJailVc=bool(item.get("needs_jail_vc", False)),
        notifiedLocked=bool(item.get("notified_locked", False)),
        status=str(item.get("status", "SCHEDULED")),
        adjournmentsUsed=adj_used,
        judgePrivateAdjournmentPrompt=prompt,
        scheduleReason=item.get("schedule_reason") or (meta.scheduleReason if isinstance(meta, SidecarWaveSlotDto) else None),
        advocateIds=list(item["advocate_ids"]) if item.get("advocate_ids") is not None else (list(meta.advocateIds) if isinstance(meta, SidecarWaveSlotDto) and meta.advocateIds is not None else None),
        filingYear=filing_year,
        stage=stage,
    )


def solve_waves_sidecar(request: SidecarSolveRequest) -> SidecarSolveResponse:
    """Java MlSidecarClient adapter running Bailey-Welch MILP for /solve-waves."""
    start = time.perf_counter()
    if not request.cases:
        return SidecarSolveResponse(
            solveTimeMs=0,
            clashesBefore=0.0,
            clashesAfter=0.0,
            blocksBefore=0,
            blocksAfter=0,
            waitBeforeMin=0.0,
            waitAfterMin=0.0,
            effectiveHearingsBefore=0.0,
            effectiveHearingsAfter=0.0,
            pulledStandbyCnr=None,
            sourceMode="LIVE_ENGINE",
            waves=[],
            overflowCases=[],
        )

    deduped_map = {c.cnr: c for c in request.cases}
    unique_inputs = list(deduped_map.values())
    meta_by_cnr: dict[str, SidecarCaseInput | SidecarWaveSlotDto] = deduped_map  # type: ignore[assignment]
    solver_cases = [c.to_solver_case() for c in unique_inputs]
    ready_cases = [
        c
        for c in solver_cases
        if c.readiness_status == "READY" and c.status not in {"HEARD", "ADJOURNED"}
    ]
    wave_cap_min = max(1, int(round(60.0 * request.waveBuffer)))
    tier_weights: dict[str | int, float] = (
        dict(request.tierWeights) if request.tierWeights else dict(DEFAULT_TIER_WEIGHTS)
    )
    static_metrics = evaluate_static_1030(
        ready_cases, vc_booth_cap=request.vcBoothCap, wave_cap_min=wave_cap_min
    )
    greedy_metrics = evaluate_per_court_greedy(
        ready_cases, vc_booth_cap=request.vcBoothCap, wave_buffer=request.waveBuffer
    )

    waves, _, _ = _run_bailey_welch_milp(
        cases=ready_cases,
        tier_weights=tier_weights,
        vc_booth_cap=request.vcBoothCap,
        wave_indices=range(NUM_WAVES),
        time_limit_sec=SOLVE_TIME_LIMIT_SEC,
        mip_rel_gap=SOLVE_MIP_REL_GAP,
        default_wave_cap=wave_cap_min,
    )
    milp_metrics = evaluate_milp_metrics(waves, ready_cases, vc_booth_cap=request.vcBoothCap)

    flat_slots: list[SidecarWaveSlotDto] = []
    for wave in waves:
        wave_idx = int(wave["wave_index"])
        for item in wave.get("cases", []):
            flat_slots.append(_to_sidecar_slot(item, wave_idx, meta_by_cnr))

    overflow_cases = list(milp_metrics["overflow_cases"])
    elapsed_ms = max(0, int(round((time.perf_counter() - start) * 1000.0)))
    logger.info(
        "[MILP] Solved %d sidecar cases in %d ms (clashes: %s -> %s, blocks: %s -> %s)",
        len(ready_cases),
        elapsed_ms,
        static_metrics["clashes"],
        milp_metrics["clashes"],
        static_metrics["vc_blocks"],
        milp_metrics["vc_blocks"],
    )

    return SidecarSolveResponse(
        solveTimeMs=elapsed_ms,
        clashesBefore=float(static_metrics["clashes"]),
        clashesAfter=float(milp_metrics["clashes"]),
        blocksBefore=int(static_metrics["vc_blocks"]),
        blocksAfter=int(milp_metrics["vc_blocks"]),
        waitBeforeMin=float(static_metrics["avg_wait_min"]),
        waitAfterMin=float(milp_metrics["avg_wait_min"]),
        effectiveHearingsBefore=float(static_metrics["effective_hearings"]),
        effectiveHearingsAfter=float(milp_metrics["effective_hearings"]),
        pulledStandbyCnr=None,
        sourceMode="LIVE_ENGINE",
        baselines={
            "static": static_metrics,
            "greedy": greedy_metrics,
            "milp": {k: v for k, v in milp_metrics.items() if k != "overflow_cases"},
        },
        waves=flat_slots,
        overflowCases=overflow_cases,
    )


def reoptimize_sidecar(request: SidecarReoptimizeRequest) -> SidecarSolveResponse:
    """Java MlSidecarClient adapter running intra-day re-optimization for /reoptimize."""
    start = time.perf_counter()
    if not request.currentWaves and not request.standbyPoolCnrs:
        return SidecarSolveResponse(
            solveTimeMs=0,
            clashesBefore=0.0,
            clashesAfter=0.0,
            blocksBefore=0,
            blocksAfter=0,
            waitBeforeMin=0.0,
            waitAfterMin=0.0,
            effectiveHearingsBefore=0.0,
            effectiveHearingsAfter=0.0,
            pulledStandbyCnr=None,
            sourceMode="LIVE_ENGINE",
            waves=[],
            overflowCases=[],
        )

    meta_by_cnr: dict[str, SidecarCaseInput | SidecarWaveSlotDto] = {
        s.cnr: s for s in request.currentWaves
    }
    non_heard_waves = [
        s.waveIndex for s in request.currentWaves if s.status.upper() != "HEARD"
    ]
    current_wave_index = min(non_heard_waves) if non_heard_waves else 0

    past_slots = [s for s in request.currentWaves if s.waveIndex < current_wave_index]
    active_slots = [s for s in request.currentWaves if s.waveIndex >= current_wave_index]
    affected_overflow: list[str] = []

    def _slot_to_case(slot: SidecarWaveSlotDto) -> CaseInput:
        upper_status = slot.status.upper()
        readiness = (
            "UNREADY"
            if upper_status in {"STANDBY", "ADJOURNED", "OVERFLOW"}
            else "READY"
        )
        status_val: Any = (
            upper_status
            if upper_status in {"SCHEDULED", "STANDBY", "HEARD", "ADJOURNED"}
            else "ADJOURNED"
        )
        return CaseInput(
            cnr=slot.cnr,
            court_id=slot.courtId,
            case_type="CR_TRIAL",
            stage=slot.stage or "Hearing",
            advocate_id=slot.advocateId,
            advocate_ids=list(slot.advocateIds) if slot.advocateIds is not None else None,
            filing_year=slot.filingYear if slot.filingYear is not None else date.today().year,
            adjournments_used=slot.adjournmentsUsed,
            urgency_tier=min(4, max(1, slot.urgencyTier)),
            est_minutes=max(1, slot.estMins),
            needs_jail_vc=slot.needsJailVc,
            readiness_status=readiness,  # type: ignore[arg-type]
            notified_locked=slot.notifiedLocked,
            status=status_val,
        )

    buckets_by_wave: dict[int, list[dict[str, Any]]] = defaultdict(list)
    active_cases: list[CaseInput] = []
    seen_cnrs: set[str] = set()
    for slot in active_slots:
        if (
            request.disruptionType == "HRMS_RESCHEDULE"
            and request.affectedCnr
            and slot.cnr == request.affectedCnr
        ):
            affected_overflow.append(slot.cnr)
            continue
        case_obj = _slot_to_case(slot)
        active_cases.append(case_obj)
        buckets_by_wave[slot.waveIndex].append(case_obj.model_dump())
        seen_cnrs.add(slot.cnr)

    # Synthesize standby candidates if Java passed CNRs from moharir_checkins not yet in currentWaves.
    standby_wave = min(NUM_WAVES - 1, current_wave_index + 1)
    default_stby_mins = min(15, max(1, abs(request.deltaMin) or 15))
    for idx, cnr in enumerate(request.standbyPoolCnrs):
        if cnr not in seen_cnrs:
            stby_case = CaseInput(
                cnr=cnr,
                court_id=request.courtId,
                case_type="CR_MISC",
                stage="Urgent",
                advocate_id=f"ADV-STBY-{idx + 1}",
                urgency_tier=1,
                est_minutes=default_stby_mins,
                needs_jail_vc=False,
                readiness_status="UNREADY",
                notified_locked=False,
                status="STANDBY",
            )
            buckets_by_wave[standby_wave].append(stby_case.model_dump())
            meta_by_cnr[cnr] = SidecarWaveSlotDto(
                slotId=f"slot-{cnr}-w{current_wave_index}",
                cnr=cnr,
                courtId=request.courtId,
                waveIndex=current_wave_index,
                waveLabel=WAVE_START_TIMES[current_wave_index],
                advocateId=stby_case.advocate_id,
                urgencyTier=1,
                estMins=default_stby_mins,
                needsJailVc=False,
                notifiedLocked=False,
                status="SCHEDULED",
                adjournmentsUsed=0,
                judgePrivateAdjournmentPrompt=None,
            )

    current_schedule = [
        {"wave_index": w, "cases": cases}
        for w, cases in sorted(buckets_by_wave.items())
    ]
    reopt_res = reoptimize_waves(
        ReoptimizeRequest(
            disruption_type=request.disruptionType,
            court_id=request.courtId,
            delta_min=request.deltaMin,
            current_wave_index=current_wave_index,
            affected_cnr=request.affectedCnr,
            standby_cnrs=request.standbyPoolCnrs,
            current_schedule=current_schedule,
        ),
        vc_booth_cap=request.vcBoothCap,
    )

    output_slots: list[SidecarWaveSlotDto] = list(past_slots)
    scheduled_cnrs: set[str] = {s.cnr for s in past_slots}
    pulled_standby: str | None = None
    standby_set = set(request.standbyPoolCnrs)

    for wave in reopt_res.waves:
        wave_idx = int(wave["wave_index"])
        for item in wave.get("cases", []):
            cnr = str(item["cnr"])
            scheduled_cnrs.add(cnr)
            if cnr in standby_set and pulled_standby is None:
                pulled_standby = cnr
            output_slots.append(_to_sidecar_slot(item, wave_idx, meta_by_cnr))

    overflow = list(affected_overflow)
    for c in active_cases:
        if c.cnr not in scheduled_cnrs and c.cnr not in standby_set:
            overflow.append(c.cnr)

    static_metrics = evaluate_static_1030(active_cases, vc_booth_cap=request.vcBoothCap)
    milp_metrics = evaluate_milp_metrics(reopt_res.waves, active_cases, vc_booth_cap=request.vcBoothCap)
    elapsed_ms = max(0, int(round((time.perf_counter() - start) * 1000.0)))
    return SidecarSolveResponse(
        solveTimeMs=elapsed_ms,
        clashesBefore=float(reopt_res.clashes_before),
        clashesAfter=float(reopt_res.clashes_after),
        blocksBefore=reopt_res.blocks_before,
        blocksAfter=reopt_res.blocks_after,
        waitBeforeMin=float(static_metrics["avg_wait_min"]),
        waitAfterMin=float(milp_metrics["avg_wait_min"]),
        effectiveHearingsBefore=float(static_metrics["effective_hearings"]),
        effectiveHearingsAfter=float(milp_metrics["effective_hearings"]),
        pulledStandbyCnr=pulled_standby,
        sourceMode="LIVE_ENGINE",
        waves=output_slots,
        overflowCases=overflow,
    )


def _load_cases_from_csv(csv_path: str | Path = DEFAULT_DOCKET_CSV_PATH) -> list[CaseInput]:
    """Load CaseInput models from either generated or complex fixture CSV files."""
    path = Path(csv_path)
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        rows = list(csv.DictReader(handle))

    parsed: list[CaseInput] = []
    for row in rows:
        cnr = row["cnr"].strip()
        stage_val = (row.get("stage") or "APPEARANCE").strip()
        raw_mins = (row.get("est_minutes") or row.get("est_mins") or "").strip()
        if raw_mins and int(raw_mins) > 0:
            est_minutes = int(raw_mins)
        else:
            est_minutes = _STAGE_FALLBACK_MINUTES.get(stage_val.upper(), 15)

        raw_ready = (row.get("readiness_status") or "READY").strip().upper()
        readiness: Any = "READY" if raw_ready == "READY" else "UNREADY"
        raw_status = (row.get("status") or "SCHEDULED").strip().upper()
        status_val: Any = (
            raw_status if raw_status in {"SCHEDULED", "STANDBY", "HEARD", "ADJOURNED"} else "SCHEDULED"
        )
        raw_tier = int(row.get("urgency_tier") or 3)
        raw_year = (row.get("filing_year") or "").strip()
        if raw_year.isdigit():
            filing_year = int(raw_year)
        elif len(cnr) >= 4 and cnr[-4:].isdigit():
            filing_year = int(cnr[-4:])
        else:
            filing_year = date.today().year
        adjournments_used = max(0, int((row.get("adjournments_used") or "0").strip() or "0"))

        has_dual = "petitioner_adv" in row or "respondent_adv" in row
        if has_dual:
            raw_advs = [row.get("petitioner_adv") or "", row.get("respondent_adv") or ""]
            advocate_ids: list[str] | None = []
            for raw_adv in raw_advs:
                norm_adv = _normalize_advocate(raw_adv)
                if norm_adv and not _is_generic_prosecutor(norm_adv) and norm_adv not in advocate_ids:
                    advocate_ids.append(norm_adv)
            advocate_id = advocate_ids[0] if advocate_ids else "UNREPRESENTED"
        else:
            raw_single = (row.get("advocate_id") or "").strip()
            norm_single = _normalize_advocate(raw_single)
            if norm_single and not _is_generic_prosecutor(norm_single):
                advocate_ids = [norm_single]
                advocate_id = norm_single
            else:
                advocate_ids = []
                advocate_id = "UNREPRESENTED"

        parsed.append(
            CaseInput(
                cnr=cnr,
                court_id=row["court_id"].strip(),
                case_type=row["case_type"].strip(),
                stage=stage_val,
                advocate_id=advocate_id,
                advocate_ids=advocate_ids,
                filing_year=filing_year,
                adjournments_used=adjournments_used,
                urgency_tier=min(4, max(1, raw_tier)),
                est_minutes=est_minutes,
                needs_jail_vc=(row.get("needs_jail_vc") or "false").strip().lower() == "true",
                readiness_status=readiness,
                notified_locked=(row.get("notified_locked") or "false").strip().lower() == "true",
                status=status_val,
            )
        )
    return parsed


if __name__ == "__main__":
    cases = _load_cases_from_csv(DEFAULT_DOCKET_CSV_PATH)
    request = SolveWavesRequest(
        schedule_date=date(2026, 12, 3),
        tier_weights=dict(DEFAULT_TIER_WEIGHTS),
        vc_booth_cap=3,
        cases=cases,
    )
    response = solve_waves(request)
    scheduled_total = sum(len(w["cases"]) for w in response.waves)
    assert response.clashes_after == 0, f"Expected 0 clashes, got {response.clashes_after}"
    greedy = (response.baselines or {}).get("greedy", {})
    print(f"Loaded {len(cases)} cases from {DEFAULT_DOCKET_CSV_PATH}")
    print(
        f"solve_time_ms={response.solve_time_ms} | "
        f"static_clashes={response.clashes_before} -> greedy_clashes={greedy.get('clashes')} -> milp_clashes={response.clashes_after} | "
        f"blocks: {response.blocks_before} -> {response.blocks_after} | "
        f"ready={response.ready_count}, scheduled={scheduled_total}, passover={response.passover_count}"
    )
    for w in response.waves:
        print(
            f"  Wave {w['wave_index']} ({w['start_time']}): "
            f"{len(w['cases'])} cases, {w['total_minutes']} min, vc={w['vc_count']}"
        )
