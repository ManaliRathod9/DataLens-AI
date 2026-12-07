"use client";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import {
  ArrowRight,
  BookOpen,
  Download,
  MessageSquare,
  Send,
  ShieldCheck,
  Upload,
} from "lucide-react";
import { api, Category, Dataset, number, saveBlob, Variable } from "@/lib/api";
import { useWorkspace } from "@/lib/store";
import { Button } from "./ui/button";
import { Notice } from "./workspace";
import { VariableTable } from "./variable-table";
type Json = Record<string, unknown>;
function JsonReport({
  data,
  name = "report",
}: {
  data: unknown;
  name?: string;
}) {
  return (
    <div className="report-result">
      <div className="split">
        <h3>Calculated result</h3>
        <Button
          variant="outline"
          size="sm"
          onClick={() =>
            saveBlob(
              new Blob([JSON.stringify(data, null, 2)], {
                type: "application/json",
              }),
              `datalens-${name}.json`,
            )
          }
        >
          <Download size={14} /> Download JSON
        </Button>
      </div>
      <pre>{JSON.stringify(data, null, 2)}</pre>
    </div>
  );
}
export function ResearchTools({ section }: { section: string }) {
  return section === "verification" ? (
    <Verification />
  ) : section === "assistant" ? (
    <Assistant />
  ) : section === "quality" ? (
    <Quality />
  ) : section === "codebooks" ? (
    <Codebooks />
  ) : section === "variable-builder" ? (
    <Builder />
  ) : section === "sample-size" ? (
    <SampleSize />
  ) : section === "compare" ? (
    <Compare />
  ) : (
    <Settings />
  );
}
function Verification() {
  const { datasetId, inspect } = useWorkspace();
  const [text, setText] = useState(""),
    [expanded, setExpanded] = useState<string[] | null>(null),
    [result, setResult] = useState<{
      dataset: string;
      results: {
        requested: string;
        exact: boolean;
        ambiguous_duplicate: boolean;
        matches: Variable[];
        case_differences: Variable[];
        alternatives: Variable[];
        required_information: string[];
      }[];
    } | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  async function extract(file: File) {
    const fd = new FormData();
    fd.append("file", file);
    setBusy(true);
    try {
      const r = await fetch("/api/verification/extract", {
        method: "POST",
        body: fd,
      });
      const body = await r.json();
      if (!r.ok) throw new Error(body.error?.message || "Extraction failed.");
      setText(body.text);
      setExpanded(null);
      setResult(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function run(confirm = false) {
    setBusy(true);
    setError("");
    try {
      if (!confirm) {
        const r = await api<{ names: string[] }>("/verification/expand", {
          dataset_id: datasetId,
          names: text,
        });
        setExpanded(r.names);
      } else
        setResult(
          await api("/verification", {
            dataset_id: datasetId,
            names: expanded!.join("\n"),
          }),
        );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <section className="card form-card">
        <h2>Start with the names you expect to find</h2>
        <p>
          One name per line. Slash patterns such as measure30/36/42 are expanded
          for your review.
        </p>
        <textarea
          aria-label="Proposed variable names"
          rows={7}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setExpanded(null);
            setResult(null);
          }}
          placeholder={"TeacherDemographicsAge30\ncbclFatherRespondent30/36/42"}
        />
        <div className="button-row">
          <Button onClick={() => run()} disabled={!text.trim() || busy}>
            Review name expansion <ArrowRight size={15} />
          </Button>
          <label className="button outline file-label">
            <Upload size={15} /> Extract from document
            <input
              type="file"
              accept=".txt,.csv,.xlsx,.pdf,.docx"
              hidden
              onChange={(e) => {
                if (e.target.files?.[0]) extract(e.target.files[0]);
              }}
            />
          </label>
        </div>
        <small className="muted">
          TXT, CSV, XLSX, PDF, DOCX. Review extracted text before verification.
          Screenshot OCR is unavailable.
        </small>
        {expanded && (
          <div className="expansion">
            <h3>Confirm the requested names ({expanded.length})</h3>
            <pre>{expanded.join("\n")}</pre>
            <Button onClick={() => run(true)} disabled={busy}>
              Confirm names & verify
            </Button>
          </div>
        )}
        {error && <Notice type="error">{error}</Notice>}
      </section>
      {result && (
        <section className="card form-card">
          <div className="split">
            <h2>Verification results</h2>
            <Button
              variant="outline"
              onClick={() =>
                saveBlob(
                  new Blob([JSON.stringify(result, null, 2)], {
                    type: "application/json",
                  }),
                  "verification.json",
                )
              }
            >
              Export report
            </Button>
          </div>
          {result.results.map((r, i) => (
            <div className="verification-row" key={i}>
              <div className="split">
                <strong>{r.requested}</strong>
                <span className={`badge ${r.exact ? "complete" : "missing"}`}>
                  {r.exact ? "Exact match" : "Not present exactly"}
                </span>
              </div>
              {r.ambiguous_duplicate && (
                <Notice>
                  Duplicate exact names exist. Inspect positions before
                  selecting.
                </Notice>
              )}
              {r.matches.map((v) => (
                <button
                  className="related-row"
                  key={v.id}
                  onClick={() => inspect(v.id)}
                >
                  {v.name} · column {v.position}
                  <span>
                    {v.non_missing} available · {v.missing_percent}% missing
                  </span>
                </button>
              ))}
              {r.case_differences.length > 0 && (
                <p>
                  Case-only alternatives:{" "}
                  {r.case_differences.map((v) => v.name).join(", ")}
                </p>
              )}
              {r.alternatives.length > 0 && (
                <details>
                  <summary>Related alternatives · not exact matches</summary>
                  {r.alternatives.map((v) => (
                    <button
                      key={v.id}
                      className="related-row"
                      onClick={() => inspect(v.id)}
                    >
                      {v.name}
                    </button>
                  ))}
                </details>
              )}
              {r.required_information.map((t) => (
                <p className="muted" key={t}>
                  {t}
                </p>
              ))}
            </div>
          ))}
        </section>
      )}
    </>
  );
}
function Assistant() {
  const { datasetId } = useWorkspace();
  const [q, setQ] = useState(""),
    [busy, setBusy] = useState(false),
    [messages, setMessages] = useState<
      {
        q: string;
        answer: string;
        evidence: Variable[];
        method: string;
        missing_rules: string[];
      }[]
    >([]),
    [error, setError] = useState("");
  async function ask(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await api<{
        answer: string;
        evidence: Variable[];
        method: string;
        missing_rules: string[];
      }>("/assistant/query", { dataset_id: datasetId, query: q, limit: 50 });
      setMessages([...messages, { q, ...result }]);
      setQ("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Notice>
        No-LLM mode: answers use deterministic search and measured counts. No
        data leaves your machine. Open-ended interpretation, medical advice, and
        unverified scoring are not supported.
      </Notice>
      <div className="assistant-welcome">
        <span className="empty-icon">
          <MessageSquare size={28} />
        </span>
        <h2>A research partner grounded in your data</h2>
        <p>
          Ask about variables and availability. Each answer includes source
          evidence.
        </p>
      </div>
      {messages.map((m, i) => (
        <div className="conversation" key={i}>
          <div className="user-question">{m.q}</div>
          <section className="card assistant-answer">
            <div className="eyebrow">DATALENS · DETERMINISTIC ANSWER</div>
            <p>{m.answer}</p>
            <details>
              <summary>Evidence and calculation method</summary>
              <p>{m.method}</p>
              <p>Missing tokens: {JSON.stringify(m.missing_rules)}</p>
              <VariableTable variables={m.evidence} />
            </details>
          </section>
        </div>
      ))}
      {error && <Notice type="error">{error}</Notice>}
      <form className="search-box assistant-input" onSubmit={ask}>
        <input
          aria-label="Ask about the dataset"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Which teacher variables contain data?"
        />
        <Button type="submit" disabled={!q.trim() || busy}>
          {busy ? "Checking evidence…" : "Ask"}
          <Send size={15} />
        </Button>
      </form>
    </>
  );
}
function Quality() {
  const { datasetId, select } = useWorkspace();
  const { data, error } = useQuery({
    queryKey: ["quality", datasetId],
    queryFn: () =>
      api<{
        issues: {
          title: string;
          severity: string;
          count: number;
          variables: string[];
          action: string;
        }[];
        duplicate_headers: Record<string, number>;
        duplicate_records: number;
        categories: Category[];
        method: string;
      }>(`/datasets/${datasetId}/quality`),
  });
  return (
    <>
      {error && <Notice type="error">{error.message}</Notice>}
      {data ? (
        <>
          <div className="stats-grid">
            <div className="stat-card">
              <span>Checks with findings</span>
              <strong>{data.issues.length}</strong>
              <small>Review in research context</small>
            </div>
            <div className="stat-card">
              <span>Duplicate record rows</span>
              <strong>{data.duplicate_records}</strong>
              <small>Exact duplicate rows beyond first occurrence</small>
            </div>
            <div className="stat-card">
              <span>Repeated header names</span>
              <strong>{Object.keys(data.duplicate_headers).length}</strong>
              <small>All columns preserved with distinct IDs</small>
            </div>
          </div>
          <section className="card chart-card">
            <h2>Missing data by category</h2>
            <p>
              First 20 categories, alphabetically. Browse Categories contains
              the full list.
            </p>
            <div style={{ height: 300 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.categories.slice(0, 20)}
                  margin={{ left: 0, right: 20, top: 15, bottom: 35 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 10 }}
                    angle={-15}
                    textAnchor="end"
                  />
                  <YAxis domain={[0, 100]} unit="%" />
                  <Tooltip />
                  <Bar
                    dataKey="missing_percent"
                    name="Missing %"
                    fill="#168c80"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <details>
              <summary>Accessible data table</summary>
              <table>
                <thead>
                  <tr>
                    <th>Category</th>
                    <th>Missing %</th>
                  </tr>
                </thead>
                <tbody>
                  {data.categories.map((c) => (
                    <tr key={c.name}>
                      <td>{c.name}</td>
                      <td>{c.missing_percent}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </section>
          <section className="card form-card">
            <h2>Findings to review</h2>
            {data.issues.map((issue) => (
              <div className="quality-issue" key={issue.title}>
                <span
                  className={`badge ${issue.severity === "warning" ? "partial" : "related"}`}
                >
                  {issue.severity}
                </span>
                <div>
                  <h3>{issue.title}</h3>
                  <p>
                    {issue.count} variables · {issue.action}
                  </p>
                </div>
                <Button
                  variant="outline"
                  onClick={() => select(issue.variables)}
                >
                  Select affected
                </Button>
              </div>
            ))}
            {!data.issues.length && (
              <p>No issues found by the implemented checks.</p>
            )}
            <Notice>{data.method}</Notice>
          </section>
        </>
      ) : (
        <p role="status">Calculating quality overview…</p>
      )}
    </>
  );
}
interface Codebook {
  id: string;
  source: string;
  entries: {
    name: string;
    label: string;
    status: string;
    matches: string[];
    confirmed_variable?: string;
  }[];
}
function Codebooks() {
  const { datasetId } = useWorkspace();
  const client = useQueryClient();
  const [message, setMessage] = useState("");
  const { data: books = [] } = useQuery({
    queryKey: ["codebooks", datasetId],
    queryFn: () => api<Codebook[]>("/codebooks?dataset_id=" + datasetId),
  });
  async function upload(file: File) {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("dataset_id", datasetId);
    try {
      const r = await fetch("/api/codebooks/upload", {
        method: "POST",
        body: fd,
      });
      const data = await r.json();
      if (!r.ok)
        throw new Error(data.error?.message || "Could not read dictionary.");
      setMessage("Dictionary uploaded. Review and confirm each mapping.");
      client.invalidateQueries({ queryKey: ["codebooks"] });
    } catch (e) {
      setMessage((e as Error).message);
    }
  }
  return (
    <>
      <section className="card form-card">
        <BookOpen size={26} />
        <h2>Bring the official definitions</h2>
        <p>
          Upload a CSV or XLSX dictionary with <code>name</code> and{" "}
          <code>label</code> headers. Optional columns: description, category,
          wave, respondent, source.
        </p>
        <label className="button primary file-label">
          <Upload size={15} /> Upload dictionary
          <input
            hidden
            type="file"
            accept=".csv,.xlsx"
            onChange={(e) => {
              if (e.target.files?.[0]) upload(e.target.files[0]);
            }}
          />
        </label>
        <Notice>
          Dictionary text is treated as untrusted data. A matching name does not
          automatically establish an official definition; confirm the mapping.
          PDF/Word codebook structure extraction and value-label rule import are
          pending.
        </Notice>
        {message && <Notice>{message}</Notice>}
      </section>
      {books.map((book) => (
        <section className="card form-card" key={book.id}>
          <h2>{book.source}</h2>
          {book.entries.map((entry, index) => (
            <div className="codebook-row" key={index}>
              <div>
                <strong>{entry.name}</strong>
                <p>{entry.label}</p>
                <span className="badge related">{entry.status}</span>
              </div>
              {entry.status !== "confirmed" &&
                entry.matches.map((id) => (
                  <Button
                    key={id}
                    variant="outline"
                    onClick={async () => {
                      try {
                        await api("/codebooks/map", {
                          codebook_id: book.id,
                          entry_index: index,
                          variable_id: id,
                          confirmed: true,
                        });
                        client.invalidateQueries();
                      } catch (e) {
                        setMessage((e as Error).message);
                      }
                    }}
                  >
                    Confirm column {Number(id.split(":c")[1]) + 1}
                  </Button>
                ))}
            </div>
          ))}
        </section>
      ))}
    </>
  );
}
function Builder() {
  const { datasetId, selected } = useWorkspace();
  const client = useQueryClient();
  const [name, setName] = useState(""),
    [operation, setOperation] = useState("mean"),
    [mapping, setMapping] = useState('{"2":1,"1":0,"3":0}'),
    [source, setSource] = useState(""),
    [min, setMin] = useState(0),
    [max, setMax] = useState(10),
    [preview, setPreview] = useState<Json | null>(null),
    [fingerprint, setFingerprint] = useState(""),
    [error, setError] = useState("");
  const { data: history = [] } = useQuery({
    queryKey: ["derived", datasetId],
    queryFn: () => api<Json[]>("/derived?dataset_id=" + datasetId),
  });
  function spec() {
    return {
      dataset_id: datasetId,
      name,
      sources: selected,
      operation,
      mapping: operation === "recode" ? JSON.parse(mapping) : {},
      minimum: min,
      maximum: max,
      coding_source: source,
    };
  }
  async function run(create = false) {
    setError("");
    try {
      const body = spec();
      if (create && JSON.stringify(body) !== fingerprint)
        throw new Error(
          "The specification changed. Preview again before creating.",
        );
      const result = await api<Json>(
        "/derived/" + (create ? "create" : "preview"),
        { ...body, confirmed: create },
      );
      if (create) {
        setPreview(null);
        client.invalidateQueries({ queryKey: ["derived"] });
        setError(
          "Derived variable saved separately with provenance. Original data is unchanged.",
        );
      } else {
        setPreview(result);
        setFingerprint(JSON.stringify(body));
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <>
      <section className="card form-card">
        <h2>A safe, reproducible transformation</h2>
        <p>
          {selected.length} source variables selected. Use Smart Search to
          select the required sources. Each operation requires complete source
          data for a row.
        </p>
        <div className="form-grid">
          <label>
            New variable name
            <input value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label>
            Operation
            <select
              value={operation}
              onChange={(e) => setOperation(e.target.value)}
            >
              {[
                "mean",
                "sum",
                "recode",
                "reverse",
                "add",
                "subtract",
                "multiply",
                "divide",
              ].map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </label>
          <label className="full">
            Verified coding/scoring source
            <input
              value={source}
              onChange={(e) => setSource(e.target.value)}
              placeholder="Document, page, scoring rule and your verification notes"
            />
          </label>
          {operation === "recode" && (
            <label className="full">
              Explicit mapping (unmapped values become missing)
              <textarea
                value={mapping}
                onChange={(e) => setMapping(e.target.value)}
              />
            </label>
          )}
          {operation === "reverse" && (
            <>
              <label>
                Verified minimum
                <input
                  type="number"
                  value={min}
                  onChange={(e) => setMin(Number(e.target.value))}
                />
              </label>
              <label>
                Verified maximum
                <input
                  type="number"
                  value={max}
                  onChange={(e) => setMax(Number(e.target.value))}
                />
              </label>
            </>
          )}
        </div>
        <Button disabled={!name || !selected.length} onClick={() => run()}>
          Validate & preview distribution
        </Button>
        {error && <Notice>{error}</Notice>}
        {preview && (
          <>
            <JsonReport data={preview} name="derived-preview" />
            <label className="check-label">
              <input type="checkbox" id="derived-confirm" required /> I verified
              source coding and reviewed the output distribution.
            </label>
            <Button
              disabled={!source.trim()}
              onClick={() => {
                if (
                  (
                    document.getElementById(
                      "derived-confirm",
                    ) as HTMLInputElement
                  ).checked
                )
                  run(true);
                else setError("Confirm the reviewed preview before creating.");
              }}
            >
              Confirm & create derived variable
            </Button>
          </>
        )}
        <Notice>
          No arbitrary code is executed. Advanced IF/ELSE trees and logical
          condition composition are pending. Created outputs are stored
          separately; they are not silently added to the original dataset index.
        </Notice>
      </section>
      {history.length > 0 && (
        <section className="card form-card">
          <h2>Transformation history</h2>
          {history.map((h, i) => (
            <JsonReport key={i} data={h} name="derived-provenance" />
          ))}
        </section>
      )}
    </>
  );
}
function SampleSize() {
  const { datasetId, selected } = useWorkspace();
  const [result, setResult] = useState<{
      complete_case: number;
      at_least_one: number;
      total_rows: number;
      unit: string;
      variables: { id: string; name: string; non_missing: number }[];
      pairwise: number[][];
      missing_combinations: Record<string, number>;
      method: string;
    } | null>(null),
    [error, setError] = useState("");
  return (
    <>
      <section className="card form-card">
        <h2>How many records can you use together?</h2>
        <p>
          Select up to 100 variables in Smart Search, then calculate their
          actual overlap.
        </p>
        <div className="button-row">
          <span className="badge related">
            {selected.length} variables selected
          </span>
          <Button
            disabled={!selected.length || selected.length > 100}
            onClick={async () => {
              try {
                setResult(
                  await api("/sample-size", {
                    dataset_id: datasetId,
                    variable_ids: selected,
                  }),
                );
                setError("");
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            Calculate sample overlap
          </Button>
        </div>
        <Notice>
          These are row counts, not unique participant counts. Cross-dataset
          identifier matching and longitudinal participant retention are
          pending; no automatic joins are performed.
        </Notice>
        {error && <Notice type="error">{error}</Notice>}
      </section>
      {result && (
        <>
          <div className="stats-grid">
            <div className="stat-card">
              <span>Complete cases</span>
              <strong>{number(result.complete_case)}</strong>
              <small>Data for every selected variable</small>
            </div>
            <div className="stat-card">
              <span>At least one variable</span>
              <strong>{number(result.at_least_one)}</strong>
            </div>
            <div className="stat-card">
              <span>Total rows</span>
              <strong>{number(result.total_rows)}</strong>
            </div>
          </div>
          <section className="card form-card">
            <h2>Pairwise non-missing overlap</h2>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Variable</th>
                    {result.variables.map((v) => (
                      <th key={v.id}>{v.name}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.variables.map((v, i) => (
                    <tr key={v.id}>
                      <th>{v.name}</th>
                      {result.pairwise[i].map((n, j) => (
                        <td key={j}>{n}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <JsonReport data={result} name="sample-size" />
          </section>
        </>
      )}
    </>
  );
}
function Compare() {
  const { data: datasets = [] } = useQuery({
    queryKey: ["datasets"],
    queryFn: () => api<Dataset[]>("/datasets"),
  });
  const [ids, setIds] = useState<string[]>([]),
    [result, setResult] = useState<Json | null>(null),
    [error, setError] = useState("");
  return (
    <section className="card form-card">
      <h2>Choose dataset versions</h2>
      <p>
        The first selected dataset is the baseline. Compare exact-name metadata
        across up to five datasets.
      </p>
      {datasets
        .filter((d) => d.status === "ready")
        .map((d) => (
          <label className="check-label dataset-choice" key={d.id}>
            <input
              type="checkbox"
              checked={ids.includes(d.id)}
              onChange={() =>
                setIds(
                  ids.includes(d.id)
                    ? ids.filter((id) => id !== d.id)
                    : [...ids, d.id],
                )
              }
            />
            {d.name}
            <span>
              {number(d.rows)} rows · {number(d.columns)} columns{" "}
              {ids[0] === d.id ? "· Baseline" : ""}
            </span>
          </label>
        ))}
      <Button
        disabled={ids.length < 2 || ids.length > 5}
        onClick={async () => {
          try {
            setResult(await api("/compare", { dataset_ids: ids }));
            setError("");
          } catch (e) {
            setError((e as Error).message);
          }
        }}
      >
        Compare datasets
      </Button>
      {error && <Notice type="error">{error}</Notice>}
      {result && <JsonReport data={result} name="comparison" />}
    </section>
  );
}
function Settings() {
  const { data, error } = useQuery({
    queryKey: ["settings"],
    queryFn: () =>
      api<{
        max_upload_mb: number;
        ai_mode: string;
        external_calls: boolean;
        missing_tokens: string[];
        retention: string;
        sample_values: string;
        optional_unavailable: string[];
      }>("/settings"),
  });
  return (
    <>
      <section className="card form-card">
        <span className="empty-icon">
          <ShieldCheck size={26} />
        </span>
        <h2>Local by default. Transparent by design.</h2>
        <p>
          DataLens uses your machine for storage, indexing and calculations. No
          analytics, cloud synchronization, or external model calls are enabled.
        </p>
        {error && <Notice type="error">{error.message}</Notice>}
        {data && (
          <dl className="settings-list">
            {Object.entries({
              "AI mode": data.ai_mode,
              "External requests": data.external_calls ? "Enabled" : "Disabled",
              "Maximum upload": data.max_upload_mb + " MB",
              "Data retention": data.retention,
              "Value previews": data.sample_values,
              "Default missing tokens": JSON.stringify(data.missing_tokens),
            }).map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        )}
        <Notice>
          Configure upload limits, allowed origins, data location and an
          optional API token in your local environment. Restart services after
          changing configuration.
        </Notice>
      </section>
      <section className="card form-card">
        <h2>Optional capabilities not enabled</h2>
        <p>{data?.optional_unavailable.join(" · ")}</p>
        <p>
          Public deployment, authentication for multiple users, and formal
          regulatory compliance are outside this local release. Do not expose
          the backend to a public network.
        </p>
      </section>
    </>
  );
}
