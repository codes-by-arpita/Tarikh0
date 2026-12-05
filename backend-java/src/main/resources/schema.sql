CREATE TABLE IF NOT EXISTS dockets (
    id TEXT PRIMARY KEY,
    schedule_date TEXT NOT NULL,
    district_name TEXT NOT NULL,
    source_filename TEXT NOT NULL,
    total_cases INTEGER NOT NULL,
    ready_count INTEGER NOT NULL,
    passover_count INTEGER NOT NULL,
    solve_time_ms INTEGER,
    metrics_json TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS case_records (
    cnr TEXT PRIMARY KEY,
    docket_id TEXT NOT NULL,
    court_id TEXT NOT NULL,
    case_type TEXT NOT NULL,
    stage TEXT NOT NULL,
    advocate_id TEXT NOT NULL,
    urgency_tier INTEGER NOT NULL,
    est_mins INTEGER NOT NULL,
    needs_jail_vc INTEGER NOT NULL,
    readiness_status TEXT NOT NULL,
    summons_source TEXT NOT NULL,
    passover_reason TEXT,
    adjournments_used INTEGER NOT NULL DEFAULT 0,
    advocate_ids TEXT,
    filing_year INTEGER,
    party_flags TEXT,
    notified_locked INTEGER DEFAULT 0,
    notified_wave INTEGER,
    FOREIGN KEY (docket_id) REFERENCES dockets(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_case_records_docket ON case_records(docket_id);
CREATE INDEX IF NOT EXISTS idx_case_records_advocate ON case_records(advocate_id);
CREATE INDEX IF NOT EXISTS idx_case_records_readiness ON case_records(readiness_status);

CREATE TABLE IF NOT EXISTS wave_slots (
    id TEXT PRIMARY KEY,
    docket_id TEXT NOT NULL,
    cnr TEXT NOT NULL,
    court_id TEXT NOT NULL,
    wave_index INTEGER NOT NULL,
    wave_label TEXT NOT NULL,
    notified_locked INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL,
    schedule_reason TEXT,
    FOREIGN KEY (docket_id) REFERENCES dockets(id) ON DELETE CASCADE,
    FOREIGN KEY (cnr) REFERENCES case_records(cnr) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_wave_slots_docket_wave ON wave_slots(docket_id, wave_index);
CREATE INDEX IF NOT EXISTS idx_wave_slots_court_wave ON wave_slots(court_id, wave_index);

CREATE TABLE IF NOT EXISTS moharir_checkins (
    id TEXT PRIMARY KEY,
    cnr TEXT NOT NULL,
    clerk_welfare_id TEXT NOT NULL,
    party_present INTEGER NOT NULL,
    witness_present INTEGER NOT NULL,
    checked_in_at TEXT NOT NULL,
    client_request_id TEXT NOT NULL UNIQUE,
    FOREIGN KEY (cnr) REFERENCES case_records(cnr) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_moharir_checkins_cnr ON moharir_checkins(cnr);

CREATE TABLE IF NOT EXISTS intake_tickets (
    ticket_id TEXT PRIMARY KEY,
    channel TEXT NOT NULL,
    sealed_cover INTEGER NOT NULL,
    eligibility_status TEXT NOT NULL,
    gates_json TEXT NOT NULL,
    audio_anchors_json TEXT,
    pla_consent_logged INTEGER NOT NULL DEFAULT 0,
    pla_consent_at TEXT,
    rule_bundle_hash TEXT NOT NULL,
    lsms_packet_path TEXT,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    event_type TEXT NOT NULL,
    ref_id TEXT NOT NULL,
    outbound_bytes INTEGER NOT NULL DEFAULT 0,
    egress_blocked INTEGER NOT NULL DEFAULT 0,
    payload_summary TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_event_ref ON audit_logs(event_type, ref_id);
