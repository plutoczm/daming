import logging
import os
import socket
import sys
import time

import psycopg
from redis.exceptions import RedisError, ResponseError

from db import GROUP, STREAM, database, queue

CONSUMER = f"{socket.gethostname()}-{os.getpid()}"
BATCH = 100
CLAIM_IDLE_MS = 15000


def publish(client, connections):
    # Limit queue growth during consumer outages. PostgreSQL keeps the backlog.
    if client.xlen(STREAM) >= 5000:
        return False
    with connections.connection() as conn:
        rows = conn.execute("""
            SELECT seq FROM audit_events
            WHERE projected_at IS NULL
              AND (published_at IS NULL OR published_at < now()-interval '60 seconds')
            ORDER BY published_at NULLS FIRST, seq
            LIMIT %s FOR UPDATE SKIP LOCKED
        """, (BATCH,)).fetchall()
        if not rows:
            return False
        ids = [row["seq"] for row in rows]
        # The queue only receives sequence numbers. A failed commit after XADD
        # can cause a duplicate, which the projector handles under a row lock.
        with client.pipeline(transaction=False) as pipe:
            for seq in ids:
                pipe.xadd(STREAM, {"seq": seq})
            pipe.execute()
        conn.execute("UPDATE audit_events SET published_at=now() WHERE seq=ANY(%s)", (ids,))
    return True


def project(conn, sequences):
    # Lock events in sequence order and upsert tasks in task order. Multiple
    # changes to the same task in one delivery produce a single latest row.
    conn.execute("""
        WITH locked AS (
            SELECT seq FROM audit_events
            WHERE seq=ANY(%s) AND projected_at IS NULL ORDER BY seq FOR UPDATE
        ), applied AS (
            UPDATE audit_events e SET projected_at=now() FROM locked
            WHERE e.seq=locked.seq RETURNING e.task_id, e.seq, e.status
        )
        INSERT INTO audit_latest(task_id, seq, status)
        SELECT DISTINCT ON (task_id) task_id, seq, status FROM applied
        ORDER BY task_id, seq DESC
        ON CONFLICT(task_id) DO UPDATE SET seq=excluded.seq, status=excluded.status
        WHERE audit_latest.seq < excluded.seq
    """, (sequences,))


def consume(client, connections):
    try:
        client.xgroup_create(STREAM, GROUP, id="0-0", mkstream=True)
    except ResponseError as exc:
        if "BUSYGROUP" not in str(exc):
            raise
    start = "0-0"
    while True:
        start, pending, *_ = client.xautoclaim(
            STREAM, GROUP, CONSUMER, CLAIM_IDLE_MS, start_id=start, count=BATCH)
        if not pending:
            entries = client.xreadgroup(GROUP, CONSUMER, {STREAM: ">"}, count=BATCH, block=1000)
            if not entries:
                continue
            pending = entries[0][1]
        with connections.connection() as conn:
            project(conn, [int(fields["seq"]) for _, fields in pending])
        # Only acknowledge after the PostgreSQL transaction commits. This is a
        # single consumer group, so acknowledged messages can be removed.
        ids = [key for key, _ in pending]
        with client.pipeline() as pipe:
            pipe.xack(STREAM, GROUP, *ids)
            pipe.xdel(STREAM, *ids)
            pipe.execute()


def run(role):
    with database(1) as connections, queue() as client:
        while True:
            try:
                if role == "consumer":
                    consume(client, connections)
                elif role == "publisher":
                    if not publish(client, connections):
                        time.sleep(0.5)
                else:
                    raise ValueError("invalid role")
            except (RedisError, psycopg.OperationalError) as exc:
                logging.warning("%s temporarily unavailable (%s)", role, type(exc).__name__)
                time.sleep(2)


if __name__ == "__main__":
    run(sys.argv[1])
