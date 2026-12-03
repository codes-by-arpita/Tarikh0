import csv
import json
import random
from pathlib import Path
from typing import Dict, List


COURTS = [f"COURT_{i:02d}" for i in range(1, 11)]
ADVOCATES = [f"ADV_{i:02d}" for i in range(1, 46)]
STAGES = ["APPEARANCE", "BAIL", "CHARGE", "EVIDENCE", "FINAL_ARGS"]
CASE_TYPES = ["CR_BAIL", "CR_TRIAL", "CIVIL_SUIT", "MACT", "DV_ACT", "PLA_UTILITY"]
STAGE_DURATION_RANGES = {
    "APPEARANCE": (2, 12),
    "BAIL": (10, 32),
    "CHARGE": (8, 25),
    "EVIDENCE": (18, 60),
    "FINAL_ARGS": (25, 65),  # Capped <= 66 min (1.10x wave buffer) so every ready case is single-wave packable
}


def generate_odisha_complex_dataset(
    output_dir: Path,
    seed: int = 202612,
    total_cases: int = 300,
    unready_count: int = 82,
) -> Dict[str, object]:
    """
    Generate the canonical 10-court, 300-case, 45-advocate Odisha district complex dataset
    (27.3% unready cases, heavy-tailed 2-65 min wave-packable durations, Jail-VC flags, and sandbox HRMS feed).
    """
    if unready_count > total_cases or unready_count < 0 or total_cases <= 0:
        raise ValueError("Require 0 <= unready_count <= total_cases and total_cases > 0")
    rng = random.Random(seed)
    output_dir.mkdir(parents=True, exist_ok=True)

    unready_indices = set(rng.sample(range(total_cases), unready_count))
    rows: List[Dict[str, object]] = []
    hrms_entries: List[Dict[str, object]] = []

    for idx in range(total_cases):
        cnr = f"ODGJ01{idx + 1:06d}2026"
        court_id = COURTS[idx % len(COURTS)]
        advocate_id = ADVOCATES[rng.randrange(len(ADVOCATES))]
        stage = rng.choices(STAGES, weights=[0.28, 0.22, 0.16, 0.22, 0.12], k=1)[0]
        case_type = "CR_BAIL" if stage == "BAIL" else rng.choice(CASE_TYPES)
        low_d, high_d = STAGE_DURATION_RANGES[stage]
        est_mins = rng.randint(low_d, high_d)
        urgency_tier = 1 if (stage == "BAIL" or rng.random() < 0.15) else (2 if rng.random() < 0.35 else 3)
        needs_jail_vc = (stage in ("BAIL", "CHARGE") and rng.random() < 0.14)
        adjournments_used = rng.choices([0, 1, 2, 3], weights=[0.55, 0.25, 0.12, 0.08], k=1)[0]

        if idx in unready_indices:
            readiness_status = rng.choices(
                ["UNREADY_SUMMONS", "BLOCKED_BNSS_SEC35", "DEFECTIVE_FILING"],
                weights=[0.65, 0.20, 0.15],
                k=1,
            )[0]
            summons_source = "BNSS_SEC35_POLICE_NOTICE_INVALID" if readiness_status == "BLOCKED_BNSS_SEC35" else "NSTEP_PENDING"
            passover_reason = {
                "UNREADY_SUMMONS": "Summons/NSTEP service unconfirmed at T-18h",
                "BLOCKED_BNSS_SEC35": "Electronic notice barred under BNSS Sec 35",
                "DEFECTIVE_FILING": "Orissa e-Filing Rules 2024 defect unresolved",
            }[readiness_status]
        else:
            readiness_status = "READY"
            summons_source = rng.choice(["HRMS_E_SUMMONS", "NSTEP_DELIVERED"])
            passover_reason = ""

        rows.append(
            {
                "cnr": cnr,
                "court_id": court_id,
                "case_type": case_type,
                "stage": stage,
                "advocate_id": advocate_id,
                "urgency_tier": urgency_tier,
                "est_mins": est_mins,
                "needs_jail_vc": str(needs_jail_vc).lower(),
                "readiness_status": readiness_status,
                "summons_source": summons_source,
                "passover_reason": passover_reason,
                "adjournments_used": adjournments_used,
            }
        )

        if idx < 25:
            hrms_entries.append(
                {
                    "cnr": cnr,
                    "policeStation": f"Berhampur PS-{(idx % 5) + 1}",
                    "ioWitnessStatus": "UNAVAILABLE_RESCHEDULE" if idx == 4 else "CONFIRMED",
                    "summonsServed": readiness_status == "READY",
                }
            )

    csv_path = output_dir / "odisha_complex_300_cases.csv"
    fieldnames = list(rows[0].keys())
    with csv_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)

    hrms_path = output_dir / "hrms_nstep_sandbox_feed.json"
    hrms_payload = {
        "sourceMode": "SANDBOX_ADAPTER_v2026.12",
        "feedOrigin": "summon.odisha.gov.in + NSTEP",
        "scheduleDate": "2026-12-03",
        "records": hrms_entries,
    }
    hrms_path.write_text(json.dumps(hrms_payload, indent=2), encoding="utf-8")

    return {
        "csv_path": str(csv_path),
        "hrms_path": str(hrms_path),
        "total_cases": total_cases,
        "ready_count": total_cases - unready_count,
        "unready_count": unready_count,
    }


if __name__ == "__main__":
    fixtures_dir = Path(__file__).resolve().parents[3] / "fixtures"
    summary = generate_odisha_complex_dataset(fixtures_dir)
    print(json.dumps(summary, indent=2))
