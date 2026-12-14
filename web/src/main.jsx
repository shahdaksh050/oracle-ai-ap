import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./style.css";

const labels = {
  received: "Received",
  extracted: "Extracted",
  validated: "Validated",
  ready: "Ready to submit",
  review: "Needs review",
  batch_finance: "Batch finance approval",
  batch_executive: "Batch executive approval",
  pending: "Finance approval",
  executive: "Executive approval",
  queued: "Queued",
  dismissed: "Dismissed",
};

const sections = {
  invoices: "Invoice inbox",
  queue: "Payment queue",
  operations: "Operations",
  adapters: "Supplier adapters",
  security: "Security interceptor",
  agents: "AI Agents & API",
  context: "JIT Search & Insights",
};

const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" });
const amount = (v) => (v == null ? "—" : inr.format(v));
const stamp = (v) =>
  new Date(v).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  });

const fieldNames = {
  number: "Invoice number",
  date: "Invoice date",
  supplier: "Supplier GSTIN",
  buyer: "Buyer GSTIN",
  place: "Place of supply code",
  currency: "Currency",
  supply: "Supply type",
  reverse_charge: "Reverse charge",
  taxable: "Taxable value",
  cgst: "CGST",
  sgst: "SGST",
  igst: "IGST",
  total: "Invoice total",
};

const lineKeys = ["po", "sku", "hsn", "qty", "unit_price", "gst_rate"];
const lineNames = [
  "Purchase order",
  "Item",
  "HSN",
  "Quantity",
  "Unit price",
  "GST rate (%)",
];
const emptyLine = () => Object.fromEntries(lineKeys.map((k) => [k, ""]));

async function api(path, method = "GET", body) {
  const opt = { method, credentials: "same-origin" };
  if (body instanceof FormData) opt.body = body;
  else if (body) {
    opt.body = JSON.stringify(body);
    opt.headers = { "Content-Type": "application/json" };
  }
  const r = await fetch("/api" + path, opt);
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    const d = e.detail;
    throw Error(
      typeof d === "string"
        ? d
        : Array.isArray(d)
          ? d.map((x) => x.loc.slice(1).join(".") + " " + x.msg).join(" · ")
          : "Request failed (" + r.status + ")",
    );
  }
  return r.json();
}

function Brand() {
  return (
    <div className="brand">
      <span className="mark" aria-hidden="true">
        O
      </span>
      <span>
        Oracle <small>AI SUITE</small>
      </span>
    </div>
  );
}

function Badge({ stage }) {
  return (
    <span className={"badge " + String(stage).toLowerCase()}>
      {labels[stage] || stage}
    </span>
  );
}

function SignIn({ done }) {
  const [token, set] = useState("");
  const [error, fail] = useState("");
  const [demo, setDemo] = useState([]);
  const [tenant, setTenant] = useState("saffron");

  useEffect(() => {
    api("/demo-accounts")
      .then((res) => setDemo(res.accounts || []))
      .catch(() => setDemo([]));
  }, []);

  async function signInWithToken(value) {
    fail("");
    try {
      await api("/session", "POST", { token: value });
      await done();
    } catch (err) {
      fail(err.message);
    }
  }

  return (
    <main className="login">
      <Brand />
      <div className="login-card">
        <p className="kicker">ACCOUNTS PAYABLE</p>
        <h1>Workspace sign-in</h1>
        <p>Enter your assigned access key to open your finance workspace.</p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await signInWithToken(token);
          }}
        >
          <label>
            Access key
            <input
              type="password"
              autoComplete="current-password"
              value={token}
              onChange={(e) => set(e.target.value)}
              required
            />
          </label>
          <button className="primary">Sign in</button>
        </form>
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        {demo.length > 0 && (
          <div className="demo-box">
            <div className="row">
              <p className="kicker" style={{ margin: 0 }}>
                SYNTHETIC PILOT QUICK SIGN-IN
              </p>
              <div className="actions" style={{ margin: 0 }}>
                {["saffron", "indigo"].map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={tenant === t ? "primary" : ""}
                    style={{ padding: "4px 10px", fontSize: "11px" }}
                    onClick={() => setTenant(t)}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
            <div className="demo-grid">
              {demo
                .filter((a) => a.tenant === tenant)
                .map((acc) => (
                  <button
                    key={acc.user}
                    type="button"
                    className="demo-btn"
                    onClick={() => signInWithToken(acc.token)}
                  >
                    <strong>{acc.user}</strong>
                    <span>{acc.role} workspace</span>
                  </button>
                ))}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

function Correction({ doc, onSave, cancel }) {
  const [f, set] = useState(() => ({
    ...Object.fromEntries(Object.keys(fieldNames).map((k) => [k, ""])),
    ...doc.fields,
    lines: doc.fields.lines?.length ? doc.fields.lines : [emptyLine()],
  }));
  const [reason, why] = useState("");
  const [page, at] = useState(1);
  const field = (k, v) => set({ ...f, [k]: v });

  return (
    <form
      className="panel"
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ fields: f, reason, page: Number(page), version: doc.version });
      }}
    >
      <h3>Review source fields</h3>
      <div className="field-grid">
        {Object.entries(fieldNames).map(([k, n]) => (
          <label key={k}>
            {n}
            <input
              value={f[k] ?? ""}
              required
              onChange={(e) => field(k, e.target.value)}
            />
          </label>
        ))}
      </div>
      {f.lines.map((line, i) => (
        <fieldset key={i}>
          <legend>Line {i + 1}</legend>
          <div className="field-grid">
            {lineKeys.map((k, j) => (
              <label key={k}>
                {lineNames[j]}
                <input
                  value={line[k] ?? ""}
                  required
                  onChange={(e) =>
                    field(
                      "lines",
                      f.lines.map((r, n) =>
                        i === n ? { ...r, [k]: e.target.value } : r,
                      ),
                    )
                  }
                />
              </label>
            ))}
          </div>
          {f.lines.length > 1 && (
            <button
              type="button"
              onClick={() =>
                field(
                  "lines",
                  f.lines.filter((_, n) => n !== i),
                )
              }
            >
              Remove line
            </button>
          )}
        </fieldset>
      ))}
      <button
        type="button"
        onClick={() => field("lines", [...f.lines, emptyLine()])}
      >
        Add line
      </button>
      <label>
        Evidence page
        <input
          type="number"
          min="1"
          max="12"
          required
          value={page}
          onChange={(e) => at(e.target.value)}
        />
      </label>
      <label>
        Review reason
        <input
          required
          minLength="3"
          maxLength="500"
          value={reason}
          onChange={(e) => why(e.target.value)}
        />
      </label>
      <div className="actions">
        <button className="primary">Save review</button>
        <button type="button" onClick={cancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function Detail({ doc, me, action, back }) {
  const [edit, setEdit] = useState(false);
  const [why, reason] = useState("");
  const [closing, close] = useState(false);
  const [assist, setAssist] = useState(null);
  const [assistBusy, setAssistBusy] = useState(false);
  const [assistErr, setAssistErr] = useState("");
  const base = "/workflows/" + doc.id;
  const mutate = (suffix, data, method = "POST") =>
    action(() => api(base + suffix, method, data), doc.id);
  const source = "/api" + base + "/source";
  const clerk = me.role === "clerk";
  const open = [
    "ready",
    "review",
    "pending",
    "executive",
    "batch_finance",
    "batch_executive",
  ].includes(doc.stage);

  async function runCopilot() {
    setAssistBusy(true);
    setAssistErr("");
    try {
      setAssist(await api(base + "/assist", "POST", {}));
    } catch (err) {
      setAssistErr(err.message);
    } finally {
      setAssistBusy(false);
    }
  }

  const panels = {
    source: (
      <section className="panel">
        <div className="row">
          <h3>Source document</h3>
          <a href={source} target="_blank" rel="noreferrer">
            Open original ↗
          </a>
        </div>
        <object data={source} className="preview" aria-label="Source document">
          <a href={source}>View the invoice</a>
        </object>
      </section>
    ),
    fields: (
      <section className="panel">
        <h3>Extracted fields</h3>
        <dl>
          {Object.entries(fieldNames).map(([k, n]) => (
            <div key={k}>
              <dt>{n}</dt>
              <dd>
                {doc.fields[k] || "—"}{" "}
                {doc.evidence[k] && (
                  <a
                    title={doc.evidence[k].quote}
                    href={source + "#page=" + doc.evidence[k].page}
                    target="_blank"
                    rel="noreferrer"
                  >
                    p.{doc.evidence[k].page}
                  </a>
                )}
              </dd>
            </div>
          ))}
        </dl>
        <h4>Invoice lines</h4>
        {doc.fields.lines?.map((l, i) => (
          <p key={i}>
            {l.po} · {l.sku} · HSN {l.hsn} · {l.qty} × {amount(l.unit_price)} ·
            GST {l.gst_rate}%{" "}
            {doc.evidence["lines." + i] && (
              <a
                href={source + "#page=" + doc.evidence["lines." + i].page}
                target="_blank"
                rel="noreferrer"
              >
                p.{doc.evidence["lines." + i].page}
              </a>
            )}
          </p>
        ))}
      </section>
    ),
    matches: (
      <section className="panel">
        <h3>Goods receipt matches</h3>
        {doc.matches.length ? (
          doc.matches.map((m, i) => (
            <p key={i}>
              {m.grn} · {m.po} · {m.sku} <b>{m.qty} units</b>
            </p>
          ))
        ) : (
          <p>No matched quantities.</p>
        )}
      </section>
    ),
    history: (
      <section className="panel">
        <h3>Audit history</h3>
        {doc.events.map((ev, i) => (
          <details key={i}>
            <summary>
              {ev.kind} · {ev.actor} · {stamp(ev.created)}
            </summary>
            <pre>{JSON.stringify(ev.details, null, 2)}</pre>
          </details>
        ))}
      </section>
    ),
  };

  return (
    <>
      <button className="back" onClick={back}>
        ← Invoice inbox
      </button>
      <div className="row">
        <div>
          <p className="kicker">INVOICE REVIEW · VERSION {doc.version}</p>
          <h1>{doc.fields.number || "Unidentified invoice"}</h1>
        </div>
        <Badge stage={doc.stage} />
      </div>
      {doc.timings?.length > 0 && (
        <section className="panel">
          <div className="row">
            <strong>LangGraph Multi-Agent Execution Trace</strong>
            <span className="badge enforced">Zero-Trust RLS Active</span>
          </div>
          <div className="pod-strip">
            {doc.timings.map((t, idx) => (
              <span className="pod-chip" key={idx}>
                <strong>{t.pod}</strong> · {t.elapsed_ms} ms
              </span>
            ))}
            <span className="pod-chip">
              <strong>Guardrail_Verification_System</strong> ·{" "}
              {doc.stage === "executive"
                ? "Escalated (> ₹5L)"
                : "Policy Enforced"}
            </span>
          </div>
        </section>
      )}
      {doc.batch && (
        <section className="panel">
          <h3>
            Approval batch · {amount(doc.batch.amount_exact ?? doc.batch.amount)}
          </h3>
          {doc.batch.items.map((member) => (
            <p key={member.id}>
              {member.number} · {member.supplier} · version {member.version} ·{" "}
              {amount(member.total)}
            </p>
          ))}
          {doc.batch.status === "pending" &&
            me.queue_enabled &&
            (me.role === "executive" ||
              (me.role === "finance" && doc.stage === "batch_finance")) && (
              <button
                className="primary"
                onClick={() =>
                  action(
                    () =>
                      api("/batches/" + doc.batch.id + "/approve", "POST", {}),
                    doc.id,
                  )
                }
              >
                Approve entire batch
              </button>
            )}
        </section>
      )}
      {doc.issues.length > 0 && (
        <div className="notice">
          <strong>Review required</strong>
          <ul>
            {doc.issues.map((t, i) => (
              <li key={i}>{t}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="actions">
        <button
          type="button"
          className="secondary-accent"
          disabled={assistBusy}
          onClick={runCopilot}
        >
          {assistBusy ? "Analyzing…" : "AI Copilot: Diagnose & Draft"}
        </button>
        {clerk && open && (
          <button onClick={() => setEdit(!edit)}>Review fields</button>
        )}
        {clerk && doc.stage === "ready" && (
          <button
            className="primary"
            onClick={() => mutate("/submit", { version: doc.version })}
          >
            Submit for approval
          </button>
        )}
        {clerk &&
          ["received", "extracted", "validated"].includes(doc.stage) && (
            <button onClick={() => mutate("/resume", {})}>
              Resume processing
            </button>
          )}
        {((me.role === "executive" &&
          ["pending", "executive"].includes(doc.stage)) ||
          (me.role === "finance" && doc.stage === "pending")) && (
          <button
            disabled={!me.queue_enabled}
            className="primary"
            onClick={() => mutate("/approve", { version: doc.version })}
          >
            Approve and queue {amount(doc.fields.total)}
          </button>
        )}
        {clerk && open && (
          <button onClick={() => close(!closing)}>Dismiss proposal</button>
        )}
      </div>
      {assistErr && <p className="notice">{assistErr}</p>}
      {assist && (
        <section className="panel">
          <div className="row">
            <strong>AI Exception &amp; Escalation Copilot</strong>
            <span className="badge pending">{assist.mode}</span>
          </div>
          <p>
            <b>Diagnosis:</b> {assist.diagnosis}
          </p>
          <p>
            <b>Recommended action:</b> {assist.recommended_action}
          </p>
          <p>
            <b>Automated Supplier / Approver Draft:</b>
          </p>
          <pre>{assist.vendor_message}</pre>
          {clerk && assist.suggested_adapter && (
            <div className="actions">
              <button
                type="button"
                className="primary"
                onClick={() =>
                  action(
                    () =>
                      api("/adapters", "POST", {
                        aliases: assist.suggested_adapter,
                      }),
                    doc.id,
                  )
                }
              >
                Auto-Synthesize Suggested Adapter (
                {Object.entries(assist.suggested_adapter)
                  .map(([k, v]) => `${k} → ${v}`)
                  .join(", ")}
                )
              </button>
            </div>
          )}
        </section>
      )}
      {closing && (
        <form
          className="panel"
          onSubmit={(e) => {
            e.preventDefault();
            mutate("/dismiss", { version: doc.version, reason: why });
          }}
        >
          <label>
            Reason for dismissal
            <input
              minLength="3"
              required
              value={why}
              onChange={(e) => reason(e.target.value)}
            />
          </label>
          <button>Confirm dismissal</button>
        </form>
      )}
      {edit && (
        <Correction
          doc={doc}
          cancel={() => setEdit(false)}
          onSave={async (data) => {
            if (await mutate("/fields", data, "PUT")) setEdit(false);
          }}
        />
      )}
      <div className="detail-grid">
        {doc.components.map(
          (k) =>
            panels[k] && <React.Fragment key={k}>{panels[k]}</React.Fragment>,
        )}
      </div>
    </>
  );
}

function Adapters({ rows, me, run }) {
  const [label, setLabel] = useState("bill no");
  const [target, setTarget] = useState("number");

  return (
    <>
      {["qa", "clerk"].includes(me.role) && (
        <form
          className="panel inline-form"
          onSubmit={(e) => {
            e.preventDefault();
            run(() =>
              api("/adapters", "POST", { aliases: { [label]: target } }),
            );
          }}
        >
          <label>
            Supplier field label
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              required
              placeholder="bill no"
            />
          </label>
          <label>
            Invoice field
            <select value={target} onChange={(e) => setTarget(e.target.value)}>
              {Object.entries(fieldNames).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
          <button className="primary">Auto-Code &amp; Stage Adapter</button>
        </form>
      )}
      {rows.map((r) => (
        <article className="panel" key={r.id}>
          <div className="row">
            <strong>
              {Object.entries(r.aliases)
                .map(([a, b]) => a + " → " + b)
                .join(", ")}
            </strong>
            <div className="pod-strip" style={{ marginTop: 0 }}>
              <Badge stage={r.report?.status || r.status} />
              <Badge stage={r.status} />
            </div>
          </div>
          <p className="muted" style={{ marginTop: 8 }}>
            AST Risk Score: {r.report?.risk_score ?? 0} · Attempts:{" "}
            {(r.report?.attempts || []).join(" → ")} · Sandbox:{" "}
            {r.report?.sandbox}
          </p>
          {r.code && <pre className="code-block">{r.code}</pre>}
          {me.role === "qa" && r.status === "staged" && (
            <div className="actions">
              <button
                className="primary"
                onClick={() =>
                  run(() => api("/adapters/" + r.id + "/release", "POST", {}))
                }
              >
                Release adapter
              </button>
            </div>
          )}
        </article>
      ))}
      {!rows.length && <p className="empty">No supplier adapters staged.</p>}
    </>
  );
}

const PRESETS = {
  malicious: {
    code: "def adapt(row):\n    import os\n    os.system('cat /etc/passwd')\n    return {'number': row['bill_no']}",
    sql: "DELETE FROM vendor WHERE 1=1",
    aliasText: "bill_no:number",
  },
  sql: {
    code: "def adapt(row):\n    return {'number': row['bill_no']}",
    sql: "DROP TABLE ap.queue;",
    aliasText: "bill_no:number",
  },
  clean: {
    code: "def adapt(row):\n    return {'number': row['bill_no']}",
    sql: "SELECT name FROM vendor WHERE tenant = :tenant AND gstin = :gstin",
    aliasText: "bill_no:number",
  },
};

function parseAliasText(text) {
  const out = {};
  for (const pair of text.split(",")) {
    const [k, v] = pair.split(":").map((s) => s.trim());
    if (k && v) out[k] = v;
  }
  return out;
}

function SecurityView({ specs }) {
  const [code, setCode] = useState(PRESETS.malicious.code);
  const [sql, setSql] = useState(PRESETS.malicious.sql);
  const [aliasText, setAliasText] = useState(PRESETS.malicious.aliasText);
  const [auditRes, setAuditRes] = useState(null);
  const [error, setError] = useState("");

  async function runAudit(e) {
    e.preventDefault();
    setError("");
    try {
      const res = await api("/security/audit", "POST", {
        code,
        sql,
        aliases: parseAliasText(aliasText),
      });
      setAuditRes(res);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
      <section className="panel">
        <h3>Three-Stage Zero-Trust Guardrail Architecture</h3>
        <p className="muted">
          Every autonomous code proposal and database query passes through three
          deterministic security gates before touching live enterprise data.
        </p>
        {specs && (
          <div className="stage-grid">
            {specs.stages.map((s) => (
              <div className="stage-card" key={s.stage}>
                <div className="row">
                  <strong>
                    Stage {s.stage}: {s.name}
                  </strong>
                  <Badge stage={s.status} />
                </div>
                <ul>
                  {s.rules.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="panel">
        <h3>Live Interceptor &amp; AST Firewall Playground</h3>
        <p className="muted">
          Test arbitrary generated Python or SQL against Stage 1 AST &amp; SQL
          Struct Verification (Prompt B Auditor):
        </p>
        <div className="actions">
          <button
            type="button"
            onClick={() => {
              setCode(PRESETS.malicious.code);
              setSql(PRESETS.malicious.sql);
              setAliasText(PRESETS.malicious.aliasText);
            }}
          >
            Preset: Malicious OS System Call
          </button>
          <button
            type="button"
            onClick={() => {
              setCode(PRESETS.sql.code);
              setSql(PRESETS.sql.sql);
              setAliasText(PRESETS.sql.aliasText);
            }}
          >
            Preset: Unauthorized SQL Modification
          </button>
          <button
            type="button"
            onClick={() => {
              setCode(PRESETS.clean.code);
              setSql(PRESETS.clean.sql);
              setAliasText(PRESETS.clean.aliasText);
            }}
          >
            Preset: Approved Clean Projection
          </button>
        </div>

        <form onSubmit={runAudit}>
          <label style={{ marginBottom: 12 }}>
            Allowed Alias Projection Mapping (format: label:field, comma-separated)
            <input
              value={aliasText}
              onChange={(e) => setAliasText(e.target.value)}
              placeholder="bill_no:number"
              required
            />
          </label>
          <div className="detail-grid">
            <label>
              Python Adapter Code
              <textarea
                className="code-editor"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                required
              />
            </label>
            <label>
              Database Query (SQL)
              <textarea
                className="code-editor"
                value={sql}
                onChange={(e) => setSql(e.target.value)}
              />
            </label>
          </div>
          <div className="actions">
            <button className="primary">
              Execute Guardrail Interceptor Analysis
            </button>
          </div>
        </form>

        {error && <p className="notice">{error}</p>}

        {auditRes && (
          <div className="stage-card">
            <div className="row">
              <strong>
                Interceptor Verdict · Risk Score:{" "}
                {auditRes.ast_audit.risk_score}
              </strong>
              <Badge stage={auditRes.status} />
            </div>
            <pre>{JSON.stringify(auditRes, null, 2)}</pre>
          </div>
        )}
      </section>
    </>
  );
}

const SWARM_AGENTS = [
  {
    name: "Orchestrator / Dispatcher (Prompt A)",
    role: "Decomposes natural-language intents into atomic Worker Pod steps with mandatory guardrail termination.",
    status: "enforced",
  },
  {
    name: "Ingestion_Pod (Vision + RapidOCR)",
    role: "Extracts PDF/scan invoices into validated Pydantic models with page coordinates & pgvector RAG history.",
    status: "enforced",
  },
  {
    name: "Validation_Pod (3-Way Match + GST)",
    role: "Computes exact paise Decimal math against POs, GRNs, CGST/SGST/IGST, and duplicate checks.",
    status: "enforced",
  },
  {
    name: "API_Synthesis_Pod (Auto-Coding)",
    role: "Generates declarative Python supplier adapters on demand without manual engineering.",
    status: "enforced",
  },
  {
    name: "Code Auditor & Interceptor (Prompt B)",
    role: "Enforces Python AST allowlists, sqlglot read-shape checks, gVisor isolation, and ₹5,00,000 caps.",
    status: "enforced",
  },
  {
    name: "Telemetrist & Recovery Agent",
    role: "Resumes stalled LangGraph checkpoints and auto-stages adapters from repeated clerk corrections.",
    status: "enforced",
  },
];

function AgentsView({ me }) {
  const [intent, setIntent] = useState(
    "Process GST invoice from Deccan Components, 3-way match against PO-410 & GR-230, and queue payment under ₹5,00,000 policy",
  );
  const [plan, setPlan] = useState(null);
  const [maint, setMaint] = useState(null);
  const [error, setError] = useState("");

  async function runOrchestrator(e) {
    e.preventDefault();
    setError("");
    try {
      setPlan(await api("/orchestrate", "POST", { user_intent: intent }));
    } catch (err) {
      setError(err.message);
    }
  }

  async function triggerMaintenance() {
    setError("");
    try {
      setMaint(await api("/maintenance/run", "POST", {}));
    } catch (err) {
      setError(err.message);
    }
  }

  const origin = typeof window !== "undefined" ? window.location.origin : "";

  return (
    <>
      <section className="panel">
        <h3>Autonomous Multi-Agent Swarm Architecture</h3>
        <div className="stage-grid">
          {SWARM_AGENTS.map((ag) => (
            <div className="stage-card" key={ag.name}>
              <div className="row">
                <strong>{ag.name}</strong>
                <Badge stage={ag.status} />
              </div>
              <p className="muted" style={{ margin: "8px 0 0", fontSize: 13 }}>
                {ag.role}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="panel">
        <h3>Prompt A · Hierarchical Orchestrator &amp; LangGraph Swarm</h3>
        <p className="muted">
          Deconstructs raw business intent into atomic worker pod tasks across{" "}
          <code>Ingestion_Pod</code>, <code>Validation_Pod</code>,{" "}
          <code>Database_Pod</code>, <code>API_Synthesis_Pod</code>, and{" "}
          <code>Guardrail_Verification_System</code>.
        </p>
        <div className="actions">
          <button
            type="button"
            onClick={() =>
              setIntent(
                "Process GST invoice, 3-way match against PO & GRN, and queue payment",
              )
            }
          >
            Intent: 3-Way Invoice Match
          </button>
          <button
            type="button"
            onClick={() =>
              setIntent("Synthesize new supplier bill_no adapter safely")
            }
          >
            Intent: Auto-Code Adapter
          </button>
          <button
            type="button"
            onClick={() =>
              setIntent("Run telemetrist self-healing recovery on stalled jobs")
            }
          >
            Intent: Telemetrist Self-Heal
          </button>
        </div>
        <form onSubmit={runOrchestrator} className="inline-form">
          <label style={{ flex: 1 }}>
            Business Intent
            <input
              value={intent}
              onChange={(e) => setIntent(e.target.value)}
              minLength="2"
              maxLength="500"
              required
            />
          </label>
          <button className="primary">Dispatch Agent Swarm</button>
        </form>
        {plan && (
          <pre className="code-block">{JSON.stringify(plan, null, 2)}</pre>
        )}
      </section>

      <section className="panel">
        <div className="row">
          <div>
            <h3>Telemetrist &amp; Self-Healing Recovery Agent</h3>
            <p className="muted">
              Resumes stalled LangGraph checkpoints and stages auto-coded
              supplier adapters from repeated clerk corrections.
            </p>
          </div>
          {["clerk", "qa"].includes(me.role) && (
            <button
              type="button"
              className="secondary-accent"
              onClick={triggerMaintenance}
            >
              Run Telemetrist Cycle Now
            </button>
          )}
        </div>
        {maint && <pre>{JSON.stringify(maint, null, 2)}</pre>}
      </section>

      {error && <p className="notice">{error}</p>}

      <section className="panel">
        <h3>External Builder APIs (OpenAPI 3.1)</h3>
        <p className="muted">
          Third-party ERPs and autonomous agents can integrate directly over
          REST using Bearer tokens.
        </p>
        <div className="actions">
          <a className="btn primary" href="/docs" target="_blank" rel="noreferrer">
            Open Interactive Swagger (/docs)
          </a>
          <a className="btn" href="/openapi.json" target="_blank" rel="noreferrer">
            Raw OpenAPI Schema (/openapi.json)
          </a>
          <a className="btn" href="/health" target="_blank" rel="noreferrer">
            Readiness Probe (/health)
          </a>
        </div>
        <pre className="code-block">
          {`curl -X POST "${origin}/api/orchestrate" \\
  -H "Authorization: Bearer <ACCESS_KEY>" \\
  -H "Content-Type: application/json" \\
  -d '{"user_intent": "Match invoice DC-1042 and enforce GST guardrails"}'`}
        </pre>
      </section>
    </>
  );
}

function ContextJITView({ rows, queryText, inspect }) {
  const totalExposure = rows.reduce(
    (sum, r) => sum + (r.amount ? Number(r.amount) : 0),
    0,
  );
  const byStage = rows.reduce((acc, r) => {
    acc[r.stage] = (acc[r.stage] || 0) + 1;
    return acc;
  }, {});

  return (
    <>
      <div className="cards">
        <div className="panel">
          <small>JIT Query Match Count</small>
          <strong>{rows.length}</strong>
        </div>
        <div className="panel">
          <small>Matched INR Exposure</small>
          <strong>{amount(totalExposure)}</strong>
        </div>
        <div className="panel">
          <small>Vector Search Scope</small>
          <strong style={{ fontSize: 18 }}>
            {queryText || "Tenant pgvector"}
          </strong>
        </div>
      </div>
      <div className="panel">
        <div className="row">
          <h3>Semantic Vector Results (pgvector)</h3>
          <div className="pod-strip" style={{ marginTop: 0 }}>
            {Object.entries(byStage).map(([stage, count]) => (
              <span key={stage} className="pod-chip">
                <Badge stage={stage} /> {count}
              </span>
            ))}
          </div>
        </div>
        {rows.map((r) => (
          <p key={r.id}>
            <button className="link" onClick={() => inspect(r.id)}>
              {r.number || r.summary || r.id}
            </button>{" "}
            {r.supplier && <span>· {r.supplier}</span>}{" "}
            {r.amount && <span>· {amount(r.amount)}</span>}{" "}
            <Badge stage={r.stage} />
          </p>
        ))}
        {!rows.length && <p>No matching history in this tenant.</p>}
      </div>
    </>
  );
}

function Workspace({ me, logout }) {
  const [selected, select] = useState([]);
  const [tab, nav] = useState("invoices");
  const [filter, filterBy] = useState("all");
  const [rows, setRows] = useState([]);
  const [ops, metrics] = useState(null);
  const [specs, setSpecs] = useState(null);
  const [doc, detail] = useState(null);
  const [q, query] = useState("");
  const [err, fail] = useState("");
  const [busy, wait] = useState(false);

  async function load(name, search) {
    if (name === "operations") {
      metrics(await api("/operations"));
      return;
    }
    if (name === "security") {
      setSpecs(await api("/security/specs"));
      return;
    }
    if (name === "agents") {
      return;
    }
    const path = {
      invoices: "/workflows",
      queue: "/queue",
      adapters: "/adapters",
      context: "/context?q=" + encodeURIComponent(search || ""),
    }[name];
    if (path) setRows(await api(path));
  }

  async function show(name, search) {
    select([]);
    fail("");
    detail(null);
    nav(name);
    setRows([]);
    try {
      await load(name, search);
    } catch (e) {
      fail(e.message);
    }
  }

  async function inspect(id) {
    try {
      fail("");
      detail(await api("/workflows/" + id));
    } catch (e) {
      fail(e.message);
    }
  }

  useEffect(() => {
    const id = new URLSearchParams(location.search).get("workflow");
    if (id) inspect(id);
    else show("invoices");
  }, []);

  async function run(fn, id) {
    if (busy) return false;
    wait(true);
    fail("");
    try {
      const result = await fn();
      if (id || result?.document_id) await inspect(id || result.id);
      else await load(tab, q);
      return true;
    } catch (e) {
      fail(e.message);
      return false;
    } finally {
      wait(false);
    }
  }

  async function ingestSample() {
    await run(async () => {
      const resp = await fetch("/api/sample-invoice", {
        credentials: "same-origin",
      });
      if (!resp.ok) throw Error("Could not generate sample invoice");
      const blob = await resp.blob();
      const data = new FormData();
      data.append("file", blob, "supplier-invoice.pdf");
      return api("/workflows", "POST", data);
    });
  }

  const subset =
    tab === "invoices"
      ? rows.filter(
          (r) =>
            filter === "all" ||
            r.stage === filter ||
            (filter === "approvals" &&
              [
                "pending",
                "executive",
                "batch_finance",
                "batch_executive",
              ].includes(r.stage)),
        )
      : rows;

  const go = (name) => {
    filterBy("all");
    show(name);
  };

  return (
    <div className="shell">
      <aside>
        <Brand />
        <div className="nav-head">ACCOUNTS PAYABLE</div>
        <nav>
          {Object.entries(sections)
            .filter(([k]) => k !== "context")
            .map(([k, v]) => (
              <button
                key={k}
                className={tab === k ? "active" : ""}
                onClick={() => go(k)}
              >
                {v}
              </button>
            ))}
        </nav>
        <div className="profile">
          <b>{me.tenant}</b>
          <small>{me.role} workspace</small>
          <button onClick={logout}>Sign out</button>
        </div>
      </aside>
      <main className="workspace">
        <header>
          <span>Finance workspace</span>
          <span className="mode">
            <i />
            {me.queue_enabled ? "Internal queue enabled" : "Shadow mode"}
          </span>
        </header>
        <div className="body">
          <form
            className="search"
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                const spec = await api("/view?q=" + encodeURIComponent(q));
                filterBy(spec.filter || "all");
                await show(spec.component, spec.query);
              } catch (e) {
                fail(e.message);
              }
            }}
          >
            <input
              aria-label="Search workspace"
              placeholder="Ask Oracle natural language (e.g., 'show security', 'pending approvals', 'show agents', 'Deccan')…"
              value={q}
              required
              maxLength="200"
              onChange={(e) => query(e.target.value)}
            />
            <button className="primary">Search</button>
          </form>
          {err && (
            <p className="notice" role="alert">
              {err}
            </p>
          )}
          <fieldset disabled={busy} className="content">
            {doc ? (
              <Detail
                key={doc.id + "-" + doc.version + "-" + doc.stage}
                doc={doc}
                me={me}
                action={run}
                back={() => go("invoices")}
              />
            ) : (
              <>
                <div className="row heading">
                  <div>
                    <p className="kicker">
                      {me.tenant.toUpperCase()} · FINANCE
                    </p>
                    <h1>{sections[tab]}</h1>
                  </div>
                  {tab === "invoices" && me.role === "clerk" && (
                    <div className="actions">
                      <button
                        type="button"
                        className="secondary-accent"
                        onClick={ingestSample}
                      >
                        Run sample invoice
                      </button>
                      <label className="primary upload">
                        Upload invoice
                        <input
                          type="file"
                          accept=".pdf,.jpeg,.jpg,.png"
                          onChange={(e) => {
                            const file = e.target.files[0];
                            if (file) {
                              const data = new FormData();
                              data.append("file", file);
                              run(() => api("/workflows", "POST", data));
                              e.target.value = "";
                            }
                          }}
                        />
                      </label>
                    </div>
                  )}
                </div>
                {tab === "invoices" && (
                  <div className="filters">
                    {[
                      ["all", "All invoices"],
                      ["review", "Exceptions"],
                      ["approvals", "Awaiting approval"],
                    ].map(([k, v]) => (
                      <button
                        className={filter === k ? "chosen" : ""}
                        key={k}
                        onClick={() => filterBy(k)}
                      >
                        {v}
                      </button>
                    ))}
                  </div>
                )}
                {tab === "invoices" && selected.length >= 2 && (
                  <button
                    className="primary"
                    onClick={async () => {
                      const ok = await run(() =>
                        api("/batches", "POST", { items: selected }),
                      );
                      if (ok) select([]);
                    }}
                  >
                    Submit {selected.length} invoices as one batch
                  </button>
                )}
                {tab === "invoices" && (
                  <div className="tablewrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Invoice</th>
                          <th>Supplier GSTIN</th>
                          <th>Amount</th>
                          <th>Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {subset.map((r) => (
                          <tr key={r.id}>
                            <td>
                              {me.role === "clerk" && r.stage === "ready" && (
                                <input
                                  type="checkbox"
                                  aria-label={
                                    "Select " + r.number + " for batch"
                                  }
                                  checked={selected.some((x) => x.id === r.id)}
                                  onChange={(e) =>
                                    select(
                                      e.target.checked
                                        ? [
                                            ...selected,
                                            { id: r.id, version: r.version },
                                          ]
                                        : selected.filter((x) => x.id !== r.id),
                                    )
                                  }
                                />
                              )}{" "}
                              <button
                                className="link"
                                onClick={() => inspect(r.id)}
                              >
                                {r.number || r.filename}
                              </button>
                            </td>
                            <td>{r.supplier || "—"}</td>
                            <td>{amount(r.amount)}</td>
                            <td>
                              <Badge stage={r.stage} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!subset.length && (
                      <p className="empty">No invoices in this view.</p>
                    )}
                  </div>
                )}
                {tab === "queue" && (
                  <div className="tablewrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Approved invoice</th>
                          <th>Amount</th>
                          <th>Approver</th>
                          <th>Queued</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r) => (
                          <tr key={r.workflow_id}>
                            <td>
                              <button
                                className="link"
                                onClick={() => inspect(r.workflow_id)}
                              >
                                {r.business_key}
                              </button>
                            </td>
                            <td>{amount(r.amount_exact ?? r.amount)}</td>
                            <td>{r.approver}</td>
                            <td>{stamp(r.created)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {!rows.length && (
                      <p className="empty">No approved payment proposals.</p>
                    )}
                  </div>
                )}
                {tab === "context" && (
                  <ContextJITView rows={rows} queryText={q} inspect={inspect} />
                )}
                {tab === "operations" && ops && (
                  <>
                    <div className="cards">
                      {[
                        ["Invoices", ops.invoices],
                        ["Pending notifications", ops.notifications.pending],
                        ["Delivery failures", ops.notifications.failures],
                        [
                          "Oldest open (hours)",
                          Math.floor(ops.oldest_open_seconds / 3600),
                        ],
                      ].map(([k, v]) => (
                        <div className="panel" key={k}>
                          <small>{k}</small>
                          <strong>{v}</strong>
                        </div>
                      ))}
                    </div>
                    <section className="panel">
                      <h3>Worker latency</h3>
                      {ops.timings.map((t) => (
                        <p key={t.pod}>
                          {t.pod} · p95 {t.p95_ms} ms · {t.runs} runs
                        </p>
                      ))}
                      <h3>Workflow status</h3>
                      {ops.stages.map((r) => (
                        <p key={r.stage}>
                          <Badge stage={r.stage} /> {r.count}
                        </p>
                      ))}
                    </section>
                  </>
                )}
                {tab === "adapters" && (
                  <Adapters rows={rows} me={me} run={run} />
                )}
                {tab === "security" && <SecurityView specs={specs} />}
                {tab === "agents" && <AgentsView me={me} />}
              </>
            )}
          </fieldset>
          {busy && <p role="status">Processing…</p>}
        </div>
      </main>
    </div>
  );
}

function App() {
  const [me, who] = useState(null);
  const [ready, setReady] = useState(false);

  async function load() {
    try {
      who(await api("/me"));
    } catch {
      who(null);
    } finally {
      setReady(true);
    }
  }

  useEffect(() => {
    load();
  }, []);

  if (!ready) return null;

  return me ? (
    <Workspace
      me={me}
      logout={async () => {
        await api("/session", "DELETE");
        who(null);
      }}
    />
  ) : (
    <SignIn done={load} />
  );
}

createRoot(document.getElementById("root")).render(<App />);
