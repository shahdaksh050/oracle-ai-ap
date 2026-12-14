import json

from ap import admin as ap_admin
from ap import bootstrap, documents


def test_health_and_assetlinks(pilot, monkeypatch):
    p = pilot
    res = p.client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["database"] == "connected"

    assert p.client.get("/.well-known/assetlinks.json").json() == []
    monkeypatch.setenv("ANDROID_PACKAGE_NAME", "com.oracleai.apworkspace")
    monkeypatch.setenv("ANDROID_SHA256_FINGERPRINT", "AA:BB:CC")
    links = p.client.get("/.well-known/assetlinks.json").json()
    assert links[0]["target"]["package_name"] == "com.oracleai.apworkspace"
    assert links[0]["target"]["sha256_cert_fingerprints"] == ["AA:BB:CC"]


def test_demo_accounts_visibility_by_environment(pilot):
    p = pilot
    assert p.client.get("/api/demo-accounts").status_code == 404

    keys_path = p.tmp / "demo-keys.json"
    keys_path.write_text(json.dumps({p.actor.user: "synthetic-demo-token"}))
    res = p.client.get("/api/demo-accounts")
    assert res.status_code == 200
    assert res.json()["environment"] == "synthetic"

    cfg = json.loads(p.cfg.read_text())
    cfg["environment"] = "pilot"
    p.cfg.write_text(json.dumps(cfg))
    assert p.client.get("/api/demo-accounts").status_code == 404


def test_security_specs_and_audit_endpoint(pilot):
    p = pilot
    specs = p.request("GET", "/security/specs").json()
    assert len(specs["stages"]) == 3
    assert specs["executive_above_inr"] == "500000.00"

    malicious = p.request(
        "POST",
        "/security/audit",
        json={
            "code": "def adapt(row):\n    import os\n    os.system('id')\n    return {'number': row['bill_no']}",
            "sql": "DELETE FROM vendor WHERE 1=1",
            "aliases": {"bill_no": "number"},
        },
    ).json()
    assert malicious["status"] == "REJECTED"
    assert malicious["ast_audit"]["risk_score"] == 1.0
    assert not malicious["sql_check"]["approved"]

    bad_sql = p.request(
        "POST",
        "/security/audit",
        json={
            "code": "def adapt(row):\n    return {'number': row['bill_no']}",
            "sql": "DROP TABLE ap.queue",
            "aliases": {"bill_no": "number"},
        },
    ).json()
    assert bad_sql["status"] == "REJECTED"
    assert not bad_sql["sql_check"]["approved"]

    clean = p.request(
        "POST",
        "/security/audit",
        json={
            "code": "def adapt(row):\n    return {'number': row['bill_no']}",
            "sql": "SELECT name FROM vendor WHERE tenant = :tenant AND gstin = :gstin",
            "aliases": {"bill_no": "number"},
        },
    ).json()
    assert clean["status"] == "APPROVED"
    assert clean["ast_audit"]["risk_score"] == 0.0
    assert clean["sql_check"]["approved"]


def test_orchestrator_and_view_routing(pilot, monkeypatch):
    p = pilot
    assert (
        p.client.post("/api/orchestrate", json={"user_intent": "pay"}).status_code
        == 401
    )

    fin = p.request(
        "POST",
        "/orchestrate",
        json={"user_intent": "Process GST invoice and queue payment"},
    ).json()
    assert fin["mode"] == "deterministic"
    assert fin["steps"][-1]["target_pod"] == "Guardrail_Verification_System"
    assert [s["target_pod"] for s in fin["steps"][:3]] == [
        "Ingestion_Pod",
        "Validation_Pod",
        "Database_Pod",
    ]

    adp = p.request(
        "POST",
        "/orchestrate",
        json={"user_intent": "Synthesize new supplier adapter"},
    ).json()
    assert adp["steps"][0]["target_pod"] == "API_Synthesis_Pod"
    assert adp["steps"][-1]["target_pod"] == "Guardrail_Verification_System"

    # LLM output lacking final guardrail step must have Guardrail_Verification_System appended.
    cfg = json.loads(p.cfg.read_text())
    cfg["model"] = {"name": "fixture", "url": "https://private.invalid/"}
    p.cfg.write_text(json.dumps(cfg))
    monkeypatch.setattr(
        documents,
        "model_json",
        lambda _: {
            "workflow_id": "WF-TEST",
            "steps": [
                {
                    "step_sequence": 1,
                    "target_pod": "Ingestion_Pod",
                    "action": "EXTRACT_INVOICE",
                    "payload": {},
                }
            ],
        },
    )
    llm_res = p.request(
        "POST",
        "/orchestrate",
        json={"user_intent": "Approve GST invoice payment"},
    ).json()
    assert llm_res["mode"] == "llm"
    assert llm_res["steps"][-1]["target_pod"] == "Guardrail_Verification_System"

    monkeypatch.setattr(documents, "resolve_model_config", lambda: None)
    assert p.request("GET", "/view?q=show security").json()["component"] == "security"
    assert p.request("GET", "/view?q=show agents").json()["component"] == "agents"
    assert (
        p.request("GET", "/view?q=show telemetry").json()["component"] == "operations"
    )


def test_maintenance_run_and_sample_invoice(pilot):
    p = pilot
    assert p.request("POST", "/maintenance/run", "finance").status_code == 403
    maint = p.request("POST", "/maintenance/run", "clerk").json()
    assert maint["tenant"] == p.tenant
    assert maint["recovery"] == "idle"
    assert maint["optimization"]["status"] == "no_candidate"

    pdf = p.request("GET", "/sample-invoice", "clerk")
    assert pdf.status_code == 200
    assert pdf.content.startswith(b"%PDF-")


def test_workflow_timings_assist_context_and_adapter_code(pilot):
    p = pilot
    from ap.sample import fields

    # 1. Standard invoice has LangGraph pod timings and rich context fields
    ready = p.upload(fields("TRACE-01"))
    detail = p.request("GET", f"/workflows/{ready['id']}").json()
    assert [t["pod"] for t in detail["timings"]] == [
        "Ingestion_Pod",
        "Validation_Pod",
        "Database_Pod",
    ]
    ctx = p.request("GET", "/context?q=TRACE-01").json()
    assert ctx[0]["number"] == "TRACE-01" and ctx[0]["amount"] == "1180.00"

    # 2. Exception invoice gets suggested adapter & auto-fix fields from AI Copilot, isolated across tenants
    bad = fields("EX-01")
    bad["bill no"] = bad.pop("number")
    exc_row = p.upload(bad)
    assert exc_row["stage"] == "review"
    assist = p.request("POST", f"/workflows/{exc_row['id']}/assist").json()
    assert assist["mode"] == "deterministic"
    assert assist["suggested_adapter"] == {"bill no": "number"}
    assert assist["suggested_fields"]["number"] == "EX-01"
    assert assist["suggested_page"] == 1
    assert "vendor_message" in assist
    assert (
        p.request("POST", f"/workflows/{exc_row['id']}/assist", other=True).status_code
        == 404
    )
    # Apply AI Auto-Fix fields -> workflow transitions directly to ready
    fixed = p.request(
        "PUT",
        f"/workflows/{exc_row['id']}/fields",
        json={
            "fields": assist["suggested_fields"],
            "page": assist["suggested_page"],
            "reason": assist["suggested_reason"],
            "version": exc_row["version"],
        },
    ).json()
    assert fixed["stage"] == "ready"

    # 3. Adapters listing includes generated Python code and supports AST-verified synthetic preview
    staged = p.request(
        "POST", "/adapters", json={"aliases": {"bill no": "number"}}
    ).json()
    listed = p.request("GET", "/adapters").json()
    assert "def adapt(row):" in listed[0]["code"]
    preview = p.request(
        "POST",
        f"/adapters/{staged['id']}/preview",
        json={"sample_row": {"bill no": "SYN-42"}},
    ).json()
    assert preview["ast_status"] == "APPROVED"
    assert preview["projected_output"] == {"number": "SYN-42"}


def test_bootstrap_with_external_dsn(database, tmp_path, monkeypatch):
    admin, _ = database
    cfg_file = tmp_path / "boot-app.json"
    monkeypatch.setenv("AP_ADMIN_DSN", admin)
    monkeypatch.setenv("AP_CONFIG", str(cfg_file))
    monkeypatch.setenv("AP_RUNTIME_PASSWORD", ap_admin.cluster()["runtime"])
    result = bootstrap.bootstrap()
    assert result == cfg_file
    assert cfg_file.exists()
    data = json.loads(cfg_file.read_text())
    assert data["environment"] == "synthetic"
    assert len(data["accounts"]) == 8
    # Verify representative demo workflows were seeded across stages.
    monkeypatch.setenv("AP_CONFIG", str(cfg_file))
    from ap.db import Actor, transaction

    with transaction(Actor("saffron", "saffron-clerk", "clerk")) as db:
        stages = {
            r["stage"] for r in db.execute("SELECT stage FROM workflow").fetchall()
        }
    assert {"queued", "pending", "executive", "review"} <= stages
    # Re-running bootstrap is idempotent.
    assert bootstrap.bootstrap() == cfg_file
