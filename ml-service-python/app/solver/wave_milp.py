"""Bailey-Welch Wave MILP optimizer and mid-day re-optimizer using SciPy HiGHS."""

from __future__ import annotations

import csv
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
    SolveWavesRequest,
    SolveWavesResponse,
)
from app.solver.generator import (
    DEFAULT_DOCKET_CSV_PATH,
    compute_baseline_metrics,
    count_advocate_clashes,
    count_vc_blocks,
)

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

# Slightly higher weights for earlier waves so Tier 1 Liberty/Bail gets early slots.
WAVE_WEIGHTS: tuple[float, ...] = (1.15, 1.12, 1.09, 1.06, 1.03, 1.00)

DEFAULT_TIER_WEIGHTS: dict[int, float] = {1: 3.0, 2: 2.0, 3: 1.0}
SOLVE_TIME_LIMIT_SEC: float = 1.8
REOPT_TIME_LIMIT_SEC: float = 0.45


def _get_default_vc_booth_cap() -> int:
    raw = os.getenv("DEFAULT_VC_BOOTH_CAP", "3")
    try:
        return max(1, int(raw))
    except ValueError:
        return 3


def _priority_weight(case: CaseInput, tier_weights: dict[str | int, float]) -> float:
    default_val = DEFAULT_TIER_WEIGHTS.get(case.urgency_tier, 1.0)
    raw = tier_weights.get(
        str(case.urgency_tier),
        tier_weights.get(case.urgency_tier, default_val),
    )
    return max(0.01, float(raw))


def _greedy_fallback(
    cases: Sequence[CaseInput],
    tier_weights: dict[str | int, float],
    vc_booth_cap: int,
    wave_indices: Sequence[int],
    court_wave_caps: dict[tuple[str, int], int],
    min_wave_by_cnr: dict[str, int],
) -> dict[int, list[dict[str, Any]]]:
    """Constraint-aware greedy fallback if HiGHS terminates without an integer point."""
    buckets: dict[int, list[dict[str, Any]]] = {w: [] for w in wave_indices}
    adv_court_in_wave: dict[tuple[str, int], str] = {}
    vc_in_wave: dict[int, int] = {w: 0 for w in wave_indices}
    court_mins: dict[tuple[str, int], int] = defaultdict(int)

    ordered = sorted(
        cases,
        key=lambda c: (
            0 if c.notified_locked else 1,
            -_priority_weight(c, tier_weights),
            c.est_minutes,
        ),
    )
    for case in ordered:
        min_w = min_wave_by_cnr.get(case.cnr, wave_indices[0])
        for w in wave_indices:
            if w < min_w:
                continue
            existing_court = adv_court_in_wave.get((case.advocate_id, w))
            if existing_court is not None and existing_court != case.court_id:
                continue
            if case.needs_jail_vc and vc_in_wave[w] >= vc_booth_cap:
                continue
            cap = court_wave_caps.get((case.court_id, w), BAILEY_WELCH_WAVE_MINUTES)
            if court_mins[(case.court_id, w)] + case.est_minutes > cap:
                continue

            buckets[w].append(case.model_dump())
            adv_court_in_wave[(case.advocate_id, w)] = case.court_id
            if case.needs_jail_vc:
                vc_in_wave[w] += 1
            court_mins[(case.court_id, w)] += case.est_minutes
            break
    return buckets


def _solve_bailey_welch_milp(
    cases: Sequence[CaseInput],
    tier_weights: dict[str | int, float],
    vc_booth_cap: int,
    wave_indices: Sequence[int],
    time_limit_sec: float,
    court_wave_caps: dict[tuple[str, int], int] | None = None,
    min_wave_by_cnr: dict[str, int] | None = None,
    pinned_cnr_wave: dict[str, int] | None = None,
) -> list[dict[str, Any]]:
    """Solve Bailey-Welch wave assignment MILP over the requested wave indices."""
    wave_indices = list(wave_indices)
    if not wave_indices:
        return []

    if not cases:
        return [
            {
                "wave_index": w,
                "start_time": WAVE_START_TIMES[w],
                "total_minutes": 0,
                "vc_count": 0,
                "cases": [],
            }
            for w in wave_indices
        ]

    n_cases = len(cases)
    n_waves = len(wave_indices)
    wave_pos = {w: idx for idx, w in enumerate(wave_indices)}
    caps = court_wave_caps or {}
    min_waves = min_wave_by_cnr or {}
    pinned = pinned_cnr_wave or {}

    # Active (advocate, court) pairs appearing in cases; unused pairs are identically 0.
    adv_court_pairs = sorted({(c.advocate_id, c.court_id) for c in cases})
    pair_idx_map = {pair: idx for idx, pair in enumerate(adv_court_pairs)}
    n_pairs = len(adv_court_pairs)

    n_x = n_cases * n_waves
    n_y = n_pairs * n_waves
    n_vars = n_x + n_y

    weights = [_priority_weight(c, tier_weights) for c in cases]
    min_weight = min(weights) if weights else 1.0
    # Penalize advocate courtroom-hopping across waves while keeping scheduling rewarding.
    lambda_hop = min(0.25, 0.2 * min_weight)

    costs = np.zeros(n_vars, dtype=float)
    lb = np.zeros(n_vars, dtype=float)
    ub = np.ones(n_vars, dtype=float)

    for i, case in enumerate(cases):
        min_w = min_waves.get(case.cnr, wave_indices[0])
        pin_w = pinned.get(case.cnr)
        for p_idx, w in enumerate(wave_indices):
            var_col = i * n_waves + p_idx
            a_w = WAVE_WEIGHTS[w]
            costs[var_col] = -(a_w * weights[i])
            if w < min_w:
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
            cap = float(caps.get((court_id, w), BAILEY_WELCH_WAVE_MINUTES))
            entries = [(i * n_waves + p_idx, float(cases[i].est_minutes)) for i in c_indices]
            add_row(entries, -np.inf, max(0.0, cap))

    # 3a. Link case assignment to advocate presence: x[i, w] - y[adv(i), court(i), w] <= 0.
    for i, case in enumerate(cases):
        pair_id = pair_idx_map[(case.advocate_id, case.court_id)]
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
        options={"time_limit": time_limit_sec, "mip_rel_gap": 0.03},
    )

    if result.x is not None:
        sol = np.rint(result.x[:n_x]).astype(int)
        wave_buckets: dict[int, list[dict[str, Any]]] = {w: [] for w in wave_indices}
        for i, case in enumerate(cases):
            for p_idx, w in enumerate(wave_indices):
                if sol[i * n_waves + p_idx] == 1:
                    wave_buckets[w].append(case.model_dump())
                    break
    else:
        wave_buckets = _greedy_fallback(
            cases=cases,
            tier_weights=tier_weights,
            vc_booth_cap=vc_booth_cap,
            wave_indices=wave_indices,
            court_wave_caps=caps,
            min_wave_by_cnr=min_waves,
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
    return waves


def solve_waves(request: SolveWavesRequest) -> SolveWavesResponse:
    """Solve 6-wave Bailey-Welch court schedule allocation using HiGHS MILP."""
    start = time.perf_counter()

    ready_cases = [c for c in request.cases if c.readiness_status == "READY"]
    passover_count = len(request.cases) - len(ready_cases)

    clashes_before, blocks_before = compute_baseline_metrics(
        ready_cases, request.vc_booth_cap
    )
    waves = _solve_bailey_welch_milp(
        cases=ready_cases,
        tier_weights=request.tier_weights,
        vc_booth_cap=request.vc_booth_cap,
        wave_indices=range(NUM_WAVES),
        time_limit_sec=SOLVE_TIME_LIMIT_SEC,
    )
    clashes_after = count_advocate_clashes(waves)
    blocks_after = count_vc_blocks(waves, request.vc_booth_cap)

    elapsed_ms = max(0.0, (time.perf_counter() - start) * 1000.0)
    return SolveWavesResponse(
        solve_time_ms=round(elapsed_ms, 3),
        clashes_before=clashes_before,
        clashes_after=clashes_after,
        blocks_before=blocks_before,
        blocks_after=blocks_after,
        ready_count=len(ready_cases),
        passover_count=passover_count,
        waves=waves,
    )


def reoptimize_waves(request: ReoptimizeRequest) -> SolveWavesResponse:
    """Re-optimize remaining waves after OVERRUN, EARLY_FINISH, or HRMS_RESCHEDULE."""
    start = time.perf_counter()
    vc_booth_cap = _get_default_vc_booth_cap()

    if request.current_wave_index >= NUM_WAVES:
        raise ValueError(
            f"current_wave_index must be between 0 and {NUM_WAVES - 1}"
        )

    remaining_wave_indices = list(range(request.current_wave_index, NUM_WAVES))
    remaining_input_waves: list[dict[str, Any]] = []
    remaining_cases: list[CaseInput] = []
    standby_candidates: list[CaseInput] = []
    standby_set = set(request.standby_cnrs)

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
                    standby_candidates.append(case)
            continue

        remaining_input_waves.append({**wave, "wave_index": wave_idx, "cases": raw_cases})
        for item in raw_cases:
            case = CaseInput(**item)
            if case.cnr in standby_set and (
                case.status == "STANDBY" or case.readiness_status == "UNREADY"
            ):
                standby_candidates.append(case)
                continue

            if case.notified_locked:
                # Trust Guarantee: notified_locked cases MUST NEVER move to an earlier wave.
                min_wave_by_cnr[case.cnr] = max(wave_idx, request.current_wave_index)
            remaining_cases.append(case)

    clashes_before = count_advocate_clashes(remaining_input_waves)
    blocks_before = count_vc_blocks(remaining_input_waves, vc_booth_cap)

    court_wave_caps: dict[tuple[str, int], int] = {}
    current_w = request.current_wave_index

    if request.disruption_type == "OVERRUN":
        overrun = max(0, request.delta_min)
        court_wave_caps[(request.court_id, current_w)] = max(
            0, BAILEY_WELCH_WAVE_MINUTES - overrun
        )
    elif request.disruption_type == "HRMS_RESCHEDULE":
        # Judge unavailable in current wave for court_id; shift unlocked cases to later waves.
        court_wave_caps[(request.court_id, current_w)] = 0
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
                        current_w_adv_courts[c.advocate_id].add(c.court_id)
                        if c.needs_jail_vc:
                            current_w_vc += 1

        # Select the highest-priority checked-in standby case that fits freed_minutes without a clash.
        sorted_standby = sorted(
            standby_candidates,
            key=lambda c: (
                0 if c.court_id == request.court_id else 1,
                c.urgency_tier,
                -c.est_minutes,
            ),
        )
        pulled_cnr: str | None = None
        for cand in sorted_standby:
            if cand.court_id != request.court_id:
                continue
            if cand.est_minutes > freed_minutes:
                continue
            existing_courts = current_w_adv_courts.get(cand.advocate_id, set())
            if any(c_id != cand.court_id for c_id in existing_courts):
                continue
            if cand.needs_jail_vc and current_w_vc >= vc_booth_cap:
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

    waves = _solve_bailey_welch_milp(
        cases=remaining_cases,
        tier_weights=DEFAULT_TIER_WEIGHTS,
        vc_booth_cap=vc_booth_cap,
        wave_indices=remaining_wave_indices,
        time_limit_sec=remaining_budget_sec,
        court_wave_caps=court_wave_caps,
        min_wave_by_cnr=min_wave_by_cnr,
        pinned_cnr_wave=pinned_cnr_wave,
    )

    clashes_after = count_advocate_clashes(waves)
    blocks_after = count_vc_blocks(waves, vc_booth_cap)
    scheduled_count = sum(len(w["cases"]) for w in waves)
    unscheduled_standby = max(0, len(standby_set) - len(pinned_cnr_wave))
    elapsed_ms = max(0.0, (time.perf_counter() - start) * 1000.0)

    return SolveWavesResponse(
        solve_time_ms=round(elapsed_ms, 3),
        clashes_before=clashes_before,
        clashes_after=clashes_after,
        blocks_before=blocks_before,
        blocks_after=blocks_after,
        ready_count=scheduled_count,
        passover_count=unscheduled_standby,
        waves=waves,
    )


def _load_cases_from_csv(csv_path: str | Path = DEFAULT_DOCKET_CSV_PATH) -> list[CaseInput]:
    """Load CaseInput models from an exported docket CSV file."""
    path = Path(csv_path)
    with path.open("r", encoding="utf-8", newline="") as handle:
        rows = list(csv.DictReader(handle))

    return [
        CaseInput(
            cnr=row["cnr"],
            court_id=row["court_id"],
            case_type=row["case_type"],
            stage=row["stage"],
            advocate_id=row["advocate_id"],
            urgency_tier=int(row["urgency_tier"]),
            est_minutes=int(row["est_minutes"]),
            needs_jail_vc=row["needs_jail_vc"].strip().lower() == "true",
            readiness_status=row["readiness_status"],  # type: ignore[arg-type]
            notified_locked=row["notified_locked"].strip().lower() == "true",
            status=row["status"],  # type: ignore[arg-type]
        )
        for row in rows
    ]


if __name__ == "__main__":
    cases = _load_cases_from_csv(DEFAULT_DOCKET_CSV_PATH)
    request = SolveWavesRequest(
        schedule_date=date(2026, 12, 3),
        tier_weights={"1": 3.0, "2": 2.0, "3": 1.0},
        vc_booth_cap=3,
        cases=cases,
    )
    response = solve_waves(request)
    scheduled_total = sum(len(w["cases"]) for w in response.waves)
    assert response.clashes_after == 0, f"Expected 0 clashes, got {response.clashes_after}"
    print(f"Loaded {len(cases)} cases from {DEFAULT_DOCKET_CSV_PATH}")
    print(
        f"solve_time_ms={response.solve_time_ms} | "
        f"clashes: {response.clashes_before} -> {response.clashes_after} | "
        f"blocks: {response.blocks_before} -> {response.blocks_after} | "
        f"ready={response.ready_count}, scheduled={scheduled_total}, passover={response.passover_count}"
    )
    for w in response.waves:
        print(
            f"  Wave {w['wave_index']} ({w['start_time']}): "
            f"{len(w['cases'])} cases, {w['total_minutes']} min, vc={w['vc_count']}"
        )
