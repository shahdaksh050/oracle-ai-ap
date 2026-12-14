import io
import json
import logging
import os
import uuid
from pathlib import Path
from typing import Annotated, Any, Literal
from uuid import UUID

import httpx
import psycopg
from cryptography.fernet import Fernet, InvalidToken
from fastapi import (
    Depends,
    FastAPI,
    File,
    HTTPException,
    Query,
    Request,
    Response,
    UploadFile,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import Field, ValidationError

from . import adapters, batches, documents, maintenance, sample, workflows
from .db import ROOT, Actor, authenticate, settings, transaction, workflow
from .documents import LIMIT, context_vector, read_object
from .policy import CAP, POLICY, RULES, Invoice, Strict

app = FastAPI(
    title="Enterprise Oracle · Accounts Payable",
    version="0.2.0",
    description=(
        "100% AI-Native Enterprise Accounts Payable Suite with LangGraph multi-agent orchestration, "
        "RapidOCR + Vision AI extraction, 3-way PO/GRN matching, GST compliance, and 3-Stage Zero-Trust Guardrails. "
        "OpenAPI 3.1 endpoints enable external autonomous agents and ERPs to build on top of this platform."
    ),
)

_cors_raw = os.environ.get("AP_CORS_ORIGINS", "").strip()
if _cors_raw:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[o.strip() for o in _cors_raw.split(",") if o.strip()],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )
else:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=False,
        allow_methods=["*"],
        allow_headers=["*"],
    )


class SignIn(Strict):
    token: str = Field(min_length=16, max_length=256)


class Version(Strict):
    version: int = Field(ge=1)


class Correction(Version):
    fields: Invoice
    reason: str = Field(min_length=3, max_length=500)
    page: int = Field(ge=1, le=12)


class Dismiss(Version):
    reason: str = Field(min_length=3, max_length=500)


class AdapterInput(Strict):
    aliases: dict[str, str]


class SecurityAuditInput(Strict):
    code: str = Field(min_length=1, max_length=10000)
    sql: str | None = Field(default=None, max_length=5000)
    aliases: dict[str, str] = Field(default_factory=dict)


class OrchestrateInput(Strict):
    user_intent: str = Field(min_length=2, max_length=500)
    context_data: dict[str, Any] = Field(default_factory=dict)


class OrchestratorStep(Strict):
    step_sequence: int = Field(ge=1)
    target_pod: Literal[
        "Ingestion_Pod",
        "Validation_Pod",
        "Database_Pod",
        "API_Synthesis_Pod",
        "Guardrail_Verification_System",
    ]
    action: str = Field(min_length=2, max_length=120)
    payload: dict[str, Any] = Field(default_factory=dict)


class ExecutionGraph(Strict):
    workflow_id: str = Field(min_length=2, max_length=64)
    steps: list[OrchestratorStep] = Field(min_length=1, max_length=10)


@app.middleware("http")
async def protect(request, call_next):
    if (
        request.method not in ("GET", "HEAD", "OPTIONS")
        and request.headers.get("sec-fetch-site") == "cross-site"
    ):
        return Response(status_code=403)
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "no-referrer"
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


def identity(request: Request):
    header = request.headers.get("authorization", "")
    if header.startswith("Bearer "):
        return authenticate(header[7:])
    try:
        token = (
            Fernet(settings()["key"])
            .decrypt(request.cookies.get("ap_session", "").encode(), ttl=8 * 3600)
            .decode()
        )
    except (InvalidToken, ValueError):
        raise HTTPException(401, "Sign in to your workspace.")
    return authenticate(token)


User = Annotated[Actor, Depends(identity)]


@app.get("/health", tags=["Health & Discovery"])
def health():
    try:
        cfg = settings()
        with psycopg.connect(cfg["dsn"], connect_timeout=3) as db:
            db.execute("SELECT 1").fetchone()
    except Exception as exc:
        raise HTTPException(
            503, f"Database unavailable ({type(exc).__name__})"
        ) from exc
    return {
        "status": "ok",
        "service": "oracle-ai-ap",
        "policy": POLICY,
        "environment": cfg.get("environment", "unknown"),
        "database": "connected",
    }


@app.get("/.well-known/assetlinks.json", tags=["Health & Discovery"])
def assetlinks():
    package = os.environ.get("ANDROID_PACKAGE_NAME", "").strip()
    fingerprint = os.environ.get("ANDROID_SHA256_FINGERPRINT", "").strip()
    if not package or not fingerprint:
        return []
    return [
        {
            "relation": ["delegate_permission/common.handle_all_urls"],
            "target": {
                "namespace": "android_app",
                "package_name": package,
                "sha256_cert_fingerprints": [fingerprint],
            },
        }
    ]


@app.get("/api/demo-accounts", tags=["Authentication"])
def demo_accounts():
    cfg = settings()
    if cfg.get("environment") != "synthetic":
        raise HTTPException(404, "Demo accounts are disabled outside synthetic mode.")
    cfg_path = Path(os.environ.get("AP_CONFIG", ROOT / ".runtime" / "app.json"))
    keys_path = cfg_path.parent / "demo-keys.json"
    if not keys_path.exists():
        raise HTTPException(404, "Synthetic demo keys unavailable.")
    keys = json.loads(keys_path.read_text(encoding="utf8"))
    accounts = [
        {
            "user": acc["user"],
            "tenant": acc["tenant"],
            "role": acc["role"],
            "token": keys[acc["user"]],
        }
        for acc in cfg.get("accounts", [])
        if acc["user"] in keys
    ]
    return {"environment": "synthetic", "accounts": accounts}


@app.post("/api/session", tags=["Authentication"])
def login(body: SignIn, response: Response):
    actor = authenticate(body.token)
    cfg = settings()
    cookie = Fernet(cfg["key"]).encrypt(body.token.encode()).decode()
    response.set_cookie(
        "ap_session",
        cookie,
        max_age=8 * 3600,
        httponly=True,
        samesite="strict",
        secure=cfg.get("environment") != "synthetic",
    )
    return actor


@app.delete("/api/session", tags=["Authentication"])
def logout(response: Response):
    response.delete_cookie("ap_session")
    return {"signed_out": True}


@app.get("/api/me", tags=["Authentication"])
def me(actor: User):
    with transaction(actor) as db:
        mode = db.execute("SELECT queue_enabled FROM controls").fetchone()
    return {
        "tenant": actor.tenant,
        "user": actor.user,
        "role": actor.role,
        "queue_enabled": bool(mode and mode["queue_enabled"]),
    }


@app.get("/api/workflows", tags=["Workflows & Ingestion"])
def inbox(actor: User):
    with transaction(actor) as db:
        return db.execute("""SELECT w.id,stage,version,fields->>'number' number,fields->>'supplier' supplier,
            fields->>'total' amount,filename,created FROM workflow w JOIN document d ON (w.tenant,w.document_id)=(d.tenant,d.id)
            ORDER BY created DESC""").fetchall()


@app.post("/api/workflows", status_code=201, tags=["Workflows & Ingestion"])
def upload(actor: User, file: Annotated[UploadFile, File()]):
    actor.require("clerk")
    wid = workflows.start(actor, file.filename or "document", file.file.read(LIMIT + 1))
    return workflows.resume(actor, wid)


@app.get("/api/workflows/{wid}", tags=["Workflows & Ingestion"])
def details(wid: UUID, actor: User):
    with transaction(actor) as db:
        row = workflow(db, wid)
        row["events"] = db.execute(
            "SELECT kind,actor,details,created FROM event WHERE workflow_id=%s ORDER BY id",
            (wid,),
        ).fetchall()
        row["timings"] = db.execute(
            "SELECT pod,elapsed_ms,recorded FROM timing WHERE workflow_id=%s ORDER BY recorded",
            (wid,),
        ).fetchall()
        if row["batch_id"]:
            row["batch"] = db.execute(
                "SELECT id,amount,amount::text AS amount_exact,status,items FROM batch WHERE id=%s",
                (row["batch_id"],),
            ).fetchone()
        row["components"] = ["source", "fields", "matches", "history"]
        return row


@app.get("/api/workflows/{wid}/source", tags=["Workflows & Ingestion"])
def source(wid: UUID, actor: User):
    with transaction(actor) as db:
        row = workflow(db, wid)
        blob, mime = read_object(db, actor, row["document_id"])
    return Response(
        blob,
        media_type=mime,
        headers={
            "Content-Disposition": "inline",
            "Content-Security-Policy": "sandbox; default-src 'none'",
        },
    )


@app.post("/api/workflows/{wid}/resume", tags=["Workflows & Ingestion"])
def resume(wid: UUID, actor: User):
    return workflows.resume(actor, wid)


@app.put("/api/workflows/{wid}/fields", tags=["Workflows & Ingestion"])
def correct(wid: UUID, body: Correction, actor: User):
    return workflows.correct(
        actor,
        wid,
        body.version,
        body.fields.model_dump(mode="json"),
        body.reason.strip(),
        body.page,
    )


@app.post("/api/workflows/{wid}/submit", tags=["Approvals & Batches"])
def submit(wid: UUID, body: Version, actor: User):
    return workflows.submit(actor, wid, body.version)


@app.post("/api/workflows/{wid}/approve", tags=["Approvals & Batches"])
def approve(wid: UUID, body: Version, actor: User):
    return workflows.approve(actor, wid, body.version)


@app.post("/api/workflows/{wid}/dismiss", tags=["Workflows & Ingestion"])
def dismiss(wid: UUID, body: Dismiss, actor: User):
    return workflows.dismiss(actor, wid, body.version, body.reason)


class AssistResponse(Strict):
    diagnosis: str = Field(min_length=2, max_length=600)
    recommended_action: str = Field(min_length=2, max_length=600)
    suggested_adapter: dict[str, str] | None = None
    suggested_fields: dict[str, Any] | None = None
    suggested_page: int | None = None
    suggested_reason: str | None = None
    vendor_message: str = Field(min_length=2, max_length=1000)


COMMON_ALIASES = {
    "bill no": "number",
    "bill number": "number",
    "inv no": "number",
    "invoice no": "number",
    "bill date": "date",
    "vendor": "supplier",
    "supplier gstin": "supplier",
}


def _auto_repair_from_pdf(blob: bytes, mime: str, current_fields: dict[str, Any]):
    if mime != "application/pdf":
        return None, None
    from pypdf import PdfReader

    rows = []
    present_labels = set()
    for page_no, page in enumerate(PdfReader(io.BytesIO(blob)).pages, 1):
        for line in (page.extract_text() or "").splitlines():
            rows.append((page_no, line))
            label, sep, _ = line.partition(":")
            if sep:
                present_labels.add(label.strip().lower())
    candidate, _, issues = documents.labelled(rows, COMMON_ALIASES)
    if issues:
        return None, None
    try:
        validated = Invoice.model_validate(candidate).model_dump(mode="json")
    except ValidationError:
        return None, None
    if validated == current_fields:
        return None, None
    used_aliases = {
        k: v
        for k, v in COMMON_ALIASES.items()
        if k in present_labels and k not in Invoice.model_fields
    }
    return validated, (used_aliases or None)


@app.post("/api/workflows/{wid}/assist", tags=["AI Agents & Copilot"])
def assist(wid: UUID, actor: User):
    """AI Exception & Escalation Copilot: diagnose workflow issues, auto-repair aliases, and draft messages."""
    with transaction(actor) as db:
        row = workflow(db, wid)
        blob, mime = read_object(db, actor, row["document_id"])
    issues = row["issues"] or []
    fields_data = row["fields"] or {}
    stage_name = row["stage"]
    repaired_fields, repaired_aliases = _auto_repair_from_pdf(blob, mime, fields_data)
    mode = "deterministic"
    result = None
    if documents.resolve_model_config():
        try:
            prompt = (
                "SYSTEM INSTRUCTION: Enterprise AP Exception & Escalation Copilot.\n"
                "Analyze this invoice workflow and produce concise, actionable guidance for the operator. "
                "Do NOT invent financial figures not in the data.\n"
                f"Stage: {stage_name}\n"
                f"Issues: {json.dumps(issues)}\n"
                f"Fields: {json.dumps(fields_data)}\n"
                f"Matches: {json.dumps(row['matches'])}\n"
                "Return ONLY JSON matching: "
                + json.dumps(AssistResponse.model_json_schema())
            )
            raw = documents.model_json([{"role": "user", "content": prompt}])
            result = AssistResponse.model_validate(raw)
            if repaired_fields and not result.suggested_fields:
                result.suggested_fields = repaired_fields
                result.suggested_page = 1
                result.suggested_reason = (
                    "AI Copilot auto-mapped supplier label from source page 1"
                )
            if repaired_aliases and not result.suggested_adapter:
                result.suggested_adapter = repaired_aliases
            mode = "llm"
        except (
            httpx.HTTPError,
            ValidationError,
            ValueError,
            KeyError,
            IndexError,
            TypeError,
        ) as exc:
            logging.getLogger(__name__).info(
                "Assist inference unavailable (%s)", type(exc).__name__
            )
    if result is None:
        inv_no = (
            (repaired_fields or {}).get("number")
            or fields_data.get("number")
            or "Unidentified Invoice"
        )
        supplier = fields_data.get("supplier") or "Vendor"
        total = fields_data.get("total") or "0.00"
        suggested_adapter = repaired_aliases
        if repaired_fields:
            diagnosis = (
                "AI Copilot detected an unmapped supplier label in the source PDF "
                f"({', '.join(f'{k} -> {v}' for k, v in (repaired_aliases or {}).items())}) "
                f"and reconstructed valid invoice '{inv_no}'."
            )
            recommended_action = (
                "Click 'Apply AI Auto-Fix & Re-Validate' to populate the missing field automatically, "
                "or auto-synthesize the supplier adapter."
            )
            vendor_message = (
                f"Hello {supplier}, we processed invoice {inv_no} totaling INR {total}. "
                "Please include canonical field headers on future PDFs for zero-touch settlement."
            )
        elif any("number" in i.lower() for i in issues):
            suggested_adapter = {"bill no": "number"}
            diagnosis = (
                "Invoice identifier is missing due to an unmapped supplier label "
                f"(issues: {', '.join(issues)})."
            )
            recommended_action = (
                "Inspect page 1 in Source document, enter the invoice number via 'Review fields', "
                "and stage a supplier adapter ('bill no' -> 'number') so future bills auto-extract."
            )
            vendor_message = (
                f"Hello {supplier}, we received your invoice totaling INR {total}. "
                "Please confirm the canonical Tax Invoice Number and include 'number:' on future PDFs for instant automated settlement."
            )
        elif stage_name == "executive":
            diagnosis = (
                f"Invoice {inv_no} (INR {total}) passed 3-way match against PO & GRN, "
                f"and triggered Stage 3 Hardcoded Enterprise Rule Cap (> INR {CAP:,.2f})."
            )
            recommended_action = (
                "Sign in as an Executive approver (saffron-executive) to review matched receipts "
                "and authorize the payment queue entry."
            )
            vendor_message = (
                f"Executive Authorization Request: Invoice {inv_no} from {supplier} for INR {total} "
                "passed automated 3-way PO/GRN & GST validation and awaits executive sign-off."
            )
        elif issues:
            diagnosis = f"Policy & 3-way match flagged: {'; '.join(issues)}."
            recommended_action = (
                "Verify extracted quantities, GST rates, and PO/GRN allocations against the source PDF, "
                "then submit a cited correction or dismiss duplicate copies."
            )
            vendor_message = (
                f"Hello {supplier}, regarding invoice {inv_no} (INR {total}): our automated 3-way match "
                f"flagged ({'; '.join(issues)}). Please share an updated tax invoice or GRN reference."
            )
        else:
            diagnosis = f"Workflow {inv_no} is clean in stage '{stage_name}' with {len(row['matches'])} matched receipt allocation(s)."
            recommended_action = (
                "Proceed with submission or finance authorization in the workspace."
            )
            vendor_message = f"Update for {supplier}: Invoice {inv_no} (INR {total}) passed automated 3-way matching."
        result = AssistResponse(
            diagnosis=diagnosis,
            recommended_action=recommended_action,
            suggested_adapter=suggested_adapter,
            suggested_fields=repaired_fields,
            suggested_page=1 if repaired_fields else None,
            suggested_reason=(
                "AI Copilot auto-mapped supplier label from source page 1"
                if repaired_fields
                else None
            ),
            vendor_message=vendor_message,
        )
    return {
        "workflow_id": wid,
        "stage": stage_name,
        "mode": mode,
        **result.model_dump(),
    }


class Member(Version):
    id: UUID


class BatchInput(Strict):
    items: list[Member] = Field(min_length=2, max_length=50)


@app.post("/api/batches", tags=["Approvals & Batches"])
def batch_submit(body: BatchInput, actor: User):
    return batches.submit_batch(actor, body.items)


@app.post("/api/batches/{bid}/approve", tags=["Approvals & Batches"])
def batch_approve(bid: UUID, actor: User):
    return batches.approve_batch(actor, bid)


@app.get("/api/queue", tags=["Approvals & Batches"])
def queue(actor: User):
    with transaction(actor) as db:
        return db.execute(
            "SELECT workflow_id,version,business_key,amount,amount::text AS amount_exact,approver,role,created FROM queue ORDER BY created DESC"
        ).fetchall()


@app.get("/api/context", tags=["AI Agents & Copilot"])
def context(actor: User, q: str = Query(min_length=1, max_length=200)):
    with transaction(actor) as db:
        return db.execute(
            """SELECT id,summary,stage,fields->>'number' AS number,fields->>'supplier' AS supplier,
                      fields->>'total' AS amount FROM workflow WHERE embedding IS NOT NULL
                      ORDER BY embedding <=> %s::vector LIMIT 8""",
            (context_vector(q),),
        ).fetchall()


class ViewChoice(Strict):
    component: Literal[
        "queue", "operations", "invoices", "security", "agents", "context"
    ]
    filter: Literal["all", "approvals", "review"] = "all"


def _view_choice_for_query(q: str) -> dict[str, Any]:
    words = q.lower().split()
    if any(
        w in words
        for w in ("security", "guardrail", "ast", "sandbox", "firewall", "interceptor")
    ):
        return {"component": "security"}
    if any(
        w in words
        for w in (
            "agent",
            "agents",
            "orchestrate",
            "orchestrator",
            "swarm",
            "api",
            "telemetrist",
        )
    ):
        return {"component": "agents"}
    if any(w in words for w in ("queue", "payments", "queued", "paid")):
        return {"component": "queue"}
    if any(
        w in words for w in ("metrics", "telemetry", "health", "ops", "performance")
    ):
        return {"component": "operations"}
    if any(
        w in words for w in ("exceptions", "disputed", "review", "rejected", "flags")
    ):
        return {"component": "invoices", "filter": "review"}
    if any(w in words for w in ("approvals", "pending", "awaiting")):
        return {"component": "invoices", "filter": "approvals"}
    return {"component": "context", "query": q}


@app.get("/api/view", tags=["AI Agents & Copilot"])
def view(actor: User, q: str = Query(max_length=200)):
    if documents.resolve_model_config():
        try:
            spec = ViewChoice.model_validate(
                documents.model_json(
                    [
                        {
                            "role": "system",
                            "content": "Choose a workspace view. Return only JSON matching "
                            + str(ViewChoice.model_json_schema()),
                        },
                        {"role": "user", "content": q},
                    ]
                )
            )
            return {**spec.model_dump(), "query": q}
        except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError) as exc:
            logging.getLogger(__name__).info(
                "View inference unavailable (%s)", type(exc).__name__
            )
    return _view_choice_for_query(q)


def _deterministic_orchestration(
    intent: str, context_data: dict[str, Any], actor: Actor
) -> ExecutionGraph:
    text = intent.lower()
    wf_id = f"WF-{uuid.uuid4().hex[:8].upper()}"
    if any(k in text for k in ("adapter", "parser", "synthesize", "format", "mapping")):
        pods = [
            ("API_Synthesis_Pod", "SYNTHESIZE_ADAPTER", {"intent": intent}),
            (
                "Guardrail_Verification_System",
                "AUDIT_AST_AND_SANDBOX",
                {"stage_gate": "3-stage-interceptor"},
            ),
        ]
    elif any(
        k in text for k in ("telemetry", "recover", "heal", "maintenance", "stalled")
    ):
        pods = [
            ("API_Synthesis_Pod", "ANALYZE_CORRECTION_PATTERNS", {"intent": intent}),
            ("Database_Pod", "RECOVER_STALLED_WORKFLOWS", {"tenant": actor.tenant}),
            (
                "Guardrail_Verification_System",
                "VERIFY_TENANT_ISOLATION",
                {"rls_enforced": True},
            ),
        ]
    else:
        pods = [
            (
                "Ingestion_Pod",
                "EXTRACT_MULTIMODAL_INVOICE",
                {"context_keys": list(context_data.keys())},
            ),
            (
                "Validation_Pod",
                "EXECUTE_3WAY_MATCH_AND_GST",
                {"policy": POLICY, "cap_inr": str(CAP)},
            ),
            (
                "Database_Pod",
                "COMMIT_VECTOR_RELATIONAL_STATE",
                {"tenant": actor.tenant},
            ),
            (
                "Guardrail_Verification_System",
                "ENFORCE_AUTHORITY_AND_RLS_CAPS",
                {"executive_cap_inr": str(CAP)},
            ),
        ]
    steps = [
        OrchestratorStep(
            step_sequence=i,
            target_pod=pod,
            action=action,
            payload=payload,
        )
        for i, (pod, action, payload) in enumerate(pods, 1)
    ]
    return ExecutionGraph(workflow_id=wf_id, steps=steps)


@app.post("/api/orchestrate", tags=["AI Agents & Copilot"])
def orchestrate(body: OrchestrateInput, actor: User):
    """Prompt A: Hierarchical Orchestrator / Dispatcher Agent."""
    mode = "deterministic"
    graph = None
    if documents.resolve_model_config():
        try:
            prompt = (
                "SYSTEM INSTRUCTION: Orchestrator / Dispatcher Agent.\n"
                "Decompose the business intent into atomic steps assigned strictly to valid Worker Pods: "
                "[Ingestion_Pod, Validation_Pod, Database_Pod, API_Synthesis_Pod, Guardrail_Verification_System]. "
                "Never assign a multi-step task to a single worker. If the intent implies financial movement, approval, "
                "or tax configuration, the final step MUST target Guardrail_Verification_System.\n"
                f"Tenant metadata: {json.dumps({'tenant_id': actor.tenant, 'user_role': actor.role})}\n"
                f"User intent: {body.user_intent}\n"
                f"Context data: {json.dumps(body.context_data)}\n"
                "Return ONLY JSON matching: "
                + json.dumps(ExecutionGraph.model_json_schema())
            )
            raw = documents.model_json([{"role": "user", "content": prompt}])
            graph = ExecutionGraph.model_validate(raw)
            financial = any(
                k in body.user_intent.lower()
                for k in (
                    "invoice",
                    "pay",
                    "payment",
                    "approve",
                    "tax",
                    "gst",
                    "batch",
                    "po",
                    "grn",
                )
            )
            if (
                financial
                and graph.steps[-1].target_pod != "Guardrail_Verification_System"
            ):
                graph.steps.append(
                    OrchestratorStep(
                        step_sequence=len(graph.steps) + 1,
                        target_pod="Guardrail_Verification_System",
                        action="ENFORCE_FINANCIAL_AND_TAX_GUARDRAILS",
                        payload={"executive_cap_inr": str(CAP)},
                    )
                )
            mode = "llm"
        except (
            httpx.HTTPError,
            ValidationError,
            ValueError,
            KeyError,
            IndexError,
            TypeError,
        ) as exc:
            logging.getLogger(__name__).info(
                "LLM orchestrator unavailable, falling back (%s)", type(exc).__name__
            )
    if graph is None:
        graph = _deterministic_orchestration(body.user_intent, body.context_data, actor)
    return {
        **graph.model_dump(),
        "mode": mode,
        "tenant_metadata": {"tenant_id": actor.tenant, "user_role": actor.role},
        "suggested_view": _view_choice_for_query(body.user_intent),
    }


@app.post("/api/maintenance/run", tags=["AI Agents & Copilot"])
def run_maintenance(actor: User):
    """Trigger a single Telemetrist & Workflow Recovery cycle for the active tenant."""
    actor.require("clerk", "qa")
    return {
        "tenant": actor.tenant,
        "recovery": maintenance.recover(actor.tenant),
        "optimization": maintenance.optimize(actor.tenant),
    }


@app.get("/api/sample-invoice", tags=["Workflows & Ingestion"])
def sample_invoice(actor: User):
    """Return a synthetic sample tax invoice PDF for live evaluation."""
    buf = io.BytesIO()
    sample.write_sample(buf, sample.fields(f"DEMO-{uuid.uuid4().hex[:4].upper()}"))
    return Response(
        buf.getvalue(),
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="supplier-invoice.pdf"'},
    )


@app.get("/api/security/specs", tags=["Security Interceptor & Adapters"])
def security_specs(actor: User):
    return {
        "policy_version": POLICY,
        "executive_above_inr": str(CAP),
        "sandbox_seconds": RULES["sandbox_wall_seconds"],
        "sandbox_memory_mib": RULES["sandbox_memory_mib"],
        "rules": RULES,
        "stages": [
            {
                "stage": 1,
                "name": "Static AST & SQL Parsing",
                "status": "enforced",
                "rules": [
                    "Pure dictionary projection AST allowlist",
                    "Keyword blacklist: blocks os.system, subprocess, sys.modules, eval, socket",
                    "SQL struct checking: restricts queries strictly to single tenant-scoped vendor lookup",
                ],
            },
            {
                "stage": 2,
                "name": "Virtual Container Sandbox",
                "status": "configured",
                "rules": [
                    "Ephemeral micro-VM isolation via runsc (gVisor)",
                    f"3-second execution budget ({RULES['sandbox_wall_seconds']}s ceiling)",
                    f"128 MB RAM ceiling ({RULES['sandbox_memory_mib']}m)",
                    "Network isolation: --network=none",
                    "Read-only root filesystem with dropped privileges",
                ],
            },
            {
                "stage": 3,
                "name": "Deterministic Enterprise Rules",
                "status": "enforced",
                "rules": [
                    f"Financial movements > ₹{CAP:,.2f} freeze autonomy for Executive approval",
                    "Driver-level tenant and role injection via set_config",
                    "PostgreSQL FORCE ROW LEVEL SECURITY (RLS) on all domain tables",
                    "Paise-exact arithmetic using Decimal with ROUND_HALF_UP",
                ],
            },
        ],
    }


@app.post("/api/security/audit", tags=["Security Interceptor & Adapters"])
def security_audit(body: SecurityAuditInput, actor: User):
    ast_result = adapters.audit(body.code, body.aliases)
    sql_result = adapters.inspect_sql(body.sql) if body.sql else True
    return {
        "status": "APPROVED"
        if (ast_result["status"] == "APPROVED" and sql_result)
        else "REJECTED",
        "ast_audit": ast_result,
        "sql_check": {
            "supplied": body.sql,
            "approved": sql_result,
            "anomaly": None
            if sql_result
            else "SQL statement violates tenant-scoped read shape",
        },
    }


@app.get("/api/operations", tags=["Operations & Audit"])
def operations(actor: User):
    with transaction(actor) as db:
        stages = db.execute(
            "SELECT stage,count(*) count FROM workflow GROUP BY stage ORDER BY stage"
        ).fetchall()
        backlog = db.execute(
            "SELECT count(*) pending,coalesce(sum(attempts),0) failures FROM outbox WHERE delivered IS NULL"
        ).fetchone()
        metrics = db.execute("""SELECT count(*) invoices,coalesce(max(extract(epoch FROM now()-created)) FILTER
          (WHERE stage NOT IN ('queued','dismissed')),0) oldest_open_seconds FROM workflow""").fetchone()
        timings = db.execute("""SELECT pod,count(*) runs,round(percentile_cont(0.95) WITHIN GROUP (ORDER BY elapsed_ms)) p95_ms
                             FROM timing GROUP BY pod ORDER BY pod""").fetchall()
        return {
            "timings": timings,
            "stages": stages,
            "notifications": backlog,
            **metrics,
        }


class AdapterPreviewInput(Strict):
    sample_row: dict[str, str] | None = None


@app.post("/api/adapters", tags=["Security Interceptor & Adapters"])
def stage(body: AdapterInput, actor: User):
    return adapters.stage(actor, body.aliases)


@app.get("/api/adapters", tags=["Security Interceptor & Adapters"])
def adapters_list(actor: User):
    with transaction(actor) as db:
        return db.execute(
            "SELECT id,aliases,code,status,created_by,released_by,report FROM adapter ORDER BY created DESC"
        ).fetchall()


@app.post("/api/adapters/{aid}/preview", tags=["Security Interceptor & Adapters"])
def preview_adapter(aid: UUID, body: AdapterPreviewInput, actor: User):
    """Execute an AST-verified synthetic dry-run of a staged adapter without bypassing gVisor release."""
    with transaction(actor) as db:
        row = db.execute(
            "SELECT id,aliases,code,status FROM adapter WHERE id=%s", (aid,)
        ).fetchone()
        if not row:
            raise HTTPException(404, "Adapter unavailable.")
    audit_report = adapters.audit(row["code"], row["aliases"])
    if audit_report["status"] != "APPROVED":
        raise HTTPException(400, "Adapter failed Stage 1 AST audit.")
    sample_input = body.sample_row or {
        label: f"SYNTH-{i}" for i, label in enumerate(row["aliases"], 1)
    }
    projected = {
        canonical_key: sample_input[label]
        for label, canonical_key in row["aliases"].items()
        if label in sample_input
    }
    return {
        "adapter_id": row["id"],
        "release_status": row["status"],
        "ast_status": audit_report["status"],
        "execution_mode": "synthetic-ast-preview",
        "sample_input": sample_input,
        "projected_output": projected,
    }


@app.post("/api/adapters/{aid}/release", tags=["Security Interceptor & Adapters"])
def release(aid: UUID, actor: User):
    return adapters.release(actor, aid)


if (ROOT / "web/dist").is_dir():
    app.mount("/", StaticFiles(directory=ROOT / "web/dist", html=True), name="frontend")
