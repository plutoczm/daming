"""Isolated local load test. Never accepts a remote target or operator credentials."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from http.client import HTTPConnection
import json
import math
from pathlib import Path
import secrets
import socket
from threading import Barrier
from time import perf_counter, sleep
from urllib.parse import urlencode
import urllib.error
import urllib.request

from integration import ENV, HTTP, PORT, PROJECT, READ, ROOT, WRITE, api, command, until

with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    GRAFANA = sock.getsockname()[1]
ENV.update(AUDIT_SCRAPE_TOKEN=secrets.token_hex(32), AUDIT_GRAFANA_PORT=str(GRAFANA))
COUNT = 6000
BATCH = 50


def compose(*args):
    return command("docker", "compose", "-p", PROJECT, "-f", "compose.yaml",
                   "-f", "monitor.yaml", *args, env=ENV)


def grafana(path):
    with HTTP.open(f"http://127.0.0.1:{GRAFANA}/api/{path}", timeout=10) as res:
        return json.load(res)


def query(expr):
    path = "datasources/proxy/uid/daming-prom/api/v1/query?"
    payload = grafana(path + urlencode({"query": expr}))
    assert payload["status"] == "success"
    return payload["data"]["result"]


def ready():
    try:
        return query('up{job="daming-audit"}')[0]["value"][1] == "1"
    except (IndexError, urllib.error.URLError):
        return False


def summary(durations, seconds, concurrency):
    ordered = sorted(durations)
    n = len(ordered)
    return {"requests": n, "concurrency": concurrency, "duration_s": round(seconds, 4),
            "requests_per_s": round(n / seconds, 2),
            **{f"p{p}_ms": round(1000 * ordered[math.ceil(n * p / 100) - 1], 3)
               for p in (50, 95, 99)}}


def ingest():
    now = datetime.now(timezone.utc).isoformat()
    statuses = ["draft", "planned", "queued", "running", "completed"]
    events = [dict(seq=i+1, source_id="synthetic", task_id=f"task-{i//5}",
                   run_id=f"run-{i//5}", attempt_id="first", event_id=f"event-{i}",
                   status="failed" if i%50 == 4 else statuses[i%5],
                   event_type="task_created" if i%5 == 0 else "task_transitioned",
                   occurred_at=now) for i in range(COUNT)]
    pages = [json.dumps(dict(after=i, head=COUNT, events=events[i:i+BATCH])).encode()
             for i in range(0, COUNT, BATCH)]
    conn = HTTPConnection("127.0.0.1", PORT, timeout=10)
    times = []
    start = perf_counter()
    try:
        for index, data in enumerate(pages, 1):
            t = perf_counter()
            conn.request("POST", "/v1/events", data, {"Content-Type": "application/json",
                                                    "Authorization": "Bearer " + WRITE})
            resp = conn.getresponse()
            body = resp.read()
            times.append(perf_counter() - t)
            assert resp.status == 200 and json.loads(body)["position"] == index * BATCH
        elapsed = perf_counter() - start
    finally:
        conn.close()
    until(lambda: api("metrics")["backlog"] == 0)
    drained = perf_counter() - start
    counts = api("metrics")
    assert counts["total_tasks"] == 1200 and counts["failed_tasks"] == 120
    return dict(summary(times, elapsed, 1), batch=BATCH, events=COUNT,
                accepted_events_per_s=round(COUNT/elapsed, 2), drain_including_ingest_s=round(drained, 3))


def history(concurrency, requests=1200):
    gate = Barrier(concurrency, timeout=20)

    def one_client(idx):
        conn = HTTPConnection("127.0.0.1", PORT, timeout=10)

        def get(i):
            task = f"task-{i % (COUNT//5)}"
            t = perf_counter()
            conn.request("GET", "/v1/events?task_id=" + task, headers={"Authorization": "Bearer " + READ})
            resp = conn.getresponse()
            body = resp.read()
            duration = perf_counter() - t
            assert resp.status == 200
            events = json.loads(body)
            assert len(events) == 5 and all(e["task_id"] == task for e in events)
            return duration

        try:
            for i in range(5):
                get(i)
            gate.wait()
            t = perf_counter()
            times = [get(i) for i in range(idx, requests, concurrency)]
            return t, perf_counter(), times
        finally:
            conn.close()

    with ThreadPoolExecutor(max_workers=concurrency) as pool:
        results = list(pool.map(one_client, range(concurrency)))
    elapsed = max(end for _, end, _ in results) - min(start for start, _, _ in results)
    return summary([t for _, _, series in results for t in series], elapsed, concurrency)


def verify():
    # A read credential does not grant access to the scrape endpoint.
    req = urllib.request.Request(f"http://127.0.0.1:{PORT}/internal/metrics",
                                 headers={"Authorization": "Bearer " + READ})
    try:
        HTTP.open(req)
    except urllib.error.HTTPError as exc:
        assert exc.code == 401
    else:
        raise AssertionError("expected scrape authentication failure")
    until(ready, timeout=45)
    dashboard = grafana("dashboards/uid/daming-audit")["dashboard"]
    assert len(dashboard["panels"]) == 10
    sleep(6)
    report = {"utc": datetime.now(timezone.utc).isoformat(), "mode": "synthetic-loopback",
              "ingest": ingest(), "history": [history(c) for c in (1, 8, 16)]}
    until(lambda: query("daming_audit_total_tasks")[0]["value"][1] == "1200")
    sleep(6)
    for panel in dashboard["panels"]:
        for target in panel["targets"]:
            assert query(target["expr"]), target["expr"]
    assert query("daming_audit_backlog")[0]["value"][1] == "0"
    assert query("daming_audit_failed_tasks")[0]["value"][1] == "120"
    assert float(query('max(increase(daming_http_requests_total{operation="ingest"}[2m]))')[0]["value"][1]) > 0
    assert int(query('sum(daming_http_requests_total{operation="history",code="200"})')[0]["value"][1]) == 3725
    return report


if __name__ == "__main__":
    if not __debug__:
        raise SystemExit("run without -O")
    parser = argparse.ArgumentParser()
    parser.add_argument("--hold", type=int, choices=range(301), default=0, metavar="0..300")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    print("isolated project", PROJECT, "Grafana port", GRAFANA, flush=True)
    compose("build", "api")
    try:
        compose("up", "-d", "--wait", "--no-build", "--wait-timeout", "120")
        report = verify()
        result = json.dumps(report, indent=2)
        print(result, flush=True)
        if args.output:
            with args.output.open("x", encoding="utf-8") as f:
                f.write(result + "\n")
        sleep(args.hold)
    except Exception:
        print(compose("ps", "--format", "{{.Service}} {{.State}} {{.Health}}"))
        raise
    finally:
        compose("down", "-t", "3", "--volumes")
