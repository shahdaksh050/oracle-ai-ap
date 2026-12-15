# Enterprise Oracle · AI-Native Accounts Payable (AP)

> **Blueprint Reference:** Faithfully aligned with [ai_native_oracle_blueprint.pdf](ai_native_oracle_blueprint.pdf)  
> **Domain:** Indian Enterprise Accounts Payable (AP), 3-Way Matching, GST Compliance & Zero-Trust Guardrails.

---

## Project Contributors & Submission Info

- **Builder:** Daksh (Solo Candidate / Applicant)
- **GitHub Repository:** `shahdaksh050/oracle-ai-ap`
- **Evaluation Deployment:** [Live Demo on Render](https://oracle-ai-ap-platform.onrender.com/) · [API Docs](https://oracle-ai-ap-platform.onrender.com/docs) · Docker Compose · Desktop App & PWA

---

## 1. Executive Summary

This platform implements an **AI-Native Accounts Payable (AP) Automation Platform** specifically tailored for Indian enterprises handling domestic INR purchases, PO matching, and strict statutory GST policies. 

Instead of legacy static ERP menus, the suite operates as an **agentic workspace** governed by:
1. **Hierarchical Swarm (LangGraph):** Sequential pods (`Ingestion_Pod` → `Validation_Pod` → `Database_Pod` → `API_Synthesis_Pod`) with durable PostgreSQL checkpoints.
2. **Three-Stage Security Interceptor:** Zero-trust code and transaction validation (AST parser → gVisor container sandbox contract → hardcoded rule matrix).
3. **Strict Financial Precision:** 3-way matching across Invoices, Purchase Orders (PO), and Goods Receipts (GRN) calculated using Python's `Decimal` with paise rounding (`ROUND_HALF_UP`) and PostgreSQL Row-Level Security (RLS).
4. **Dual Modality (Desktop + Web):** Functions natively both as a **standalone desktop application** (dedicated OS window / PWA) and a **cloud-ready web application** with live deployment on Render.
5. **Open Extensible APIs:** Full OpenAPI 3.1 REST API specification enabling external autonomous agents, ERPs, and third-party developers to build over this platform.

---

## 2. Architecture & Blueprint Mapping

```mermaid
flowchart TD
    subgraph client ["Client Layer"]
        A["Enterprise User / Evaluator"] --> B["Natural Language Search (JIT UI)"]
        A --> C["React / Tailwind Dashboard"]
        A --> D["Native Desktop App (Edge/Chrome App Mode)"]
    end

    subgraph bus ["Layer 2: Hierarchical Multi-Agent Bus (LangGraph)"]
        B --> E["Prompt A: Orchestrator / Dispatcher"]
        E --> F["Ingestion_Pod<br/>(Gemini/OpenAI Vision + RapidOCR)"]
        F --> G["Validation_Pod<br/>(3-Way Match & Paise Math)"]
        G --> H["Database_Pod<br/>(PostgreSQL 16 + pgvector)"]
        E --> I["API_Synthesis_Pod<br/>(Supplier Adapters)"]
        E --> J["Telemetrist / Self-Healing Agent<br/>(Anomaly Detection & Maintenance)"]
    end

    subgraph guard ["Layer 3: The Oracle Security Interceptor"]
        I --> K["Stage 1: Static AST Firewall<br/>(Allowlist & SELECT-only SQL)"]
        K --> L["Stage 2: Virtual Sandbox<br/>(runsc / gVisor: 3s, 128MB, No Net)"]
        L --> M["Stage 3: Deterministic Rule Matrix<br/>(₹5,00,000 Cap, Forced RLS)"]
    end

    subgraph store ["Layer 1: Relational & Vector Storage"]
        H --> N[("PostgreSQL + pgvector<br/>Tenant RLS Isolation")]
        M --> O[("Authorized Internal<br/>Payment Queue")]
    end
```

### Direct Alignment with `ai_native_oracle_blueprint.pdf`

| Blueprint Component | Specification | Code Implementation | Status |
| :--- | :--- | :--- | :---: |
| **Layer 1: AI-ETL & Hybrid Graph** | pgvector dynamic storage & context RAG | `ap/documents.py`, `migrations/001_pilot.sql` | **Active** |
| **Layer 2: Agent Swarm** | LangGraph bounded execution bus | `ap/workflows.py` (`StateGraph`, checkpoints) | **Active** |
| **Stage 1 AST Firewall** | Block system calls (`os.system`, `subprocess`) & check SQL | `ap/adapters.py` (`audit()`, `inspect_sql()`) | **Active** |
| **Stage 2 Virtual Sandbox** | gVisor micro-VM (3s ceiling, 128 MB RAM, `--network=none`) | `ap/adapters.py` (`sandbox()`, `rules.json`) | **Active** |
| **Stage 3 Hardcoded Matrix** | Movements > ₹5,00,000 freeze state for Executive approval | `ap/policy.py`, `migrations/001_pilot.sql` | **Active** |
| **Driver-Level Partitioning** | Force `tenant_id` & `user_role` injection via session | `ap/db.py` (`set_config`), Postgres `FORCE RLS` | **Active** |
| **Just-In-Time UI** | Dynamic React/Tailwind frontend | `web/src/main.jsx` (JIT cards & query engine) | **Active** |
| **Desktop Application** | Native desktop OS window / PWA manifest | `desktop.py`, `run.ps1 -Desktop`, `manifest.json` | **Active** |
| **External APIs** | REST endpoints with interactive Swagger docs | `ap/api.py` (`/docs`, `/openapi.json`) | **Active** |

---

## 3. How Autonomous AI Agents Eliminate Manual AP Work

This solution is **100% AI-native**, orchestrated through LangGraph state machines and autonomous background workers to systematically eliminate manual, physical, and error-prone Accounts Payable labor:

| Manual Accounts Payable Step | Autonomous AI Agent Replacing It | Mechanism in Code |
| :--- | :--- | :--- |
| **Manual Data Entry & Keying** | **Ingestion Pod (Vision AI + OCR)** | `ap/documents.py`: Employs Gemini 2.5 Flash / OpenAI Vision and RapidOCR to transcribe PDFs/images into validated `Invoice` Pydantic models with page-level bounding boxes. Zero re-typing. |
| **Manual 3-Way Matching** | **Validation Pod (Rule Engine)** | `ap/workflows.py`: Automatically correlates line items against seeded Purchase Orders (`PO-410`) and Goods Receipts (`GR-230`), calculating exact price discrepancies and unbilled quantities. |
| **Tax & GST Calculation** | **Statutory Tax Compliance Agent** | `ap/policy.py`: Enforces domestic Indian GST rates (CGST + SGST or IGST) with strict paise rounding (`ROUND_HALF_UP`) using Python `Decimal`. |
| **Writing Vendor Parsers** | **API Synthesis Pod (Auto-Coding)** | `ap/adapters.py`: Automatically generates and synthesizes declarative Python projection code when a new supplier format is encountered. |
| **Runtime Error Diagnostics** | **Telemetrist & Self-Healing Agent** | `ap/worker.py`: Runs every 5 minutes; detects repeated clerk corrections for unfamiliar labels, automatically stages adapter corrections, and resumes stalled jobs. |
| **Code & SQL Security Auditing** | **Security Interceptor Agent** | `ap/adapters.py`: Validates all proposed adapter scripts against a static AST whitelist and SQL abstract syntax tree before execution. |
| **Manual Menu Traversal** | **JIT NLP Orchestrator (Prompt A)** | `ap/api.py` (`/api/view`): Evaluates natural language queries (e.g., *"show pending approvals"*, *"show telemetry"*) and synthesizes tailored UI views on-the-fly. |

---

## 4. Quickstart Guide (Desktop & Web)

### Option A: Desktop Application Mode (Windows)
Run the desktop launcher to open the application in a standalone OS window (without browser navigation bars or tabs):
```powershell
.\run.ps1 -Desktop
# or
python desktop.py
```
*Also supports Progressive Web App (PWA) installation directly from Chrome/Edge via the `Install App` address bar icon.*

### Option B: Web Application Mode (Local Browser)
```powershell
.\run.ps1
```
*Starts PostgreSQL with pgvector, compiles the frontend bundle, and hosts the workspace at `http://127.0.0.1:8765`.*

### Option C: Docker Compose (Cross-Platform / Linux / macOS)
```bash
docker compose up --build
```
*Runs an isolated `pgvector/pgvector:pg16` cluster alongside the application container on port `8765`.*

### Option D: Linux / macOS (Native Shell)
```bash
chmod +x run.sh
./run.sh
```

### Option E: 1-Click Live Cloud Demo on Render
The repository includes a self-bootstrapping [render.yaml](render.yaml) blueprint and [Dockerfile](Dockerfile) (`ap.bootstrap`):
1. Push this repository to GitHub (or WildCatter's GitHub).
2. Sign in to **[Render.com](https://render.com)**.
3. Click **New +** → **Blueprint** → Select your GitHub repository.
4. On container boot, `python -m ap.bootstrap` automatically runs all 6 SQL migrations, seeds the synthetic `saffron` & `indigo` pilot tenants, generates demo credentials, and exposes the live workspace & Swagger APIs (e.g., `https://oracle-ai-ap-platform.onrender.com`).
   *Note: Works standalone with embedded PostgreSQL + `pgvector`, or attach an external Postgres via `DATABASE_URL` / `AP_ADMIN_DSN`.*

### Option F: Google Play Store Testing (PWA + Trusted Web Activity)
The frontend ships a valid Web App Manifest ([manifest.json](web/public/manifest.json)), PNG launcher icons (`192x192`, `512x512`), offline shell Service Worker ([sw.js](web/public/sw.js)), `/.well-known/assetlinks.json`, a preconfigured [twa-manifest.json](twa-manifest.json), and an automated GitHub Actions builder ([android-twa.yml](.github/workflows/android-twa.yml)):
1. Deploy your Render service to obtain your HTTPS URL (e.g., `https://oracle-ai-ap-platform.onrender.com`).
2. Run the **"Build Android TWA Bundle"** workflow in GitHub Actions (passing your live Render URL) to download `app-release-bundle.aab`, `app-release-signed.apk`, and `sha256-fingerprint.txt`—or run `bubblewrap update && bubblewrap build` locally with JDK 17 + Android SDK.
3. Upload `app-release-bundle.aab` to **Google Play Console → Internal Testing**, and set `ANDROID_PACKAGE_NAME` (`com.oracleai.apworkspace`) and `ANDROID_SHA256_FINGERPRINT` in Render environment variables so `/.well-known/assetlinks.json` verifies Digital Asset Links automatically.

---

## 5. Developer & Agent API (Build Over This Platform)

The platform is designed API-first. Any external autonomous agent, ERP system, or third-party service can build on top of our endpoints:

- **Interactive Swagger Documentation:** [http://127.0.0.1:8765/docs](http://127.0.0.1:8765/docs)
- **Raw OpenAPI 3.1 JSON Schema:** [http://127.0.0.1:8765/openapi.json](http://127.0.0.1:8765/openapi.json)

### Core Integration Endpoints

| Endpoint | Method | Description |
| :--- | :---: | :--- |
| `/api/workflows` | `POST` | Ingest and process an invoice document (PDF / image) |
| `/api/workflows` | `GET` | List active workflows, extraction states, and 3-way match statuses |
| `/api/workflows/{id}/submit` | `POST` | Programmatically transition an invoice to pending approval |
| `/api/workflows/{id}/approve` | `POST` | Authorize and commit an invoice to the internal payment queue |
| `/api/queue` | `GET` | Fetch authorized payment queue ledger |
| `/api/view?q={query}` | `GET` | Natural Language dynamic JIT view routing for external chatbots |
| `/api/orchestrate` | `POST` | Prompt A Orchestrator: decompose business intent into atomic Worker Pod steps |
| `/api/security/specs` | `GET` | Fetch 3-Stage Zero-Trust Guardrail architecture & thresholds |
| `/api/security/audit` | `POST` | Programmatically audit arbitrary Python / SQL against the 3-Stage AST Firewall |
| `/api/maintenance/run` | `POST` | Trigger Telemetrist anomaly scan & stalled workflow checkpoint recovery |
| `/health` | `GET` | Unauthenticated readiness probe verifying database connectivity |

### Integration Code Snippet (Python Example)

```python
import httpx

API_BASE = "https://oracle-ai-ap-platform.onrender.com/api"
# Fetch a synthetic demo token (or use your workspace key from .runtime/demo-keys.json)
accts = httpx.get(f"{API_BASE}/demo-accounts").json()["accounts"]
CLERK_KEY = next(a["token"] for a in accts if a["user"] == "saffron-clerk")
headers = {"Authorization": f"Bearer {CLERK_KEY}"}

# 1. Ingest an invoice programmatically
with open("invoice.pdf", "rb") as f:
    res = httpx.post(f"{API_BASE}/workflows", headers=headers, files={"file": f})
workflow_id = res.json()["id"]

# 2. Query extraction and 3-way match status
status = httpx.get(f"{API_BASE}/workflows/{workflow_id}", headers=headers).json()
print("Workflow Stage:", status["stage"])

# 3. Query via Natural Language JIT engine
view = httpx.get(
    f"{API_BASE}/view",
    headers=headers,
    params={"q": "show pending approvals"},
).json()
print("Target Component:", view["component"])
```

---

## 6. Evaluator Test Drive (5-Minute Tour)

Open **[http://127.0.0.1:8765](http://127.0.0.1:8765)** in your browser or desktop app window.

### Pre-Configured Demo Accounts (`.runtime/demo-keys.json`)

In `synthetic` demo mode (local or Render live demo), the sign-in screen automatically provides **1-Click Synthetic Pilot Quick Sign-In** buttons for all Saffron roles, or you can paste keys from `.runtime/demo-keys.json`:

| Role | Username | Access Key | Permissions |
| :--- | :--- | :--- | :--- |
| **AP Clerk** | `saffron-clerk` | `Mx_-YEv-3sSdg9bGM1ej-6jiBVAuTFQJmCYjSS-gA2M` | Ingest invoices, edit corrections, submit proposals |
| **Finance Approver** | `saffron-finance` | `C8vu2IYed5X7uw9V24oTkzLnGpFsm4g6SzVKsKC-5rs` | Authorize proposals up to ₹5,00,000.00 |
| **Executive** | `saffron-executive` | `nKgDGoY1U_6Ak9LrOJKCEpd5dmXekUp-hl9CsB3CmzY` | Authorize high-value proposals > ₹5,00,000.00 |
| **QA Engineer** | `saffron-qa` | `yM5paJ7ZX0IZhZNljbK1U50hFsp3bsdykDeiZmOB4_o` | Release staged supplier adapters after sandboxing |

---

### Step-by-Step Test Scenarios

#### Scenario 1: Invoice Ingestion & 3-Way Matching
1. Sign in as **`saffron-clerk`** (via Quick Sign-In or `.runtime/demo-keys.json`).
2. Click **"Run sample invoice"** (or upload `.runtime/supplier-invoice.pdf` / any PNG/JPEG scan).
3. Line items are automatically matched against **PO-410** and warehouse receipt **GR-230**.
4. Click any extracted field link (e.g., `p.1`) to inspect source document coordinates.
5. Click **"Submit for approval"** (transitions state from `ready` → `pending`).

#### Scenario 2: Separation of Duties & Financial Caps
1. Sign out and sign in as **`saffron-finance`**.
2. Open the submitted invoice from the inbox.
3. Click **"Approve and queue"**. Receipt units are allocated under transactional database lock and committed to the **Payment Queue**.
4. Check the **"Payment queue"** tab to view the ledger.
5. *Executive Escalation Test:* Any batch or invoice exceeding ₹5,00,000 automatically freezes finance autonomy and requires **`saffron-executive`** credentials to approve.

#### Scenario 3: The 3-Stage Security Interceptor & AST Firewall
Test directly in the **"Security interceptor"** tab (or via Swagger UI at **`/docs`** / automated tests in `tests/test_sandbox.py` & `tests/test_api_agents.py`):
1. **Malicious OS Call Audit:** Send `POST /api/security/audit` with payload `{"code": "def adapt(row):\n    import os\n    os.system('cat /etc/passwd')\n    return {'number': row['bill_no']}"}`
   * *Result:* **Stage 1 AST Firewall rejects it immediately** with `Risk Score: 1.0` and flags `Adapter exceeds the approved projection grammar`.
2. **Unauthorized SQL Modification Audit:** Send `POST /api/security/audit` with payload `{"sql": "DELETE FROM vendor WHERE 1=1"}`
   * *Result:* **SQL Struct Checker terminates the transaction**, rejecting write statements and permitting only read queries.
3. **Approved Clean Projection Audit:** Send clean Python adapter projection with valid `aliases`.
   * *Result:* **Approved** with `Risk Score: 0.0`.

#### Scenario 4: Natural Language Workspace Querying (JIT UI) & Prompt A Orchestrator
1. In the top search bar, type plain English queries:
   * `"show pending approvals"` → automatically navigates and filters the inbox to awaiting approvals.
   * `"show security"` → opens the 3-Stage Security Interceptor & AST Firewall Playground.
   * `"show agents"` → opens the Prompt A Orchestrator, Telemetrist trigger, and External Builder API Hub.
   * `"show telemetry"` → routes to the Operations p95 latency monitor.
2. Or visit the **"AI Agents & API"** tab to dispatch raw business intents via `POST /api/orchestrate` and inspect the atomic LangGraph Worker Pod execution plan.

#### Scenario 5 (Optional): Live Vision AI with Gemini / OpenAI
* Set your API key in your environment before starting:
  ```bash
  export GEMINI_API_KEY="your-google-ai-studio-key"
  # or
  export OPENAI_API_KEY="your-openai-key"
  ```
* Upload any random, unstructured invoice document. The system will automatically use multi-modal vision to transcribe fields and map source evidence in real time.

---

## 7. Operator Workflow

- **Intake and evidence.** Upload a PDF of up to 12 pages, or a PNG/JPEG, up to 8 MiB. The local parser handles labelled invoice fields. The bundled OCR reads scanned documents and records page coordinates. A configured private vision model can read unfamiliar layouts. Uncertain results go to the clerk with the original. Review fields and record an evidence page and reason, or dismiss a duplicate. The audit history retains previous values.
- **Matching.** The policy covers domestic INR purchases of goods with matched vendor, buyer, order terms, HSN, GST components, quantities and receipts. Monetary computations use decimals and paise rounding. Unsupported cases remain in review. The seeded order is PO-410 for BR-20, with receipt GR-230.
- **Approval.** Submit a ready invoice, or select two or more ready rows to form a batch. Above ₹5,00,000, use the executive account. Inspect batch members and their total before approving. Edits invalidate the pending authorization. The write rechecks quantities, reserves receipts and commits approval, queue, audit and outbox together. Replayed approvals are idempotent.
- **Shadow and rollback.** Run `uv run python -m ap.admin shadow --tenant saffron`. Intake and review continue. Toggling queue mode advances the authority version. Previously pending proposals require fresh review and submission. Use `enable` to reopen the synthetic queue after rehearsal. Inspect the internal count and amount with `reconcile`. Pass an independent cumulative finance ledger with columns `business_key,amount` using `reconcile --tenant saffron --file ledger.csv`. Any difference returns a failing exit code and switches that tenant to shadow mode.
- **History and operations.** Workspace search can select the queue, approval inbox, exception list, telemetry, or tenant-scoped vector history. The synthetic embedding is a 128-dimensional lexical hash. Operations reports worker p95 latency, queue age, workflow counts, and notification delivery failures. Start `python -m ap.worker --tenant TENANT` under the approved process supervisor. It delivers notifications every 15 seconds and runs maintenance every five minutes. Use `--once` for a single cycle. Each run resumes at most one stalled workflow and sends persistent failures to review. The telemetrist detects repeated, finance-approved corrections for an unfamiliar PDF label and stages a supplier adapter through the same sandbox and independent QA release path.
- **Supplier adapters.** A clerk can stage a supplier label mapping. The Python AST auditor accepts only the declared projection. Generated SQL is limited to the tenant-bound vendor read shape. A separate QA user can release a mapping after its synthetic fixture passes the gVisor runtime. The extraction service applies the approved declarative mapping. Set `AP_GVISOR_TEST_IMAGE` to the pinned image digest reference on the dedicated runner to exercise positive execution, timeout and memory enforcement in the test suite. Blocked adapters remain visible for investigation.

---

## 8. Import Master Data

Use `uv run python -m ap.admin import --tenant saffron --file master.csv`. Export Tally or SQL master data to the CSV contract below. Put vendor rows first, then order rows, then receipts. Replaying identical data is idempotent. A conflicting key aborts the transaction for reconciliation.

```csv
kind,gstin,name,po,sku,ordered,price,gst_rate,hsn,grn,qty
vendor,27AAACV1234A1Z2,Deccan Components,,,,,,,,
order,27AAACV1234A1Z2,,PO-410,BR-20,10000,100,18,8482,,
receipt,,,PO-410,BR-20,,,,,GR-230,8000
```

---

## 9. Verification & Evaluation

Run the comprehensive test suite and code quality checks locally:

```powershell
# Run all unit, integration, and security edge tests (34 tests)
uv run python -m pytest -q

# Run strict code quality & formatting checks
uvx ruff check ap tests; uvx ruff format --check ap tests

# Verify React production build
npm.cmd run build --prefix web

# Verify database ledger reconciliation
uv run python -m ap.admin reconcile
```

- **Pytest Suite:** 33 passed, 1 skipped *(conditional Linux gVisor runner)* in ~63s.
- **Ruff Linter & Formatter:** 0 errors across 24 Python files.
- **Vite Production Build:** 0 warnings, optimized static chunks + PWA assets.
- **Ledger Reconciliation:** Matches cumulative finance ledger (`{"entries": 2, "amount": "2360.00"}`).

---

## 10. Approved Infrastructure Configuration

| Setting or dependency | Behavior |
| --- | --- |
| Database | Provision PostgreSQL with pgvector in the client-approved boundary. Set `AP_ADMIN_DSN` and `AP_RUNTIME_PASSWORD` in the migration process, then run `python -m ap.admin migrate`. Provision one `ap.controls` row per tenant with buyer GSTIN, approved vendor list and queue disabled. The application connects as `ap_runtime`. Admin credentials belong to the operator process. |
| Application secrets | Point `AP_CONFIG` to a protected JSON file provisioned by the enterprise secrets manager. It contains `dsn`, a Fernet `key`, and `accounts` entries with tenant, user, role, and SHA-256 digest of an individually issued high-entropy token. Use `environment: pilot` and HTTPS for secure session cookies. Development initialization provisions synthetic credentials only. |
| Finance policy | Supply `tax_approvals` keyed by tenant, each with `version: domestic-po-v1`, accountable `owner`, and ISO dates `from` and `through`. Finance validates the actual rules against its transactions before recording approval. Cases outside the approved rule period go to review. |
| Document storage | The local repository stores encrypted originals transactionally in PostgreSQL. Configure `bucket` and optionally `s3_endpoint` for enterprise S3-compatible storage with workload identity. Objects are encrypted before upload and addressed by tenant and digest. Include object storage, encryption keys and the actual database in backup/restore drills. |
| Inference | Optional `model` object supplies an approved private chat-completions `url` and `name` supporting image inputs and JSON output. Restrict egress to that service in deployment. The local OCR uses packaged models. Graph execution disables LangSmith tracing. |
| Adapter staging | Supply a dedicated Linux gVisor runner with a Docker CLI/daemon, registered `runsc` runtime, and locally present Python image pinned by `sandbox_image` digest. Start the staging service with access only to its dedicated runner. Containers use a read-only root, no credentials or network, a three-second execution ceiling and a 128 MiB memory ceiling. An unavailable runner blocks promotion. |
| Notifications | Configure tenant-specific approved `slack_webhooks` and HTTPS `public_origin`. The tenant worker drains the outbox. Use `python -m ap.admin notify --tenant TENANT` to process a delivery manually. The delivery command processes one event per invocation and backs off after failure. The message contains a workflow link. Approval takes place in the authenticated application. |
| Rollout | Use a dedicated shadow tenant for replay. After finance and QA sign-off, enable internal writes only for the approved supplier cohort. Preserve the audit trail and reconcile daily for five business days. The service exposes no bank transfer or ERP posting operation. |

