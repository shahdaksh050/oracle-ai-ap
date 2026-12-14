"""Zero-config container and Render deployment bootstrap."""

import io
import json
import os
import secrets
from pathlib import Path

import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo

from . import workflows
from .admin import (
    HOME,
    initialize,
    migrate,
    seed_synthetic_tenants,
    write_synthetic_config,
)
from .db import ROOT, Actor, transaction
from .sample import fields, write_sample


def _normalize_dsn(raw: str) -> str:
    if raw.startswith("postgres://"):
        return "postgresql://" + raw[len("postgres://") :]
    return raw


def _runtime_dsn_from_admin(admin_dsn: str, password: str) -> str:
    return make_conninfo(admin_dsn, user="ap_runtime", password=password)


def _seed_demo_workflows(config_path: Path) -> None:
    """Populate representative AP workflows in synthetic mode if empty."""
    previous = os.environ.get("AP_CONFIG")
    os.environ["AP_CONFIG"] = str(config_path)
    try:
        cfg = json.loads(config_path.read_text(encoding="utf8"))
        if cfg.get("environment") != "synthetic":
            return
        clerk = Actor("saffron", "saffron-clerk", "clerk")
        finance = Actor("saffron", "saffron-finance", "finance")
        with transaction(clerk) as db:
            if db.execute("SELECT count(*) n FROM workflow").fetchone()["n"] > 0:
                return

        def ingest_pdf(name: str, data: dict) -> dict:
            buf = io.BytesIO()
            write_sample(buf, data)
            wid = workflows.start(clerk, name, buf.getvalue())
            return workflows.resume(clerk, wid)

        # 1. Queued invoice (full clerk -> finance lifecycle + Operations latency data)
        w1 = ingest_pdf("deccan-1001.pdf", fields("DEMO-1001", "10"))
        w1 = workflows.submit(clerk, w1["id"], w1["version"])
        workflows.approve(finance, w1["id"], w1["version"])

        # 2. Finance approval pending
        w2 = ingest_pdf("deccan-1002.pdf", fields("DEMO-1002", "15"))
        workflows.submit(clerk, w2["id"], w2["version"])

        # 3. High-value > ₹5,00,000 escalated for Executive authorization
        w3 = ingest_pdf("deccan-exec-5001.pdf", fields("EXEC-5001", "5500"))
        workflows.submit(clerk, w3["id"], w3["version"])

        # 4. Exception invoice needing clerk review (unfamiliar label 'bill no')
        unfamiliar = fields("DEMO-1003", "10")
        unfamiliar["bill no"] = unfamiliar.pop("number")
        ingest_pdf("deccan-exception-1003.pdf", unfamiliar)
    finally:
        if previous is None:
            os.environ.pop("AP_CONFIG", None)
        else:
            os.environ["AP_CONFIG"] = previous


def bootstrap() -> Path:
    """Ensure database, migrations, runtime config, demo workflows, and sample PDF exist."""
    config_path = Path(os.environ.get("AP_CONFIG", ROOT / ".runtime" / "app.json"))
    raw_admin = os.environ.get("AP_ADMIN_DSN") or os.environ.get("DATABASE_URL")

    if raw_admin:
        admin_dsn = _normalize_dsn(raw_admin)
        runtime_password = os.environ.get(
            "AP_RUNTIME_PASSWORD"
        ) or secrets.token_urlsafe(24)
        migrate(admin_dsn, runtime_password)
        if os.environ.get("AP_RUNTIME_PASSWORD"):
            with psycopg.connect(admin_dsn) as db:
                db.execute(
                    sql.SQL("ALTER ROLE ap_runtime WITH PASSWORD {}").format(
                        sql.Literal(runtime_password)
                    )
                )
        seed_synthetic_tenants(admin_dsn)
        if config_path.exists():
            cfg = json.loads(config_path.read_text(encoding="utf8"))
            cfg["dsn"] = _runtime_dsn_from_admin(admin_dsn, runtime_password)
            config_path.write_text(json.dumps(cfg, indent=2), encoding="utf8")
        else:
            write_synthetic_config(
                _runtime_dsn_from_admin(admin_dsn, runtime_password), config_path
            )
    else:
        initialize()

    _seed_demo_workflows(config_path)

    sample_pdf = HOME / "supplier-invoice.pdf"
    if not sample_pdf.exists():
        write_sample(sample_pdf, fields("DEMO-1001"))

    return config_path


if __name__ == "__main__":
    path = bootstrap()
    print(f"Bootstrap complete: {path}")
