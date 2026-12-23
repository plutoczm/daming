"""Bounded labels only. No task identifiers, URLs, credentials or user input."""
from time import perf_counter

from prometheus_client import CollectorRegistry, Counter, Histogram, generate_latest
from prometheus_client.core import GaugeMetricFamily
from starlette.responses import Response

REGISTRY = CollectorRegistry()
REQUESTS = Counter("daming_http_requests", "Finished audit requests.",
                   ["operation", "code"], registry=REGISTRY)
LATENCY = Histogram("daming_http_duration_seconds", "Audit response time on the server.",
                    ["operation"], registry=REGISTRY,
                    buckets=(.001, .0025, .005, .01, .02, .035, .05, .075, .1,
                             .15, .25, .5, 1, 2.5, 5, 10, 30))
ROUTES = {("GET", "/v1/events"): "history", ("POST", "/v1/events"): "ingest",
          ("GET", "/v1/tasks"): "tasks", ("GET", "/v1/metrics"): "summary",
          ("GET", "/v1/cursor"): "cursor"}

# Record a baseline before the first burst so rate() includes that interval.
for operation in ROUTES.values():
    REQUESTS.labels(operation, "200")
    LATENCY.labels(operation)


class Observe:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        op = ROUTES.get((scope.get("method"), scope.get("path")))
        if not op:
            return await self.app(scope, receive, send)
        start, status = perf_counter(), 500

        async def capture(message):
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
            await send(message)

        try:
            await self.app(scope, receive, capture)
        finally:
            REQUESTS.labels(op, str(status)).inc()
            LATENCY.labels(op).observe(perf_counter() - start)


class Snapshot:
    def __init__(self, data):
        self.data = data

    def collect(self):
        for name in ("backlog", "failed_tasks", "total_tasks", "source_stale", "source_gap", "position"):
            yield GaugeMetricFamily("daming_audit_" + name, name, value=int(self.data[name]))
        stream = self.data["stream"]
        yield GaugeMetricFamily("daming_audit_stream_ready", "Queue group reachable.",
                                value=int(stream is not None))
        if stream is not None:
            for name in ("lag", "pending"):
                if stream.get(name) is not None:
                    yield GaugeMetricFamily("daming_audit_stream_" + name, name, value=stream[name])


def exposition(data):
    # Per-scrape state prevents stale Redis samples surviving an outage.
    snapshot = CollectorRegistry()
    snapshot.register(Snapshot(data))
    return Response(generate_latest(REGISTRY) + generate_latest(snapshot),
                    media_type="text/plain; version=0.0.4; charset=utf-8")
