import csv
from pathlib import Path
import pytest
from fastapi.testclient import TestClient
from app.main import app
from app.solver.dataset_generator import generate_odisha_complex_dataset

client = TestClient(app)


def test_health_and_docs_endpoints():
    with TestClient(app) as tc:
        res = tc.get("/health")
        assert res.status_code == 200
        body = res.json()
        assert body["status"] == "UP"
        assert body["modelsPreloaded"] is True

        docs = tc.get("/docs")
        assert docs.status_code == 200


def test_stub_solve_reopt_redact_and_transcribe_camel_case_contracts():
    cases = [
        {
            "cnr": f"ODGJ010000{i:02d}2026",
            "courtId": "COURT_01",
            "caseType": "CR_BAIL",
            "stage": "BAIL",
            "advocateId": "ADV_01",
            "urgencyTier": 1,
            "estMins": 18,
            "needsJailVc": True,
        }
        for i in range(1, 13)
    ]
    solve_res = client.post(
        "/solve-waves",
        json={
            "docketId": "dkt-1",
            "scheduleDate": "2026-12-03",
            "vcBoothCap": 3,
            "waveBuffer": 1.1,
            "cases": cases,
        },
    )
    assert solve_res.status_code == 200
    body = solve_res.json()
    assert body["clashesAfter"] == 0.0
    assert len(body["waves"]) + len(body["overflowCases"]) == 12

    reopt_res = client.post(
        "/reoptimize",
        json={
            "docketId": "dkt-1",
            "scheduleDate": "2026-12-10",
            "disruptionType": "EARLY_FINISH",
            "courtId": "COURT_02",
            "deltaMin": 15,
            "standbyPoolCnrs": ["ODGJ010000992026"],
        },
    )
    assert reopt_res.status_code == 200
    assert reopt_res.json()["scheduleDate"] == "2026-12-10"
    assert reopt_res.json()["pulledStandbyCnr"] == "ODGJ010000992026"

    for phrase in ("POCSO", "BNS 68", "JJ Act", "Matrimonial"):
        redact_res = client.post(
            "/redact",
            json={"text": f"Sensitive intake mentioning {phrase}", "offenceFlags": []},
        )
        assert redact_res.status_code == 200
        assert redact_res.json()["sealedCover"] is True
        assert redact_res.json()["egressBytes"] == 0
        assert redact_res.json()["egressBlocked"] is True


def test_dataset_generator_produces_exact_300_cases_with_wave_packable_durations(tmp_path: Path):
    summary = generate_odisha_complex_dataset(tmp_path)
    assert summary["total_cases"] == 300
    assert summary["unready_count"] == 82
    assert summary["ready_count"] == 218

    with (tmp_path / "odisha_complex_300_cases.csv").open(encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    assert len(rows) == 300
    assert all(2 <= int(r["est_mins"]) <= 66 for r in rows)

    with pytest.raises(ValueError):
        generate_odisha_complex_dataset(tmp_path, total_cases=10, unready_count=11)
