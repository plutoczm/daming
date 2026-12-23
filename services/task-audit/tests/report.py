"""Build a standalone performance report from successful benchmark JSON runs."""
import argparse
import json
import math
from pathlib import Path


def validate(run):
    if run["mode"] != "synthetic-loopback":
        raise ValueError("expected isolated benchmark data")
    if [x["concurrency"] for x in run["history"]] != [1, 8, 16]:
        raise ValueError("expected concurrency 1/8/16")
    ingest = run["ingest"]
    if (ingest["events"], ingest["batch"], ingest["requests"]) != (6000, 50, 120):
        raise ValueError("incompatible ingest sample")
    for row in [ingest, *run["history"]]:
        for k in ("p50_ms", "p95_ms", "p99_ms", "requests_per_s", "requests"):
            if not math.isfinite(row[k]) or row[k] <= 0:
                raise ValueError(k)
    if any(x["requests"] != 1200 for x in run["history"]):
        raise ValueError("incompatible read sample")
    return run


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("runs", nargs="+", type=Path)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    runs = [validate(json.loads(p.read_text(encoding="utf-8-sig"))) for p in args.runs]
    data = json.dumps(runs, allow_nan=False).replace("<", r"\u003c")
    template = Path(__file__).with_name("report.html").read_text(encoding="utf-8")
    with args.output.open("x", encoding="utf-8") as output:
        output.write(template.replace("/*RUNS*/[]", data))
