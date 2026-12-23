"""Run with Python 3.10+, Node 24 and Docker Compose on the local host."""
import json
from concurrent.futures import ThreadPoolExecutor
import os
from pathlib import Path
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
PROJECT = "daming-audit-test-" + secrets.token_hex(6)
READ, WRITE = secrets.token_hex(32), secrets.token_hex(32)
with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    PORT = sock.getsockname()[1]
ENV = dict(os.environ, AUDIT_DB_PASSWORD=secrets.token_hex(32), AUDIT_DB_ADMIN_PASSWORD=secrets.token_hex(32),
           AUDIT_READ_TOKEN=READ, AUDIT_WRITE_TOKEN=WRITE, AUDIT_PORT=str(PORT),
           AUDIT_IMAGE=PROJECT + ":local", COMPOSE_DISABLE_ENV_FILE="1")
HTTP = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def command(*args, env=None):
    return subprocess.run(args, cwd=ROOT, env=env, text=True, encoding="utf-8",
                          stdout=subprocess.PIPE, check=True, timeout=180).stdout.strip()


def compose(*args):
    return command("docker", "compose", "-p", PROJECT, "-f", "compose.yaml", *args, env=ENV)


def redis(*args):
    return compose("exec", "-T", "queue", "redis-cli", "--raw", *args)


def api(path, token=READ, data=None, code=200):
    req = urllib.request.Request(
        f"http://127.0.0.1:{PORT}/v1/{path}",
        headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"},
        data=None if data is None else json.dumps(data).encode())
    try:
        with HTTP.open(req, timeout=10) as response:
            assert response.status == code
            return json.load(response)
    except urllib.error.HTTPError as exc:
        if exc.code != code:
            raise
        return None


def until(predicate, timeout=40):
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if predicate():
            return
        time.sleep(0.5)
    raise AssertionError("timeout waiting for " + str(predicate))


def verify(file):
    # Exercise the host CLI with disposable settings, never the operator's file.
    cli = file.parent / "manage.py"
    for name in ("manage.py", "export.mjs"):
        shutil.copyfile(ROOT / name, file.parent / name)
    command(sys.executable, str(cli), "init")
    assert subprocess.run([sys.executable, str(cli), "init"], capture_output=True).returncode != 0
    temp_settings = file.parent / ".env.audit"
    temp_settings.write_text(
        "".join(f"{key}={ENV[key]}\n" for key in
                ("AUDIT_READ_TOKEN", "AUDIT_WRITE_TOKEN", "AUDIT_PORT",
                 "AUDIT_DB_PASSWORD", "AUDIT_DB_ADMIN_PASSWORD")), encoding="ascii")

    def local(*args):
        return json.loads(command(sys.executable, "-X", "utf8", str(cli), *args))

    command("node", "tests/fixture.mjs", str(file))

    def sync():
        return local("sync", str(file))

    assert compose("exec", "-T", "postgres", "psql", "-U", "audit", "-d", "audit",
                   "-Atc", "SHOW is_superuser") == "off"
    api("metrics", WRITE, code=401)
    api("cursor", READ, code=401)
    api("metrics", "", code=401)
    api("events", WRITE, {"head": 0, "after": 0, "events": [], "details": "x"}, 422)
    api("events", WRITE, {"head": 1, "after": 0, "events": []}, 409)
    sample = dict(source_id="fixture", event_id="duplicate", task_id="task", run_id="run",
                  attempt_id="attempt", status="draft", event_type="task_created",
                  occurred_at="2026-01-01T00:00:00Z")
    api("events", WRITE, {"after": 0, "head": 2,
                          "events": [dict(sample, seq=1), dict(sample, seq=2)]}, 409)
    assert api("cursor", WRITE)["position"] == 0
    print("PASS authorization, validation, gap detection, transaction rollback", flush=True)

    compose("stop", "-t", "2", "consumer", "publisher", "queue")
    assert sync() == {"position": 14, "head": 14}
    assert sync()["position"] == 14
    metrics = local("metrics")
    assert metrics["backlog"] == 14 and metrics["stream"] is None
    assert metrics["total_tasks"] == 0
    events = local("events", "alpha", "--limit", "2")
    assert [e["seq"] for e in events] == [6, 5]
    assert "private-marker" not in json.dumps(events)
    assert [e["seq"] for e in api("events?task_id=alpha&before=5")] == [4, 3, 2, 1]
    api("events", WRITE, {"head": 0, "after": 0, "events": []}, 409)
    print("PASS Redis offline, 14 durable events, repeat sync and pagination", flush=True)

    compose("start", "queue")
    until(lambda: redis("PING") == "PONG")
    stream = "audit:events"
    # Simulate a dead consumer with a pending delivery. Send a newer state first.
    group = redis("XGROUP", "CREATE", stream, "projectors", "0", "MKSTREAM")
    assert group == "OK" or "BUSYGROUP" in group
    dead = redis("XADD", stream, "*", "seq", "6")
    assert dead in redis("XREADGROUP", "GROUP", "projectors", "dead", "STREAMS", stream, ">")
    redis("XCLAIM", stream, "projectors", "dead", "0", dead, "IDLE", "30000")
    compose("start", "consumer")
    until(lambda: api("metrics")["backlog"] == 13)
    assert api("tasks?status=completed")[0]["task_id"] == "alpha"
    redis("XADD", stream, "*", "seq", "6")
    redis("XADD", stream, "*", "seq", "1")
    until(lambda: redis("XLEN", stream) == "0")
    assert api("metrics")["backlog"] == 12
    assert api("tasks?status=completed")[0]["seq"] == 6
    print("PASS abandoned message reclaimed, duplicate and late delivery", flush=True)

    compose("up", "-d", "--no-build", "--scale", "consumer=2", "--wait")
    until(lambda: api("metrics")["backlog"] == 0 and redis("XLEN", stream) == "0")
    metrics = api("metrics")
    assert metrics["total_tasks"] == 3 and metrics["failed_tasks"] == 1
    assert metrics["by_status"] == {"completed": 1, "failed": 1, "queued": 1}
    assert metrics["stream"] == {"pending": 0, "lag": 0}
    assert local("tasks", "failed")[0]["task_id"] == "beta"
    assert api("tasks?status=queued")[0]["task_id"] == "gamma"
    assert api("events?task_id=beta")[0]["projected_at"] is not None
    print("PASS two consumers, 3 tasks, 1 failure, backlog=0", flush=True)

    compose("restart", "-t", "3", "api")
    until(lambda: compose("ps", "--format", "{{.Health}}", "api") == "healthy")
    assert sync()["position"] == 14
    assert api("metrics")["by_status"] == metrics["by_status"]
    print("PASS API restart and persisted checkpoint", flush=True)

    # Exercise the service boundary with synthetic API input, independently
    # of the 14 Engine events. Stop the workers to inspect the exact backlog.
    compose("stop", "-t", "2", "consumer", "publisher")
    statuses = ["draft", "planned", "queued", "running", "failed"]
    bulk = [dict(sample, seq=i+15, event_id=f"bulk-{i}", task_id=f"batch-{i//5}",
                 event_type="task_created" if i%5 == 0 else "task_transitioned",
                 status=statuses[i%5]) for i in range(1000)]
    pages = [dict(after=i+14, head=1014, events=bulk[i:i+200]) for i in range(0, 1000, 200)]

    def race(_):
        try:
            api("events", WRITE, pages[0])
            return 200
        except urllib.error.HTTPError as err:
            return err.code

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(race, [0, 1])) == [200, 409]
    assert api("metrics")["source_gap"] == 800
    for page in pages[1:]:
        api("events", WRITE, page)
    assert api("metrics")["backlog"] == 1000
    print("PASS concurrent writers, 5 batches, 1000 pending synthetic events", flush=True)

    compose("start", "publisher")
    until(lambda: redis("XLEN", stream) == "1000")
    # Lose exactly one test delivery before consumption. No changes to PG or clocks.
    lost_id = redis("XRANGE", stream, "-", "+", "COUNT", "1").splitlines()[0]
    assert redis("XDEL", stream, lost_id) == "1"
    compose("start", "consumer")
    until(lambda: api("metrics")["backlog"] == 1)
    print("PASS 999 consumed, one lost message awaiting redelivery", flush=True)
    until(lambda: api("metrics")["backlog"] == 0, timeout=85)
    final = api("metrics")
    assert final["position"] == 1014 and final["source_gap"] == 0
    assert final["total_tasks"] == 203 and final["failed_tasks"] == 201
    assert final["source_stale"] is True
    print("PASS automatic redelivery, 1014 events, 203 tasks, 201 failed, backlog=0", flush=True)


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("run without -O")
    print("isolated Compose project", PROJECT, flush=True)
    with tempfile.TemporaryDirectory(prefix="daming-audit-") as folder:
        compose("build", "api")
        try:
            compose("up", "-d", "--no-build", "--wait", "--wait-timeout", "90")
            verify(Path(folder) / "test.sqlite")
        except Exception:
            print(compose("logs", "--tail", "15", "api", "consumer", "publisher"))
            raise
        finally:
            # Random project name and project-scoped, disposable fixture volumes only.
            compose("down", "-t", "3", "--volumes")
