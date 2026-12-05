"""Baseline schedule evaluators: Static 10:30 AM, Naive Per-Court Greedy, and Wave MILP."""

from __future__ import annotations

from collections import defaultdict
from typing import Any, Sequence

from app.schemas import CaseInput
from app.solver.generator import (
    _named_advocates_from_item,
    compute_baseline_metrics,
    count_advocate_clashes,
    count_vc_blocks,
)

DEFAULT_NUM_WAVES = 6
DEFAULT_WAVE_MINUTES = 60
DEFAULT_WAVE_BUFFER = 1.10


def _wave_wait_stats(waves: Sequence[dict[str, Any]]) -> tuple[float, int]:
    """Compute mean intra-(court, wave) waiting minutes and total scheduled cases."""
    wait_total = 0.0
    scheduled_count = 0
    for wave in waves:
        per_court_elapsed: dict[str, int] = defaultdict(int)
        for item in wave.get("cases", []):
            cid = str(item.get("court_id", ""))
            mins = int(item.get("est_minutes", 0))
            wait_total += per_court_elapsed[cid]
            per_court_elapsed[cid] += mins
            scheduled_count += 1
    avg_wait = round(wait_total / scheduled_count, 1) if scheduled_count else 0.0
    return avg_wait, scheduled_count


def evaluate_static_1030(
    ready_cases: Sequence[CaseInput],
    vc_booth_cap: int = 3,
    wave_cap_min: int = 66,
    num_waves: int = DEFAULT_NUM_WAVES,
) -> dict[str, Any]:
    """Evaluate status-quo Static 10:30 AM cause list (all parties summoned at once)."""
    if not ready_cases:
        return {
            "clashes": 0,
            "vc_blocks": 0,
            "avg_wait_min": 0.0,
            "effective_hearings": 0.0,
            "scheduled_count": 0,
        }

    clashes, vc_blocks = compute_baseline_metrics(ready_cases, vc_booth_cap)
    court_queues: dict[str, list[int]] = defaultdict(list)
    for case in ready_cases:
        court_queues[case.court_id].append(case.est_minutes)

    wait_total = 0.0
    fit_in_day = 0
    day_limit_min = num_waves * max(1, wave_cap_min)
    for durations in court_queues.values():
        elapsed = 0
        for mins in durations:
            wait_total += elapsed
            elapsed += mins
            if elapsed <= day_limit_min:
                fit_in_day += 1

    avg_wait = round(wait_total / len(ready_cases), 1)
    effective = float(max(0, fit_in_day - clashes))
    return {
        "clashes": clashes,
        "vc_blocks": vc_blocks,
        "avg_wait_min": avg_wait,
        "effective_hearings": effective,
        "scheduled_count": len(ready_cases),
    }


def evaluate_per_court_greedy(
    ready_cases: Sequence[CaseInput],
    vc_booth_cap: int = 3,
    wave_buffer: float = DEFAULT_WAVE_BUFFER,
    num_waves: int = DEFAULT_NUM_WAVES,
) -> dict[str, Any]:
    """Simulate naive per-court greedy wave packing without global lawyer coordination."""
    if not ready_cases:
        return {
            "clashes": 0,
            "vc_blocks": 0,
            "avg_wait_min": 0.0,
            "effective_hearings": 0.0,
            "scheduled_count": 0,
        }

    wave_cap_min = max(1, int(round(DEFAULT_WAVE_MINUTES * wave_buffer)))
    by_court: dict[str, list[CaseInput]] = defaultdict(list)
    for case in ready_cases:
        by_court[case.court_id].append(case)

    greedy_waves: list[dict[str, Any]] = [
        {"wave_index": w, "cases": []} for w in range(num_waves)
    ]

    for court_id in sorted(by_court.keys()):
        court_cases = sorted(
            by_court[court_id],
            key=lambda c: (c.urgency_tier, c.est_minutes, c.cnr),
        )
        wave_loads = [0] * num_waves
        for case in court_cases:
            for w in range(num_waves):
                if wave_loads[w] + case.est_minutes <= wave_cap_min:
                    greedy_waves[w]["cases"].append(case.model_dump())
                    wave_loads[w] += case.est_minutes
                    break

    clashes = count_advocate_clashes(greedy_waves)
    vc_blocks = count_vc_blocks(greedy_waves, vc_booth_cap)
    avg_wait, scheduled_count = _wave_wait_stats(greedy_waves)
    effective = float(max(0, scheduled_count - clashes))
    return {
        "clashes": clashes,
        "vc_blocks": vc_blocks,
        "avg_wait_min": avg_wait,
        "effective_hearings": effective,
        "scheduled_count": scheduled_count,
    }


def evaluate_milp_metrics(
    waves: Sequence[dict[str, Any]],
    ready_cases: Sequence[CaseInput],
    vc_booth_cap: int = 3,
) -> dict[str, Any]:
    """Compute post-MILP conflict, wait-time, advocate-block, and overflow metrics."""
    clashes = count_advocate_clashes(waves)
    vc_blocks = count_vc_blocks(waves, vc_booth_cap)
    avg_wait, scheduled_count = _wave_wait_stats(waves)
    effective = float(max(0, scheduled_count - clashes))

    adv_court_wave_blocks: set[tuple[str, str, int]] = set()
    scheduled_cnrs: set[str] = set()
    for wave in waves:
        w_idx = int(wave.get("wave_index", 0))
        for item in wave.get("cases", []):
            scheduled_cnrs.add(str(item.get("cnr", "")))
            court_id = str(item.get("court_id", ""))
            if court_id:
                for adv_id in _named_advocates_from_item(item):
                    adv_court_wave_blocks.add((adv_id, court_id, w_idx))

    overflow_cases = [c.cnr for c in ready_cases if c.cnr not in scheduled_cnrs]
    return {
        "clashes": clashes,
        "vc_blocks": vc_blocks,
        "avg_wait_min": avg_wait,
        "effective_hearings": effective,
        "scheduled_count": scheduled_count,
        "advocate_blocks_count": len(adv_court_wave_blocks),
        "overflow_cases": overflow_cases,
    }
