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
  enforced: "Active",
  configured: "Configured",
  approved: "Approved",
  rejected: "Rejected",
  staged: "Staged",
  released: "Released",
  blocked: "Blocked (Sandbox)",
};

const roleDescriptions = {
  clerk: "Intake, OCR & 3-way review",
  finance: "Approve invoices ≤ ₹5,00,000",
  executive: "Authorize invoices > ₹5,00,000",
  qa: "Release verified adapters",
};

const sections = {
  invoices: "Invoice inbox",
  queue: "Payment queue",
  operations: "Operations",
  adapters: "Supplier adapters",
  security: "Security interceptor",
  agents: "AI Agents & API",
  context: "Search results",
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
          ? d.map((x) => x.loc.slice(1).join(".") + " " + x.msg).join(", ")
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
        Oracle <small>AI-Native AP</small>
      </span>
    </div>
  );
}

function Badge({ stage }) {
  const key = String(stage).toLowerCase();
  return <span className={"badge " + key}>{labels[key] || stage}</span>;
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
        <p className="crumb">Accounts Payable Workspace</p>
        <h1>Sign in</h1>
        <p className="muted">
          Enter your workspace access key or use a synthetic pilot role below.
        </p>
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
          <div className="verdict risk" role="alert">
            <p className="verdict-title">Authentication failed</p>
            <p>{error}</p>
          </div>
        )}
        {demo.length > 0 && (
          <div className="demo-box">
            <div className="row">
              <strong style={{ fontSize: "var(--text-sm)" }}>
                Synthetic Pilot Quick Sign-In
              </strong>
              <div className="actions" style={{ margin: 0 }}>
                {["saffron", "indigo"].map((t) => (
                  <button
                    key={t}
                    type="button"
                    className={tenant === t ? "primary" : "subtle"}
                    style={{ minHeight: 32, padding: "4px 10px" }}
                    onClick={() => setTenant(t)}
                  >
                    {t === "saffron" ? "Saffron" : "Indigo"}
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
                    <span>{roleDescriptions[acc.role] || acc.role}</span>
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
      <div className="actions">
        <button
          type="button"
          onClick={() => field("lines", [...f.lines, emptyLine()])}
        >
          Add line
        </button>
      </div>
      <div className="detail-grid">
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
      </div>
      <div className="actions">
        <button className="primary">Save review</button>
        <button type="button" onClick={cancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function workflowVerdict(doc) {
  if (doc.issues.length > 0) {
    return {
      tone: "caution",
      title: `Needs review (${doc.issues.length} policy ${doc.issues.length === 1 ? "check" : "checks"})`,
      detail: doc.issues,
    };
  }
  if (doc.stage === "executive" || doc.stage === "batch_executive") {
    return {
      tone: "caution",
      title: "Executive approval required (exceeds ₹5,00,000 cap)",
      detail: [
        "3-way PO, GRN, and GST arithmetic passed. Stage 3 Rule Matrix escalated authorization to an Executive account.",
      ],
    };
  }
  if (doc.stage === "queued") {
    return {
      tone: "positive",
      title: "Approved and committed to Payment Queue",
      detail: [
        "Receipt units allocated under transactional database lock with full audit history.",
      ],
    };
  }
  if (doc.stage === "dismissed") {
    return {
      tone: "risk",
      title: "Proposal dismissed",
      detail: ["This workflow was closed without payment queue commitment."],
    };
  }
  return {
    tone: "positive",
    title: "3-way match and GST checks passed",
    detail: [
      `${doc.matches.length} goods receipt allocation(s) verified with exact paise Decimal arithmetic.`,
    ],
  };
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
  const verdict = workflowVerdict(doc);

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
        <div className="row" style={{ marginBottom: 10 }}>
          <h3 style={{ margin: 0 }}>Source document</h3>
          <a className="link" href={source} target="_blank" rel="noreferrer">
            Open original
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
        {doc.fields.lines?.length ? (
          <div className="tablewrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>PO</th>
                  <th>SKU</th>
                  <th>HSN</th>
                  <th className="num">Qty</th>
                  <th className="num">Unit price</th>
                  <th className="num">GST</th>
                </tr>
              </thead>
              <tbody>
                {doc.fields.lines.map((l, i) => (
                  <tr key={i}>
                    <td>{l.po}</td>
                    <td>{l.sku}</td>
                    <td>{l.hsn}</td>
                    <td className="num">{l.qty}</td>
                    <td className="num">{amount(l.unit_price)}</td>
                    <td className="num">{l.gst_rate}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">No line items extracted.</p>
        )}
      </section>
    ),
    matches: (
      <section className="panel">
        <h3>Goods receipt matches</h3>
        {doc.matches.length ? (
          <div className="tablewrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>GRN</th>
                  <th>Purchase order</th>
                  <th>SKU</th>
                  <th className="num">Allocated units</th>
                </tr>
              </thead>
              <tbody>
                {doc.matches.map((m, i) => (
                  <tr key={i}>
                    <td>{m.grn}</td>
                    <td>{m.po}</td>
                    <td>{m.sku}</td>
                    <td className="num">{m.qty}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="muted">No matched quantities.</p>
        )}
      </section>
    ),
    history: (
      <section className="panel">
        <h3>Audit history</h3>
        {doc.events.map((ev, i) => (
          <details key={i}>
            <summary>
              <strong>{ev.kind}</strong> by {ev.actor} on {stamp(ev.created)}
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
        ← Back to invoice inbox
      </button>
      <div className="row">
        <div>
          <p className="crumb">Invoice review (Version {doc.version})</p>
          <h1>{doc.fields.number || "Unidentified invoice"}</h1>
        </div>
        <Badge stage={doc.stage} />
      </div>

      <div className={"verdict " + verdict.tone} role="status">
        <p className="verdict-title">{verdict.title}</p>
        <ul>
          {verdict.detail.map((item, i) => (
            <li key={i}>{item}</li>
          ))}
        </ul>
      </div>

      <div className="actions">
        <button
          type="button"
          className="subtle"
          disabled={assistBusy}
          onClick={runCopilot}
        >
          {assistBusy ? "Analyzing…" : "Diagnose with AI Copilot"}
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
          <button className="danger" onClick={() => close(!closing)}>
            Dismiss proposal
          </button>
        )}
      </div>

      {assistErr && (
        <div className="verdict risk">
          <p className="verdict-title">Copilot unavailable</p>
          <p>{assistErr}</p>
        </div>
      )}

      {assist && (
        <section className="panel">
          <div className="row" style={{ marginBottom: 10 }}>
            <h3 style={{ margin: 0 }}>AI Exception &amp; Escalation Copilot</h3>
            <Badge stage={assist.mode} />
          </div>
          <p style={{ margin: "0 0 8px" }}>
            <strong>Diagnosis:</strong> {assist.diagnosis}
          </p>
          <p style={{ margin: "0 0 8px" }}>
            <strong>Recommended action:</strong> {assist.recommended_action}
          </p>
          <p style={{ margin: "0 0 4px" }}>
            <strong>Supplier / Approver message draft:</strong>
          </p>
          <pre>{assist.vendor_message}</pre>
          {(clerk && (assist.suggested_fields || assist.suggested_adapter)) && (
            <div className="actions">
              {assist.suggested_fields && (
                <button
                  type="button"
                  className="primary"
                  onClick={async () => {
                    const ok = await mutate(
                      "/fields",
                      {
                        fields: assist.suggested_fields,
                        page: assist.suggested_page || 1,
                        reason:
                          assist.suggested_reason ||
                          "AI Copilot auto-remediated invoice fields",
                        version: doc.version,
                      },
                      "PUT",
                    );
                    if (ok) setAssist(null);
                  }}
                >
                  Apply AI Auto-Fix &amp; Re-Validate
                </button>
              )}
              {assist.suggested_adapter && (
                <button
                  type="button"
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
                  Auto-Synthesize Adapter (
                  {Object.entries(assist.suggested_adapter)
                    .map(([k, v]) => `${k} → ${v}`)
                    .join(", ")}
                  )
                </button>
              )}
            </div>
          )}
        </section>
      )}

      {doc.batch && (
        <section className="panel">
          <h3>
            Approval batch total:{" "}
            {amount(doc.batch.amount_exact ?? doc.batch.amount)}
          </h3>
          <div className="tablewrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Supplier</th>
                  <th className="num">Version</th>
                  <th className="num">Amount</th>
                </tr>
              </thead>
              <tbody>
                {doc.batch.items.map((member) => (
                  <tr key={member.id}>
                    <td>{member.number}</td>
                    <td>{member.supplier}</td>
                    <td className="num">{member.version}</td>
                    <td className="num">{amount(member.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {doc.batch.status === "pending" &&
            me.queue_enabled &&
            (me.role === "executive" ||
              (me.role === "finance" && doc.stage === "batch_finance")) && (
              <div className="actions">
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
          <div className="actions">
            <button className="danger">Confirm dismissal</button>
          </div>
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

      {doc.timings?.length > 0 && (
        <section className="panel">
          <div className="row" style={{ marginBottom: 10 }}>
            <h3 style={{ margin: 0 }}>LangGraph Agent Execution Trace</h3>
            <Badge stage="enforced" />
          </div>
          <div className="tablewrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Worker Pod</th>
                  <th>Role</th>
                  <th className="num">Elapsed (ms)</th>
                </tr>
              </thead>
              <tbody>
                {doc.timings.map((t, idx) => (
                  <tr key={idx}>
                    <td>
                      <code>{t.pod}</code>
                    </td>
                    <td>Bounded LangGraph checkpoint</td>
                    <td className="num">{t.elapsed_ms}</td>
                  </tr>
                ))}
                <tr>
                  <td>
                    <code>Guardrail_Verification_System</code>
                  </td>
                  <td>
                    {doc.stage === "executive"
                      ? "Escalated (> ₹5,00,000 executive cap)"
                      : "Tenant RLS & GST policy enforced"}
                  </td>
                  <td className="num">Deterministic</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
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
  const [preview, setPreview] = useState({});
  const [previewErr, setPreviewErr] = useState("");

  async function runPreview(id) {
    setPreviewErr("");
    try {
      const res = await api(`/adapters/${id}/preview`, "POST", {});
      setPreview((prev) => ({ ...prev, [id]: res }));
    } catch (err) {
      setPreviewErr(err.message);
    }
  }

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
            Canonical invoice field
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
      {previewErr && (
        <div className="verdict risk">
          <p className="verdict-title">Dry-run failed</p>
          <p>{previewErr}</p>
        </div>
      )}
      {rows.map((r) => (
        <article className="panel" key={r.id}>
          <div className="row" style={{ marginBottom: 10 }}>
            <strong>
              {Object.entries(r.aliases)
                .map(([a, b]) => `${a} → ${b}`)
                .join(", ")}
            </strong>
            <div className="actions" style={{ margin: 0 }}>
              <Badge stage={r.report?.status || r.status} />
              <Badge stage={r.status} />
            </div>
          </div>
          <dl>
            <div>
              <dt>Prompt B AST Risk Score</dt>
              <dd>{r.report?.risk_score ?? 0}</dd>
            </div>
            <div>
              <dt>Self-Healing Audit Attempts</dt>
              <dd>{(r.report?.attempts || []).join(", ") || "APPROVED"}</dd>
            </div>
            <div>
              <dt>gVisor Sandbox Status</dt>
              <dd>{r.report?.sandbox || "Pending"}</dd>
            </div>
          </dl>
          {r.code && <pre className="code-block">{r.code}</pre>}
          <div className="actions">
            <button
              type="button"
              className="subtle"
              onClick={() => runPreview(r.id)}
            >
              Test Auto-Coded Projection
            </button>
            {me.role === "qa" && r.status === "staged" && (
              <button
                className="primary"
                onClick={() =>
                  run(() => api("/adapters/" + r.id + "/release", "POST", {}))
                }
              >
                Release adapter
              </button>
            )}
          </div>
          {preview[r.id] && (
            <div className="verdict positive" style={{ marginTop: 10 }}>
              <p className="verdict-title">
                AST-Verified Synthetic Dry-Run ({preview[r.id].execution_mode})
              </p>
              <pre>{JSON.stringify(preview[r.id], null, 2)}</pre>
            </div>
          )}
        </article>
      ))}
      {!rows.length && (
        <div className="panel">
          <p className="empty">No supplier adapters staged yet.</p>
        </div>
      )}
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
          deterministic security gates before reaching corporate data.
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
          Test generated Python or SQL against Stage 1 AST &amp; SQL Struct
          Verification (Prompt B Auditor). Edit the allowed alias mapping below
          when testing custom projections.
        </p>
        <div className="actions">
          <button
            type="button"
            className="subtle"
            onClick={() => {
              setCode(PRESETS.malicious.code);
              setSql(PRESETS.malicious.sql);
              setAliasText(PRESETS.malicious.aliasText);
            }}
          >
            Preset: Malicious OS Call
          </button>
          <button
            type="button"
            className="subtle"
            onClick={() => {
              setCode(PRESETS.sql.code);
              setSql(PRESETS.sql.sql);
              setAliasText(PRESETS.sql.aliasText);
            }}
          >
            Preset: Unauthorized SQL Write
          </button>
          <button
            type="button"
            className="subtle"
            onClick={() => {
              setCode(PRESETS.clean.code);
              setSql(PRESETS.clean.sql);
              setAliasText(PRESETS.clean.aliasText);
            }}
          >
            Preset: Clean Projection
          </button>
        </div>

        <form onSubmit={runAudit}>
          <label style={{ marginBottom: 12 }}>
            Allowed Alias Projection Mapping (label:field, comma-separated)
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

        {error && (
          <div className="verdict risk">
            <p className="verdict-title">Audit request error</p>
            <p>{error}</p>
          </div>
        )}

        {auditRes && (
          <div
            className={
              "verdict " +
              (auditRes.status === "APPROVED" ? "positive" : "risk")
            }
          >
            <div className="row">
              <p className="verdict-title">
                Verdict: {auditRes.status} (AST Risk Score:{" "}
                {auditRes.ast_audit.risk_score})
              </p>
              <Badge stage={auditRes.status} />
            </div>
            <details style={{ marginTop: 10 }}>
              <summary>Inspect raw Prompt B &amp; SQL verification payload</summary>
              <pre>{JSON.stringify(auditRes, null, 2)}</pre>
            </details>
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
  },
  {
    name: "Ingestion_Pod (Vision + RapidOCR)",
    role: "Extracts PDF and scan invoices into validated Pydantic models with page coordinates and pgvector RAG history.",
  },
  {
    name: "Validation_Pod (3-Way Match + GST)",
    role: "Computes exact paise Decimal math against POs, GRNs, CGST/SGST/IGST, and duplicate checks.",
  },
  {
    name: "API_Synthesis_Pod (Auto-Coding)",
    role: "Generates declarative Python supplier adapters on demand without manual engineering.",
  },
  {
    name: "Code Auditor & Interceptor (Prompt B)",
    role: "Enforces Python AST allowlists, sqlglot read-shape checks, gVisor isolation, and ₹5,00,000 caps.",
  },
  {
    name: "Telemetrist & Recovery Agent",
    role: "Resumes stalled LangGraph checkpoints and auto-stages adapters from repeated clerk corrections.",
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
                <Badge stage="enforced" />
              </div>
              <p className="muted" style={{ margin: "8px 0 0" }}>
                {ag.role}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section className="panel">
        <h3>Prompt A: Hierarchical Orchestrator &amp; LangGraph Swarm</h3>
        <p className="muted">
          Deconstructs business intent into atomic worker pod tasks across{" "}
          <code>Ingestion_Pod</code>, <code>Validation_Pod</code>,{" "}
          <code>Database_Pod</code>, <code>API_Synthesis_Pod</code>, and{" "}
          <code>Guardrail_Verification_System</code>.
        </p>
        <div className="actions">
          <button
            type="button"
            className="subtle"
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
            className="subtle"
            onClick={() =>
              setIntent("Synthesize new supplier bill_no adapter safely")
            }
          >
            Intent: Auto-Code Adapter
          </button>
          <button
            type="button"
            className="subtle"
            onClick={() =>
              setIntent("Run telemetrist self-healing recovery on stalled jobs")
            }
          >
            Intent: Telemetrist Self-Heal
          </button>
        </div>
        <form onSubmit={runOrchestrator} className="inline-form">
          <label style={{ flex: 1 }}>
            Business intent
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
          <div style={{ marginTop: 14 }}>
            <div className="tablewrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th className="num">Step</th>
                    <th>Target Pod</th>
                    <th>Action</th>
                    <th>Mode</th>
                  </tr>
                </thead>
                <tbody>
                  {plan.steps.map((s) => (
                    <tr key={s.step_sequence}>
                      <td className="num">{s.step_sequence}</td>
                      <td>
                        <code>{s.target_pod}</code>
                      </td>
                      <td>
                        <code>{s.action}</code>
                      </td>
                      <td>
                        <Badge stage={plan.mode} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <details style={{ marginTop: 8 }}>
              <summary>Inspect raw execution graph JSON ({plan.workflow_id})</summary>
              <pre className="code-block">{JSON.stringify(plan, null, 2)}</pre>
            </details>
          </div>
        )}
      </section>

      <section className="panel">
        <div className="row">
          <div>
            <h3>Telemetrist &amp; Self-Healing Recovery Agent</h3>
            <p className="muted" style={{ marginBottom: 0 }}>
              Resumes stalled LangGraph checkpoints and stages auto-coded
              supplier adapters from repeated clerk corrections.
            </p>
          </div>
          {["clerk", "qa"].includes(me.role) && (
            <button
              type="button"
              className="primary"
              onClick={triggerMaintenance}
            >
              Run Telemetrist Cycle Now
            </button>
          )}
        </div>
        {maint && <pre>{JSON.stringify(maint, null, 2)}</pre>}
      </section>

      {error && (
        <div className="verdict risk">
          <p className="verdict-title">Agent request failed</p>
          <p>{error}</p>
        </div>
      )}

      <section className="panel">
        <h3>External Builder APIs (OpenAPI 3.1)</h3>
        <p className="muted">
          Third-party ERPs and autonomous agents can integrate directly over
          REST using Bearer tokens.
        </p>
        <div className="actions">
          <a
            className="btn primary"
            href="/docs"
            target="_blank"
            rel="noreferrer"
          >
            Open Interactive Swagger (/docs)
          </a>
          <a
            className="btn"
            href="/openapi.json"
            target="_blank"
            rel="noreferrer"
          >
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
          <small>Matched workflows</small>
          <strong>{rows.length}</strong>
        </div>
        <div className="panel">
          <small>Matched INR exposure</small>
          <strong>{amount(totalExposure)}</strong>
        </div>
        <div className="panel">
          <small>Search scope</small>
          <strong style={{ fontSize: "var(--text-lg)" }}>
            {queryText || "Tenant pgvector"}
          </strong>
        </div>
      </div>
      <div className="panel">
        <div className="row" style={{ marginBottom: 12 }}>
          <h3 style={{ margin: 0 }}>Semantic Vector Results</h3>
          <div className="actions" style={{ margin: 0 }}>
            {Object.entries(byStage).map(([stage, count]) => (
              <span key={stage} className="badge">
                {labels[stage] || stage}: {count}
              </span>
            ))}
          </div>
        </div>
        {rows.length ? (
          <div className="tablewrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Invoice</th>
                  <th>Supplier GSTIN</th>
                  <th className="num">Amount</th>
                  <th>Stage</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <button className="link" onClick={() => inspect(r.id)}>
                        {r.number || r.summary || r.id}
                      </button>
                    </td>
                    <td>{r.supplier || "—"}</td>
                    <td className="num">{amount(r.amount)}</td>
                    <td>
                      <Badge stage={r.stage} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="empty">No matching workflows found in this tenant.</p>
        )}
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

  const inboxSummary = rows.reduce(
    (acc, r) => {
      if (r.stage === "ready") acc.ready += 1;
      else if (r.stage === "review") acc.review += 1;
      else if (
        ["pending", "executive", "batch_finance", "batch_executive"].includes(
          r.stage,
        )
      )
        acc.approvals += 1;
      else if (r.stage === "queued") acc.queued += 1;
      return acc;
    },
    { ready: 0, review: 0, approvals: 0, queued: 0 },
  );

  const go = (name) => {
    filterBy("all");
    show(name);
  };

  return (
    <div className="shell">
      <aside>
        <Brand />
        <div>
          <div className="nav-label">Accounts Payable</div>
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
        </div>
        <div className="profile">
          <b>{me.tenant}</b>
          <small>{me.role} workspace</small>
          <button onClick={logout}>Sign out</button>
        </div>
      </aside>
      <main className="workspace">
        <header>
          <span>{me.user}</span>
          <span className={"mode-pill " + (me.queue_enabled ? "live" : "shadow")}>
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
              placeholder="Ask Oracle in plain English (e.g. 'show security', 'pending approvals', 'show agents')…"
              value={q}
              required
              maxLength="200"
              onChange={(e) => query(e.target.value)}
            />
            <button className="primary">Search</button>
          </form>
          {err && (
            <div className="verdict risk" role="alert">
              <p className="verdict-title">Action could not complete</p>
              <p>{err}</p>
            </div>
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
                    <p className="crumb">
                      {me.tenant[0].toUpperCase() + me.tenant.slice(1)} workspace
                    </p>
                    <h1>{sections[tab]}</h1>
                  </div>
                  {tab === "invoices" && me.role === "clerk" && (
                    <div className="actions" style={{ margin: 0 }}>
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
                      <button type="button" onClick={ingestSample}>
                        Run sample invoice
                      </button>
                    </div>
                  )}
                </div>

                {tab === "invoices" && rows.length > 0 && (
                  <div
                    className={
                      "verdict " +
                      (inboxSummary.review > 0 ? "caution" : "positive")
                    }
                  >
                    <p className="verdict-title">
                      {inboxSummary.queued} queued, {inboxSummary.approvals}{" "}
                      awaiting approval, {inboxSummary.ready} ready to submit,{" "}
                      {inboxSummary.review} needing review
                    </p>
                  </div>
                )}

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
                  <div className="actions">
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
                  </div>
                )}

                {tab === "invoices" && (
                  <div className="tablewrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Invoice</th>
                          <th>Supplier GSTIN</th>
                          <th className="num">Amount</th>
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
                            <td className="num">{amount(r.amount)}</td>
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
                          <th className="num">Amount</th>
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
                            <td className="num">
                              {amount(r.amount_exact ?? r.amount)}
                            </td>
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
                      <h3>Worker Pod Latency</h3>
                      {ops.timings.length ? (
                        <div className="tablewrap">
                          <table className="data-table">
                            <thead>
                              <tr>
                                <th>Worker Pod</th>
                                <th className="num">p95 Latency (ms)</th>
                                <th className="num">Runs</th>
                              </tr>
                            </thead>
                            <tbody>
                              {ops.timings.map((t) => (
                                <tr key={t.pod}>
                                  <td>
                                    <code>{t.pod}</code>
                                  </td>
                                  <td className="num">{t.p95_ms}</td>
                                  <td className="num">{t.runs}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      ) : (
                        <p className="muted">No pod timings recorded yet.</p>
                      )}
                      <h4>Workflow Status Breakdown</h4>
                      <div className="actions">
                        {ops.stages.map((r) => (
                          <span key={r.stage} className="badge">
                            {labels[r.stage] || r.stage}: {r.count}
                          </span>
                        ))}
                      </div>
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
