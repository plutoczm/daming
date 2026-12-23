-- One deployment follows exactly one daming event log.
CREATE TABLE IF NOT EXISTS audit_cursor (
    singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    position bigint NOT NULL DEFAULT 0,
    observed_head bigint NOT NULL DEFAULT 0,
    last_poll timestamptz
);
INSERT INTO audit_cursor DEFAULT VALUES ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS audit_events (
    seq bigint PRIMARY KEY,
    source_id text NOT NULL,
    event_id text NOT NULL,
    task_id text NOT NULL,
    run_id text NOT NULL,
    attempt_id text NOT NULL,
    event_type text NOT NULL,
    status text NOT NULL,
    occurred_at timestamptz NOT NULL,
    received_at timestamptz NOT NULL DEFAULT now(),
    published_at timestamptz,
    projected_at timestamptz,
    UNIQUE (source_id, event_id)
);
CREATE INDEX IF NOT EXISTS audit_task_history ON audit_events(task_id, seq DESC);
CREATE INDEX IF NOT EXISTS audit_delivery ON audit_events(published_at NULLS FIRST, seq)
    WHERE projected_at IS NULL;
CREATE TABLE IF NOT EXISTS audit_latest (
    task_id text PRIMARY KEY,
    seq bigint NOT NULL REFERENCES audit_events(seq),
    status text NOT NULL
);
CREATE INDEX IF NOT EXISTS audit_by_status ON audit_latest(status, seq DESC);
