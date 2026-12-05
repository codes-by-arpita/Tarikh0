"""Schedule conflict analysis and deterministic Odisha docket generator."""

from __future__ import annotations

import csv
import json
import sys
from collections import defaultdict
from pathlib import Path
from typing import Iterable, Sequence

import numpy as np

if __package__ in (None, ""):
    _project_root = str(Path(__file__).resolve().parents[2])
    if _project_root not in sys.path:
        sys.path.insert(0, _project_root)

from app.schemas import CaseInput

ODISHA_COURTS: tuple[str, ...] = (
    "DJ-01",
    "ADJ-01",
    "CJM-01",
    "CJSD-01",
    "CJSD-02",
    "SDJM-01",
    "JMFC-01",
    "JMFC-02",
    "JMFC-03",
    "JMFC-04",
)

CRIMINAL_COURTS: frozenset[str] = frozenset(
    {"CJM-01", "SDJM-01", "JMFC-01", "JMFC-02", "JMFC-03", "JMFC-04"}
)

CRIMINAL_CASE_TYPES: tuple[str, ...] = (
    "BAIL.APP",
    "BNSS-346",
    "CRL.MISC",
    "G.R.CASE",
    "S.T.CASE",
    "125-CRPC",
)

CIVIL_CASE_TYPES: tuple[str, ...] = (
    "C.S.",
    "M.A.C.",
    "E.P.",
    "R.F.A.",
)

# Stage hearing duration bands (min_minutes, max_minutes) with heavy-tailed sampling.
STAGE_DURATION_BANDS: dict[str, tuple[int, int]] = {
    "Admission": (2, 8),
    "Notice": (2, 8),
    "Bail": (10, 25),
    "Urgent": (10, 25),
    "Evidence": (25, 85),
    "Arguments": (25, 85),
}

DEFAULT_DOCKET_CSV_PATH: Path = (
    Path(__file__).resolve().parents[3] / "fixtures" / "odisha_300_cases.csv"
)
DEFAULT_CIS_CAUSE_LIST_CSV_PATH: Path = (
    Path(__file__).resolve().parents[3] / "data" / "khordha_cis_cause_list.csv"
)
DEFAULT_READINESS_FEED_JSON_PATH: Path = (
    Path(__file__).resolve().parents[3] / "data" / "khordha_readiness_feed.json"
)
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


def _named_advocates_from_item(item: dict) -> list[str]:
    raw_list = item.get("advocate_ids")
    if isinstance(raw_list, list):
        candidates = [str(a).strip() for a in raw_list]
    else:
        single = item.get("advocate_id")
        candidates = [str(single).strip()] if single else []
    out: list[str] = []
    for adv in candidates:
        norm = " ".join(adv.upper().split())
        prosecutor_norm = " ".join(adv.upper().replace(".", " ").split())
        if norm and prosecutor_norm not in GENERIC_PROSECUTORS and norm not in out:
            out.append(norm)
    return out


def count_advocate_clashes(waves: Iterable[dict]) -> int:
    """Count cross-court advocate clashes within each wave."""
    clashes = 0
    for wave in waves:
        advocate_courts: dict[str, set[str]] = defaultdict(set)
        advocate_no_court_counts: dict[str, int] = defaultdict(int)
        for item in wave.get("cases", []):
            court_id = item.get("court_id")
            for adv_id in _named_advocates_from_item(item):
                if court_id:
                    advocate_courts[adv_id].add(str(court_id))
                else:
                    advocate_no_court_counts[adv_id] += 1
        for courts in advocate_courts.values():
            clashes += max(0, len(courts) - 1)
        for count in advocate_no_court_counts.values():
            clashes += max(0, count - 1)
    return clashes


def count_vc_blocks(waves: Iterable[dict], vc_booth_cap: int) -> int:
    """Count excess jail VC bookings beyond booth capacity in each wave."""
    blocks = 0
    for wave in waves:
        vc_count = sum(1 for item in wave.get("cases", []) if item.get("needs_jail_vc"))
        if vc_count > vc_booth_cap:
            blocks += vc_count - vc_booth_cap
    return blocks


def compute_baseline_metrics(cases: Sequence[CaseInput], vc_booth_cap: int) -> tuple[int, int]:
    """Compute cross-court clashes and VC booth blocks for a static 10:30 AM cause list."""
    advocate_courts: dict[str, set[str]] = defaultdict(set)
    vc_count = 0
    for case in cases:
        raw_advs = case.advocate_ids if case.advocate_ids is not None else ([case.advocate_id] if case.advocate_id else [])
        for adv in raw_advs:
            norm = " ".join(adv.strip().upper().split())
            prosecutor_norm = " ".join(adv.strip().upper().replace(".", " ").split())
            if norm and prosecutor_norm not in GENERIC_PROSECUTORS:
                advocate_courts[norm].add(case.court_id)
        if case.needs_jail_vc:
            vc_count += 1

    clashes_before = sum(max(0, len(courts) - 1) for courts in advocate_courts.values())
    blocks_before = max(0, vc_count - vc_booth_cap)
    return clashes_before, blocks_before


def _build_court_ids(num_courts: int) -> list[str]:
    if num_courts <= 0:
        raise ValueError("num_courts must be positive")
    if num_courts <= len(ODISHA_COURTS):
        return list(ODISHA_COURTS[:num_courts])
    extra = [f"JMFC-{i:02d}" for i in range(5, 5 + (num_courts - len(ODISHA_COURTS)))]
    return list(ODISHA_COURTS) + extra


def _sample_heavy_tailed_minutes(rng: np.random.Generator, low: int, high: int) -> int:
    """Sample a right-skewed, heavy-tailed duration bounded within [low, high]."""
    # Pareto sample mapped with soft saturation so short matters stay clustered near `low`
    # while still producing occasional long tail values toward `high`.
    raw = float(rng.pareto(a=1.6))
    scaled = raw / (raw + 1.5)
    minutes = int(round(low + scaled * (high - low)))
    return max(low, min(high, minutes))


def _allocate_counts(total: int, ratios: Sequence[float]) -> list[int]:
    """Convert target proportions into exact integer counts summing to `total`."""
    raw = [total * r for r in ratios]
    counts = [int(round(x)) for x in raw]
    diff = total - sum(counts)
    if diff != 0:
        # Adjust the largest bucket so small rounding residuals do not skew minor tiers.
        largest_idx = max(range(len(counts)), key=lambda i: counts[i])
        counts[largest_idx] += diff
    return counts


def generate_odisha_docket(
    seed: int = 42,
    num_courts: int = 10,
    num_cases: int = 300,
    num_advocates: int = 45,
) -> list[CaseInput]:
    """Generate a deterministic synthetic docket for an Odisha District Court complex."""
    if num_cases <= 0:
        raise ValueError("num_cases must be positive")
    if num_advocates <= 0:
        raise ValueError("num_advocates must be positive")

    rng = np.random.default_rng(seed)
    courts = _build_court_ids(num_courts)
    advocates = [f"ADV-{i:02d}" for i in range(1, num_advocates + 1)]

    # Heavy-tailed advocate appearance weights so busy counsel appear across multiple courts,
    # while ensuring every advocate in the bar roster appears at least once when num_cases >= num_advocates.
    adv_weights = rng.pareto(a=1.6, size=num_advocates) + 0.5
    adv_probs = adv_weights / adv_weights.sum()
    if num_cases >= num_advocates:
        extra_advs = list(rng.choice(advocates, size=num_cases - num_advocates, p=adv_probs))
        advocate_assignments = list(advocates) + extra_advs
        rng.shuffle(advocate_assignments)
    else:
        advocate_assignments = list(rng.choice(advocates, size=num_cases, p=adv_probs))

    # Exact target counts for tiers (~15% Tier 1, ~30% Tier 2, ~55% Tier 3) and readiness (~27.3% UNREADY).
    tier_counts = _allocate_counts(num_cases, (0.15, 0.30, 0.55))
    tiers = np.array([1] * tier_counts[0] + [2] * tier_counts[1] + [3] * tier_counts[2])
    rng.shuffle(tiers)

    unready_count = int(round(num_cases * 0.273))
    readiness_flags = np.array(
        ["UNREADY"] * unready_count + ["READY"] * (num_cases - unready_count)
    )
    rng.shuffle(readiness_flags)

    draft_records: list[dict] = []
    criminal_indices: list[int] = []

    for idx in range(num_cases):
        tier = int(tiers[idx])
        readiness = str(readiness_flags[idx])

        # Select court; Tier 1 bail/liberty matters lean toward criminal/sessions courts.
        if tier == 1 and rng.random() < 0.75:
            crim_pool = [c for c in courts if c in CRIMINAL_COURTS or c.startswith(("DJ", "ADJ"))]
            court_id = str(rng.choice(crim_pool or courts))
        else:
            court_id = str(rng.choice(courts))

        # Choose case type & stage consistent with tier and court jurisdiction.
        if tier == 1:
            case_type = str(rng.choice(["BAIL.APP", "BNSS-346", "CRL.MISC"], p=[0.50, 0.25, 0.25]))
            stage = str(rng.choice(["Bail", "Urgent", "Arguments"], p=[0.55, 0.30, 0.15]))
        elif tier == 2:
            # Senior citizen, women, PwD, and >5-year arrear matters.
            if court_id in CRIMINAL_COURTS:
                case_type = str(rng.choice(["125-CRPC", "G.R.CASE", "S.T.CASE", "CRL.MISC"]))
            else:
                case_type = str(rng.choice(["M.A.C.", "C.S.", "R.F.A.", "125-CRPC"]))
            stage = str(
                rng.choice(
                    ["Admission", "Notice", "Bail", "Urgent", "Evidence", "Arguments"],
                    p=[0.20, 0.15, 0.10, 0.15, 0.22, 0.18],
                )
            )
        else:
            if court_id in CRIMINAL_COURTS:
                case_type = str(rng.choice(["G.R.CASE", "CRL.MISC", "S.T.CASE"], p=[0.55, 0.30, 0.15]))
            elif court_id.startswith("CJSD"):
                case_type = str(rng.choice(CIVIL_CASE_TYPES, p=[0.55, 0.20, 0.10, 0.15]))
            else:
                all_std = ("C.S.", "M.A.C.", "R.F.A.", "G.R.CASE", "CRL.MISC")
                case_type = str(rng.choice(all_std))
            stage = str(
                rng.choice(
                    ["Admission", "Notice", "Bail", "Urgent", "Evidence", "Arguments"],
                    p=[0.30, 0.25, 0.08, 0.07, 0.18, 0.12],
                )
            )

        low_min, high_min = STAGE_DURATION_BANDS[stage]
        est_minutes = _sample_heavy_tailed_minutes(rng, low_min, high_min)

        advocate_id = str(advocate_assignments[idx])

        court_num = courts.index(court_id) + 1
        filing_year = int(rng.choice([2019, 2020, 2021, 2024, 2025, 2026], p=[0.10, 0.10, 0.08, 0.17, 0.25, 0.30]))
        if tier == 2 and rng.random() < 0.55:
            filing_year = int(rng.choice([2018, 2019, 2020]))
        cnr = f"ODKH{court_num:02d}-{idx + 1:06d}-{filing_year}"

        is_criminal_or_bail = case_type in CRIMINAL_CASE_TYPES or stage == "Bail"
        if is_criminal_or_bail:
            criminal_indices.append(idx)

        draft_records.append(
            {
                "cnr": cnr,
                "court_id": court_id,
                "case_type": case_type,
                "stage": stage,
                "advocate_id": advocate_id,
                "urgency_tier": tier,
                "est_minutes": est_minutes,
                "needs_jail_vc": False,
                "readiness_status": readiness,
                "notified_locked": False,
                "status": "SCHEDULED",
            }
        )

    # Mark ~12% of criminal/bail cases as requiring a shared Jail VC booth.
    if criminal_indices:
        vc_target = max(1, int(round(len(criminal_indices) * 0.12)))
        vc_chosen = rng.choice(criminal_indices, size=min(vc_target, len(criminal_indices)), replace=False)
        for idx in vc_chosen:
            draft_records[int(idx)]["needs_jail_vc"] = True

    return [CaseInput(**record) for record in draft_records]


def export_docket_to_csv(
    cases: Sequence[CaseInput],
    output_path: str | Path = DEFAULT_DOCKET_CSV_PATH,
) -> Path:
    """Export a list of CaseInput records to CSV for Python, Spring Boot, and React teams."""
    path = Path(output_path)
    path.parent.mkdir(parents=True, exist_ok=True)
    fieldnames = list(CaseInput.model_fields.keys())

    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        for case in cases:
            writer.writerow(case.model_dump())

    return path


def generate_and_export_odisha_docket(
    output_path: str | Path = DEFAULT_DOCKET_CSV_PATH,
    seed: int = 42,
    num_courts: int = 10,
    num_cases: int = 300,
    num_advocates: int = 45,
) -> tuple[list[CaseInput], Path]:
    """Generate the Odisha synthetic docket and immediately write it to CSV."""
    cases = generate_odisha_docket(
        seed=seed,
        num_courts=num_courts,
        num_cases=num_cases,
        num_advocates=num_advocates,
    )
    csv_path = export_docket_to_csv(cases, output_path=output_path)
    return cases, csv_path


def generate_and_export_split_cis_and_readiness(
    cis_csv_path: str | Path = DEFAULT_CIS_CAUSE_LIST_CSV_PATH,
    readiness_json_path: str | Path = DEFAULT_READINESS_FEED_JSON_PATH,
    seed: int = 42,
    num_courts: int = 10,
    num_cases: int = 300,
    num_advocates: int = 45,
) -> tuple[Path, Path]:
    """Generate pure e-Courts CIS CSV and external sidecar readiness JSON feed."""
    rng = np.random.default_rng(seed)
    advocates = [f"ADV-{i:02d}" for i in range(1, num_advocates + 1)]
    cases = generate_odisha_docket(
        seed=seed,
        num_courts=num_courts,
        num_cases=num_cases,
        num_advocates=num_advocates,
    )

    cis_path = Path(cis_csv_path)
    cis_path.parent.mkdir(parents=True, exist_ok=True)
    cis_fields = [
        "cnr",
        "court_id",
        "case_type",
        "filing_year",
        "stage",
        "petitioner_adv",
        "respondent_adv",
        "party_flags",
        "adjournments_used",
    ]
    readiness_rows: list[dict] = []

    with cis_path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=cis_fields)
        writer.writeheader()
        for idx, case in enumerate(cases):
            try:
                filing_year = int(case.cnr.split("-")[-1])
            except ValueError:
                filing_year = 2026
            is_criminal = case.court_id in CRIMINAL_COURTS or case.case_type in CRIMINAL_CASE_TYPES
            respondent_adv = "APP" if is_criminal else str(rng.choice(advocates))
            if respondent_adv == case.advocate_id:
                respondent_adv = advocates[(advocates.index(case.advocate_id) + 1) % len(advocates)]

            flags: list[str] = []
            if case.urgency_tier == 2 and idx % 4 == 0:
                flags.append("SENIOR_CITIZEN")
            elif case.case_type == "125-CRPC":
                flags.append("WOMAN_DV")
            elif case.urgency_tier == 2 and idx % 5 == 0:
                flags.append("PWD")

            adjournments = int(rng.choice([0, 0, 1, 2, 3], p=[0.45, 0.20, 0.20, 0.10, 0.05]))
            writer.writerow(
                {
                    "cnr": case.cnr,
                    "court_id": case.court_id,
                    "case_type": case.case_type,
                    "filing_year": filing_year,
                    "stage": case.stage.upper(),
                    "petitioner_adv": case.advocate_id,
                    "respondent_adv": respondent_adv,
                    "party_flags": "|".join(flags),
                    "adjournments_used": adjournments,
                }
            )

            if case.readiness_status == "UNREADY":
                r_status = "BLOCKED_BNSS_SEC35" if idx % 6 == 0 else "UNREADY_SUMMONS"
                s_source = (
                    "BNSS_SEC35_POLICE_NOTICE_INVALID"
                    if r_status == "BLOCKED_BNSS_SEC35"
                    else "NSTEP_PENDING"
                )
                p_reason = (
                    "Electronic notice barred under BNSS Sec 35"
                    if r_status == "BLOCKED_BNSS_SEC35"
                    else "NSTEP summons awaiting service"
                )
            else:
                r_status = "READY"
                s_source = "HRMS_E_SUMMONS" if idx % 2 == 0 else "NSTEP_DELIVERED"
                p_reason = None

            notified_locked = bool(case.readiness_status == "READY" and idx % 8 == 0)
            notified_wave = int(idx % 6) if notified_locked else None
            readiness_rows.append(
                {
                    "cnr": case.cnr,
                    "readiness_status": r_status,
                    "summons_source": s_source,
                    "passover_reason": p_reason,
                    "needs_jail_vc": bool(case.needs_jail_vc),
                    "notified_locked": notified_locked,
                    "notified_wave": notified_wave,
                }
            )

    feed_path = Path(readiness_json_path)
    feed_path.parent.mkdir(parents=True, exist_ok=True)
    feed_path.write_text(json.dumps(readiness_rows, indent=2), encoding="utf-8")
    return cis_path, feed_path


if __name__ == "__main__":
    generated, written_path = generate_and_export_odisha_docket()
    cis_p, feed_p = generate_and_export_split_cis_and_readiness()
    print(f"Exported {len(generated)} cases to {written_path}, plus {cis_p} and {feed_p}")
