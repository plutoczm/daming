import os
import secrets
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Literal

import psycopg
from fastapi import Depends, FastAPI, Header, HTTPException, Query
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, StringConstraints
from redis.exceptions import RedisError

from db import GROUP, STREAM, database, queue
from telemetry import Observe, exposition

Status = Literal["draft", "planned", "awaiting_approval", "queued", "running",
                 "reviewing", "completed", "blocked", "failed", "cancelled"]
Identifier = Annotated[str, StringConstraints(min_length=1, max_length=512, pattern=r"^[^\x00-\x1f]+$")]
Offset = Annotated[int, Field(strict=True, ge=0, le=9007199254740991)]


class Event(BaseModel):
    model_config = ConfigDict(extra="forbid")
    seq: Offset
    source_id: Identifier
    event_id: Identifier
    task_id: Identifier
    run_id: Identifier
    attempt_id: Identifier
    event_type: Identifier
    status: Status
    occurred_at: AwareDatetime


class Batch(BaseModel):
    model_config = ConfigDict(extra="forbid")
    after: Offset
    head: Offset
    events: list[Event] = Field(max_length=200)


def require(scope):
    token = os.environ[f"AUDIT_{scope}_TOKEN"]
    if len(token) < 32:
        raise RuntimeError("audit token too short")

    def authorize(authorization: str = Header(default="")):
        if not secrets.compare_digest(authorization.encode(), ("Bearer " + token).encode()):
            raise HTTPException(401, "invalid credentials")
    return [Depends(authorize)]


READ, WRITE = require("READ"), require("WRITE")
if os.environ["AUDIT_READ_TOKEN"] == os.environ["AUDIT_WRITE_TOKEN"]:
    raise RuntimeError("separate credentials required")


@asynccontextmanager
async def lifespan(app):
    with database(8) as connections:
        with connections.connection() as conn:
            conn.execute(Path("schema.sql").read_text(encoding="utf-8"))
        app.state.db = connections
        with queue() as client:
            app.state.queue = client
            yield


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(Observe)

if os.environ.get("AUDIT_SCRAPE_TOKEN"):
    @app.get("/internal/metrics", dependencies=require("SCRAPE"))
    def scrape():
        return exposition(metrics())


@app.exception_handler(RequestValidationError)
async def invalid_input(request, exc):
    return JSONResponse({"detail": "invalid parameters or event schema"}, status_code=422)


@app.get("/health")
def health():
    with app.state.db.connection() as conn:
        conn.execute("SELECT 1")
    return {"database": "ready"}


@app.get("/v1/cursor", dependencies=WRITE)
def cursor():
    with app.state.db.connection() as conn:
        return conn.execute("""
            SELECT position, source_id, event_id FROM audit_cursor
            LEFT JOIN audit_events ON seq=position
        """).fetchone()


@app.post("/v1/events", dependencies=WRITE)
def ingest(batch: Batch):
    end = batch.after + len(batch.events)
    if (end > batch.head or (not batch.events and end != batch.head)
            or any(e.seq != batch.after+i for i, e in enumerate(batch.events, 1))):
        raise HTTPException(409, "non-contiguous batch")
    try:
        with app.state.db.connection() as conn:
            current = conn.execute("SELECT * FROM audit_cursor FOR UPDATE").fetchone()
            if batch.after != current["position"] or batch.head < current["observed_head"]:
                raise HTTPException(409, "reload cursor or check for a replaced log")
            if batch.events:
                with conn.cursor() as cur:
                    cur.executemany("""
                        INSERT INTO audit_events(seq, source_id, event_id, task_id, run_id,
                                                 attempt_id, event_type, status, occurred_at)
                        VALUES (%(seq)s, %(source_id)s, %(event_id)s, %(task_id)s, %(run_id)s,
                                %(attempt_id)s, %(event_type)s, %(status)s, %(occurred_at)s)
                    """, [event.model_dump() for event in batch.events])
            conn.execute("""
                UPDATE audit_cursor SET position=%s, observed_head=%s, last_poll=now()
            """, (end, batch.head))
    except psycopg.errors.UniqueViolation:
        raise HTTPException(409, "event identity conflict") from None
    return {"position": end}


@app.get("/v1/events", dependencies=READ)
def history(task_id: Identifier, before: int = Query(2**63-1, ge=1, le=2**63-1),
            limit: int = Query(50, ge=1, le=200)):
    with app.state.db.connection() as conn:
        return conn.execute("""
            SELECT seq, task_id, source_id, event_id, run_id, attempt_id, event_type,
                   status, occurred_at, received_at, projected_at
            FROM audit_events WHERE task_id=%s AND seq<%s ORDER BY seq DESC LIMIT %s
        """, (task_id, before, limit)).fetchall()


@app.get("/v1/tasks", dependencies=READ)
def tasks(status: Status, before: int = Query(2**63-1, ge=1, le=2**63-1),
          limit: int = Query(50, ge=1, le=200)):
    with app.state.db.connection() as conn:
        return conn.execute("""
            SELECT e.task_id, e.seq, e.event_type, e.status, e.occurred_at, e.run_id, e.attempt_id
            FROM audit_latest l JOIN audit_events e USING(seq)
            WHERE l.status=%s AND l.seq<%s ORDER BY l.seq DESC LIMIT %s
        """, (status, before, limit)).fetchall()


@app.get("/v1/metrics", dependencies=READ)
def metrics():
    with app.state.db.connection() as conn:
        result = conn.execute("""
            SELECT position, observed_head-position AS source_gap, last_poll,
              (last_poll IS NULL OR last_poll < now()-interval '30 seconds') AS source_stale,
              (SELECT count(*) FROM audit_events WHERE projected_at IS NULL) AS backlog,
              (SELECT min(received_at) FROM audit_events WHERE projected_at IS NULL) AS oldest_pending,
              (SELECT jsonb_object_agg(status,n) FROM (
                SELECT status,count(*) AS n FROM audit_latest GROUP BY status
              ) counts) AS by_status
            FROM audit_cursor
        """).fetchone()
    counts = result["by_status"] or {}
    result.update(by_status=counts, failed_tasks=counts.get("failed", 0),
                  total_tasks=sum(counts.values()))
    try:
        groups = app.state.queue.xinfo_groups(STREAM)
        group = next((g for g in groups if g["name"] == GROUP), None)
        result["stream"] = ({"pending": group["pending"], "lag": group["lag"]}
                            if group else None)
    except RedisError:
        result["stream"] = None
    return result
