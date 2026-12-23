"""Host-side CLI. No Python packages or system-wide configuration required."""
import argparse
import hmac
import json
import os
from pathlib import Path
import secrets
import subprocess
import urllib.parse
import urllib.request

ROOT = Path(__file__).resolve().parent
CONFIG = ROOT / ".env.audit"
KEYS = ("AUDIT_READ_TOKEN", "AUDIT_WRITE_TOKEN", "AUDIT_DB_PASSWORD", "AUDIT_DB_ADMIN_PASSWORD")


def init():
    # Never replace credentials for an existing volume.
    with os.fdopen(os.open(CONFIG, os.O_CREAT | os.O_WRONLY | os.O_EXCL, 0o600),
                   "w", encoding="ascii") as config:
        for key in KEYS:
            config.write(f"{key}={secrets.token_hex(32)}\n")
        config.write("AUDIT_PORT=18731\n")
    print("Created local .env.audit. Keep it private and retain it with the database.")


def settings():
    if not CONFIG.is_file():
        raise SystemExit("Missing .env.audit. For a new deployment run manage.py init first.")
    values = dict(line.split("=", 1) for line in CONFIG.read_text(encoding="ascii").splitlines())
    if set(values) != {*KEYS, "AUDIT_PORT"} or len({values[k] for k in KEYS}) != len(KEYS):
        raise SystemExit("Invalid audit configuration")
    if not 1 <= int(values["AUDIT_PORT"]) <= 65535:
        raise SystemExit("Invalid port")
    return values


def main():
    parser = argparse.ArgumentParser(description="Local daming audit service")
    commands = parser.add_subparsers(dest="action", required=True)
    for action in ("init", "up", "monitor", "stop", "metrics"):
        commands.add_parser(action)
    sync = commands.add_parser("sync")
    sync.add_argument("file", type=Path)
    sync.add_argument("--follow", action="store_true")
    for verb, field in (("tasks", "status"), ("events", "task_id")):
        query = commands.add_parser(verb)
        query.add_argument(field)
        query.add_argument("--before", type=int)
        query.add_argument("--limit", type=int, default=50)
    args = parser.parse_args()
    if args.action == "init":
        if CONFIG.exists():
            raise SystemExit("Credentials already exist. No changes made.")
        return init()
    config = settings()
    if args.action in ("up", "monitor", "stop"):
        env = dict(os.environ, **config, COMPOSE_DISABLE_ENV_FILE="1",
                   AUDIT_IMAGE="daming-task-audit:local")
        base = ["docker", "compose", "-p", "daming-task-audit", "-f", "compose.yaml"]
        if args.action in ("monitor", "stop"):
            # Compose may reuse the running scraper across invocations.
            # Give it a stable, separate token without mounting the API key.
            env["AUDIT_SCRAPE_TOKEN"] = hmac.digest(
                config["AUDIT_READ_TOKEN"].encode(), b"daming-audit/scrape/v1", "sha256"
            ).hex()
            base.extend(["-f", "monitor.yaml"])
        if args.action != "stop":
            subprocess.run(base + ["build", "api"], cwd=ROOT, env=env, check=True)
            cmd = ["up", "-d", "--no-build", "--wait"]
        else:
            cmd = ["stop"]
        subprocess.run(base + cmd, cwd=ROOT, env=env, check=True)
    elif args.action == "sync":
        env = dict(os.environ, AUDIT_WRITE_TOKEN=config["AUDIT_WRITE_TOKEN"],
                   AUDIT_PORT=config["AUDIT_PORT"])
        cmd = ["node", str(ROOT / "export.mjs"), str(args.file.resolve(strict=True))]
        subprocess.run(cmd + (["--follow"] if args.follow else []), env=env, check=True)
    else:
        query = {k: v for k, v in vars(args).items() if k != "action" and v is not None}
        url = f"http://127.0.0.1:{config['AUDIT_PORT']}/v1/{args.action}"
        if query:
            url += "?" + urllib.parse.urlencode(query)
        req = urllib.request.Request(url, headers={"Authorization": "Bearer " + config["AUDIT_READ_TOKEN"]})
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open(req, timeout=10) as response:
            print(json.dumps(json.load(response), ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
