"use client";
import {
  ArrowUpRight,
  Database,
  Layers3,
  Search,
  UploadCloud,
} from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  api,
  Dataset,
  Variable,
  SearchResult,
  Category,
  number,
  saveBlob,
} from "@/lib/api";
import { useWorkspace } from "@/lib/store";
import { Button } from "./ui/button";
import { VariableTable } from "./variable-table";
import { BrowserWorkspace } from "./browser-workspace";

type Master = {
  status: string;
  dataset: Dataset | null;
  last_indexed?: string;
  error?: string;
};
export const statusLabel = (p: Variable) =>
  p.total === 0 ? "○ No Records" : p.empty ? "○ All NA" : "✓ With Data";
async function uploadFile(file: File, sheet = "") {
  const form = new FormData();
  form.append("file", file);
  if (sheet) form.append("sheet", sheet);
  const response = await fetch("/api/datasets/upload", {
    method: "POST",
    body: form,
  });
  const text = await response.text();
  let data: { error?: { message?: string }; detail?: string } = {};
  try { data = JSON.parse(text); } catch { /* Vercel can return plain text or HTML for request-limit errors. */ }
  if (!response.ok) {
    const messages: Record<number, string> = {
      403: "Uploads are disabled in Public Demo Mode. Use Private Browser Workspace.",
      413: "This file exceeded the deployment request limit. Use Private Browser Workspace.",
      500: "The server failed while handling the upload.",
      503: "The upload service is temporarily unavailable. Please retry shortly.",
    };
    throw new Error(data.error?.message || data.detail || messages[response.status] || `Upload failed (${response.status}).`);
  }
  if (!data || typeof data !== "object") throw new Error("The upload service returned an invalid response.");
  return data as Dataset;
}
export function MasterHome() {
  const client = useQueryClient();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [guide, setGuide] = useState(true);
  const { data: master, error } = useQuery({
    queryKey: ["master"],
    queryFn: () => api<Master>("/master"),
    refetchInterval: 2000,
  });
  const { data: health } = useQuery({
    queryKey: ["health"],
    queryFn: () => fetch("/health").then(async (response) => {
      const text = await response.text();
      try { return JSON.parse(text) as { mode?: string }; } catch { return {}; }
    }),
    staleTime: 60_000,
  });
  const publicDemo = health?.mode === "demo";
  const { data: sum } = useQuery({
    queryKey: ["master-summary", master?.dataset?.id, master?.last_indexed],
    queryFn: () => api<Dataset>(`/datasets/${master!.dataset!.id}/summary`),
    enabled: master?.status === "ready",
  });
  const { data: categories = [] } = useQuery({
    queryKey: ["categories", master?.dataset?.id],
    queryFn: () =>
      api<Category[]>(`/datasets/${master!.dataset!.id}/categories`),
    enabled: master?.status === "ready",
  });
  const [pending, setPending] = useState("");
  const [message, setMessage] = useState("");
  const [path, setPath] = useState("data/master/TDS_wide.csv");
  const { data: job } = useQuery({
    queryKey: ["setup-job", pending],
    queryFn: () => api<Dataset>(`/datasets/${pending}`),
    enabled: !!pending,
    refetchInterval: 1000,
  });
  async function configure(body: object) {
    try {
      await api("/master/configure", {
        ...body,
        confirm_replace: !!master?.dataset,
      });
      setPending("");
      client.invalidateQueries({ queryKey: ["master"] });
    } catch (e) {
      setMessage((e as Error).message);
    }
  }
  return (
    <>
      <section
        className="overview-search"
        aria-label="Search the master dataset"
      >
        <form
          className="search-box"
          onSubmit={(e) => {
            e.preventDefault();
            router.push("/search?q=" + encodeURIComponent(query.trim()));
          }}
        >
          <Search size={21} />
          <input
            aria-label="Search the master dataset"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Teacher Demographics, Door Opening, CBCL, Father..."
            disabled={master?.status !== "ready"}
          />
          <Button type="submit" disabled={master?.status !== "ready"}>
            Search
          </Button>
        </form>
        {categories.length > 0 && (
          <div className="suggestions light">
            <span>Try a topic</span>
            {categories.slice(0, 3).map((c) => (
              <Link
                key={c.name}
                href={"/search?q=" + encodeURIComponent(c.name)}
              >
                {c.name}
              </Link>
            ))}
          </div>
        )}
      </section>
      <BrowserWorkspace />
      <section className="card form-card master-overview">
        <h2>
          <Database size={18} /> Master dataset overview
        </h2>
        <p className="dataset-filename">
          {master?.dataset?.filename || "TDS_wide.csv"}
        </p>
        <p className="dataset-state" role="status">
          {master ? `Status: ${master.status}` : "Checking master dataset…"}
          {master?.dataset && master.status !== "ready"
            ? ` · ${master.dataset.progress}%`
            : ""}
        </p>
        {master?.last_indexed && (
          <p>Last indexed: {new Date(master.last_indexed).toLocaleString()}</p>
        )}
        {(error || master?.error || master?.dataset?.error || message) && (
          <p role="alert">
            {error?.message ||
              master?.error ||
              master?.dataset?.error ||
              message}
          </p>
        )}
        {master?.status === "ready" && (
          <>
            <div className="stats-grid metric-strip">
              {[
                ["Total records", sum?.rows],
                ["Total variables", sum?.columns],
                ["With Data", sum?.with_data],
                ["All NA", sum?.empty],
                ["Categories", sum?.categories],
              ].map(([label, value]) => (
                <div className="stat-card" key={label}>
                  <span>{label}</span>
                  <strong>{number(value as number | undefined)}</strong>
                </div>
              ))}
            </div>
          </>
        )}
        <details id="master-settings" open={master?.status === "missing"}>
          <summary>
            {master?.dataset
              ? "Master settings"
              : "Set up your master dataset once"}
          </summary>
          <p>
            Select your authorized master CSV. It stays local and is remembered
            across restarts.
          </p>
          {!publicDemo && <label>
            Upload a copy to the local FastAPI service
            <input type="file" accept=".csv" onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              if (master?.dataset && !confirm("Replace the current reference master with this file?")) return;
              try { const d = await uploadFile(file); setPending(d.id); }
              catch (e) { setMessage((e as Error).message); }
            }} />
          </label>}
          {publicDemo && <p>Public Demo Mode keeps the verified synthetic master. Use Private Browser Workspace above for an authorized file. Raw records never leave this browser.</p>}
          {job && (
            <p role="status">
              {job.filename}: {job.status} · {job.progress}% {job.error}
            </p>
          )}
          {job?.status === "ready" && (
            <Button onClick={() => configure({ dataset_id: job.id })}>
              Use this file as the master
            </Button>
          )}
          <label>
            Or use an existing CSV inside this project
            <input value={path} onChange={(e) => setPath(e.target.value)} />
          </label>
          <Button
            onClick={() => {
              if (
                !master?.dataset ||
                confirm("Replace the reference master with this CSV?")
              )
                configure({ path });
            }}
          >
            Use local CSV
          </Button>
          {master?.dataset && (
            <>
              <Button
                variant="outline"
                onClick={async () => {
                  try {
                    await api("/master/reindex", {});
                    client.invalidateQueries({ queryKey: ["master"] });
                  } catch (e) {
                    setMessage((e as Error).message);
                  }
                }}
              >
                Reindex master
              </Button>
              <p>
                Applied missing tokens:{" "}
                {JSON.stringify(master.dataset.missing_rules)}
              </p>
              <Button
                variant="outline"
                onClick={async () => {
                  const input = prompt(
                    "Additional missing tokens, separated by commas. Zero is preserved unless you explicitly enter 0.",
                  );
                  if (input === null) return;
                  try {
                    await api("/master/reindex", {
                      missing_tokens: input
                        .split(",")
                        .map((x) => x.trim())
                        .filter(Boolean),
                    });
                    client.invalidateQueries({ queryKey: ["master"] });
                  } catch (e) {
                    setMessage((e as Error).message);
                  }
                }}
              >
                Change missing-value rules and reindex
              </Button>
            </>
          )}
        </details>
      </section>
      {master?.status === "ready" && (
        <div className="overview-actions">
          <Link href="/categories">
            <Layers3 size={22} />
            <span>
              <strong>Browse all categories</strong>
              <small>Explore variables by topic and assessment age.</small>
            </span>
            <ArrowUpRight size={17} />
          </Link>
          <Link href="/compare">
            <UploadCloud size={22} />
            <span>
              <strong>Compare another file</strong>
              <small>
                Check a dataset or variable list against your master.
              </small>
            </span>
            <ArrowUpRight size={17} />
          </Link>
        </div>
      )}
      <section id="guide" className="card form-card guide-panel">
        <div className="split">
          <h2>Quick guide</h2>
          <button
            className="button ghost"
            aria-expanded={guide}
            onClick={() => setGuide(!guide)}
          >
            {guide ? "Dismiss" : "Show guide"}
          </button>
        </div>
        {guide && (
          <>
            <ol>
              <li>Explore the default TDS dataset.</li>
              <li>Search for a topic or browse categories.</li>
              <li>Upload another file to verify its variables.</li>
              <li>Review available and missing values.</li>
              <li>Export the results.</li>
            </ol>
            <p>
              Having data does not establish scientific validity. Categories and
              ages are inferred unless supported by a codebook.
            </p>
          </>
        )}
      </section>
    </>
  );
}
type Structure = {
  sheets: string[];
  sheet: string;
  columns: { id: string; name: string; position: number }[];
  suggested: string;
  list_column: string | null;
  needs_confirmation: boolean;
};
type Row = {
  requested: string;
  match_type: string;
  present: boolean;
  matches: Variable[];
  suggestions: Variable[];
  uploaded: Variable | null;
  category: string;
  wave: string | null;
  explanation: string;
};
type Report = {
  id: string;
  filename: string;
  master: string;
  total: number;
  exact: number;
  not_found: number;
  similar: number;
  with_data: number;
  empty: number;
  results: Row[];
};
function ComparisonCounts({ variable }: { variable: Variable | null }) {
  if (!variable)
    return <p>Not applicable. This file contains variable names.</p>;
  return (
    <dl className="detail-grid">
      <div>
        <dt>Total records</dt>
        <dd>{number(variable.total)}</dd>
      </div>
      <div>
        <dt>Available values</dt>
        <dd>{number(variable.non_missing)}</dd>
      </div>
      <div>
        <dt>Missing values</dt>
        <dd>{number(variable.missing)}</dd>
      </div>
      <div>
        <dt>Missing percentage</dt>
        <dd>
          {variable.total ? variable.missing_percent + "%" : "No records"}
        </dd>
      </div>
    </dl>
  );
}
export function UploadCompare() {
  const { select, selected } = useWorkspace();
  const [id, setId] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [sheet, setSheet] = useState("");
  const [names, setNames] = useState("");
  const [structure, setStructure] = useState<Structure | null>(null);
  const [mode, setMode] = useState("dataset");
  const [column, setColumn] = useState("");
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("all");
  const [page, setPage] = useState(0);
  const { data: master } = useQuery({
    queryKey: ["master"],
    queryFn: () => api<Master>("/master"),
  });
  const { data: health } = useQuery({
    queryKey: ["health"],
    queryFn: () => fetch("/health").then((response) => response.json().catch(() => ({}))),
    staleTime: 60_000,
  });
  const publicDemo = health?.mode === "demo";
  const { data: job } = useQuery({
    queryKey: ["comparison-job", id],
    queryFn: async () => {
      const d = await api<Dataset>(`/datasets/${id}`);
      if (["ready", "failed"].includes(d.status) && !structure) {
        const s = await api<Structure>(`/datasets/${id}/structure`);
        setStructure(s);
        setMode(s.suggested);
        setColumn(s.list_column || s.columns[0]?.id || "");
        if (!s.needs_confirmation)
          await compare({ dataset_id: id, interpretation: "dataset" });
      }
      return d;
    },
    enabled: !!id,
    refetchInterval: structure ? false : 1500,
  });
  async function compare(body: object) {
    setBusy(true);
    setError("");
    try {
      setReport(await api<Report>("/master/compare", body));
      setPage(0);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function upload(f: File, worksheet = "") {
    setBusy(true);
    setError("");
    setStructure(null);
    setReport(null);
    try {
      setId((await uploadFile(f, worksheet)).id);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const rows =
    report?.results.filter(
      (r) =>
        filter === "all" ||
        (filter === "present" && r.present) ||
        (filter === "exact" && r.match_type === "exact") ||
        (filter === "absent" && !r.present) ||
        (filter === "similar" && r.suggestions.length > 0) ||
        (filter === "data" && r.matches.some((p) => p.non_missing > 0)) ||
        (filter === "empty" && r.matches.some((p) => p.empty)),
    ) || [];
  return (
    <>
      <section className="card form-card">
        <h2>Master dataset: {master?.dataset?.filename || "TDS_wide.csv"}</h2>
        <p>{publicDemo ? "Public Demo Mode keeps raw files out of the server. Use Private Browser Workspace on Home for local analysis." : "Upload another file to check its variables. Your master stays unchanged."}</p>
        {!publicDemo && <label
          className="drop-zone"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files[0];
            if (f && !busy && master?.status === "ready") {
              setFile(f);
              setSheet("");
              void upload(f);
            }
          }}
        >
          <UploadCloud aria-hidden="true" size={26} />
          <strong>Drop a file or browse</strong>
          <small>CSV, TSV, Excel, SPSS and Parquet</small>
          <input
            type="file"
            aria-label="Comparison dataset"
            accept=".csv,.tsv,.xlsx,.xls,.sav,.zsav,.parquet"
            disabled={busy || master?.status !== "ready"}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                setFile(f);
                setSheet("");
                upload(f);
              }
            }}
          />
        </label>}
        {file && (
          <div className="split">
            <span>
              {file.name} · {number(Math.ceil(file.size / 1024))} KB
            </span>
            <Button
              variant="ghost"
              disabled={busy}
              onClick={() => {
                setFile(null);
                setId("");
                setReport(null);
                setStructure(null);
                setError("");
              }}
            >
              Remove file
            </Button>
          </div>
        )}
        {job && (
          <p role="status">
            {job.filename}: {job.status} · {job.progress}% {job.error}
          </p>
        )}
        {structure && (
          <>
            {structure.sheets.length > 0 && (
              <label>
                Worksheet
                <select
                  value={sheet || structure.sheet || ""}
                  onChange={(e) => {
                    setSheet(e.target.value);
                    if (file) upload(file, e.target.value);
                  }}
                >
                  {structure.sheets.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
            )}
            <details open={structure.needs_confirmation}>
              <summary>How should we read this file?</summary>
              <p>
                Header preview:{" "}
                {structure.columns
                  .slice(0, 8)
                  .map((c) => c.name)
                  .join(", ")}
                . {structure.columns.length} columns. Choose a name column for
                dictionaries so descriptions are not compared as variables.
              </p>
              <label>
                File contents
                <select value={mode} onChange={(e) => setMode(e.target.value)}>
                  <option value="dataset">
                    Participant dataset — compare column headers
                  </option>
                  <option value="list">Variable list or data dictionary</option>
                </select>
              </label>
              {mode === "list" && (
                <label>
                  Column containing variable names
                  <select
                    value={column}
                    onChange={(e) => setColumn(e.target.value)}
                  >
                    {structure.columns.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} (column {c.position})
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <Button
                disabled={busy || !structure.columns.length}
                onClick={() =>
                  compare({
                    dataset_id: id,
                    interpretation: mode,
                    column_id: column,
                  })
                }
              >
                Confirm and compare
              </Button>
            </details>
          </>
        )}
        <details>
          <summary>Or paste variable names</summary>
          <label>
            One exact name per line
            <textarea
              rows={6}
              value={names}
              onChange={(e) => setNames(e.target.value)}
            />
          </label>
          <Button
            disabled={!names.trim() || busy || master?.status !== "ready"}
            onClick={() => compare({ names })}
          >
            Check names against TDS
          </Button>
        </details>
        {busy && <p role="status">Processing comparison…</p>}
        {error && <p role="alert">{error}</p>}
      </section>
      {report && (
        <section className="card form-card">
          <h2>
            {report.filename} compared with {report.master}
          </h2>
          <p>
            We checked {report.total} requested variables.{" "}
            {report.total - report.not_found} were found in the master dataset
            and {report.not_found} were not found.
          </p>
          <div className="stats-grid metric-strip">
            {[
              ["Uploaded variables", report.total],
              ["Found in TDS", report.total - report.not_found],
              ["Not found", report.not_found],
              ["With data", report.with_data],
              ["All NA", report.empty],
            ].map(([label, value]) => (
              <div className="stat-card" key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <p>
            With data and All NA count variables found in TDS. NA means a value
            is missing or was not recorded. {report.similar} requests have
            similar names to review.
          </p>
          <div className="button-row">
            <label>
              Show
              <select
                value={filter}
                onChange={(e) => {
                  setFilter(e.target.value);
                  setPage(0);
                }}
              >
                {[
                  ["all", "All"],
                  ["present", "Present in TDS"],
                  ["exact", "Exact matches"],
                  ["absent", "Not Present"],
                  ["data", "Present With Data"],
                  ["empty", "Present But All NA"],
                  ["similar", "Similar Variables"],
                ].map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <Button
              onClick={() =>
                select([
                  ...new Set([
                    ...selected,
                    ...rows.flatMap((r) => r.matches.map((p) => p.id)),
                  ]),
                ])
              }
            >
              Select matching master variables
            </Button>
            {["csv", "xlsx"].map((f) => (
              <Button
                key={f}
                onClick={async () => {
                  try {
                    const r = await fetch(
                      `/api/master/comparison/${report.id}/export?format=${f}`,
                    );
                    if (!r.ok) throw new Error("Export failed");
                    saveBlob(await r.blob(), `comparison.${f}`);
                  } catch (e) {
                    setError((e as Error).message);
                  }
                }}
              >
                Export {f.toUpperCase()}
              </Button>
            ))}
          </div>
          <details>
            <summary>Categories and assessment ages</summary>
            {[...new Set(report.results.map((r) => r.category))].map((c) => {
              const group = report.results.filter((r) => r.category === c);
              return (
                <details key={c}>
                  <summary>
                    {c} · {group.length} requested ·{" "}
                    {group.filter((r) => r.present).length} present ·{" "}
                    {group.filter((r) => !r.present).length} not present ·{" "}
                    {
                      group.filter((r) =>
                        r.matches.some((p) => p.non_missing > 0),
                      ).length
                    }{" "}
                    with data ·{" "}
                    {group.filter((r) => r.matches.some((p) => p.empty)).length}{" "}
                    All NA
                  </summary>
                  {[
                    ...new Set(
                      group.map((r) => r.wave || "Age not identified"),
                    ),
                  ].map((w) => (
                    <p key={w}>
                      {w}:{" "}
                      {group
                        .filter((r) => (r.wave || "Age not identified") === w)
                        .map((r) => r.requested)
                        .join(", ")}
                    </p>
                  ))}
                </details>
              );
            })}
          </details>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "Uploaded Variable Name",
                    "Present in TDS?",
                    "TDS Available Values",
                    "TDS Missing Values",
                    "TDS Data Status",
                    "View Details",
                  ].map((h) => (
                    <th key={h}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.slice(page * 100, page * 100 + 100).map((r, i) => (
                  <tr key={i}>
                    <td>{r.requested}</td>
                    <td>{r.present ? `✓ ${r.match_type}` : "✕ Not Found"}</td>
                    <td>
                      {r.matches.map((p) => p.non_missing).join(" / ") || "—"}
                    </td>
                    <td>
                      {r.matches.map((p) => p.missing).join(" / ") || "—"}
                    </td>
                    <td>
                      {r.matches.map(statusLabel).join(" / ") ||
                        (r.suggestions.length
                          ? "≈ Similar Variable"
                          : "✕ Not Found")}
                    </td>
                    <td>
                      <Dialog.Root>
                        <Dialog.Trigger asChild>
                          <Button
                            variant="outline"
                            size="sm"
                            aria-label={`Details for ${r.requested}`}
                          >
                            Details
                          </Button>
                        </Dialog.Trigger>
                        <Dialog.Portal>
                          <Dialog.Overlay className="dialog-overlay" />
                          <Dialog.Content className="export-dialog comparison-dialog card form-card">
                            <Dialog.Title>{r.requested}</Dialog.Title>
                            <Dialog.Description>
                              {r.explanation}
                            </Dialog.Description>
                            <div className="comparison-columns">
                              <section>
                                <h3>{report.master}</h3>
                                {!r.matches.length && <p>Not found</p>}
                                {r.matches.map((p) => (
                                  <div key={p.id}>
                                    <strong>{p.name}</strong>
                                    <p>
                                      {p.category} ·{" "}
                                      {p.wave || "Age unidentified"}
                                    </p>
                                    <ComparisonCounts variable={p} />
                                  </div>
                                ))}
                              </section>
                              <section>
                                <h3>{report.filename}</h3>
                                <ComparisonCounts variable={r.uploaded} />
                              </section>
                            </div>
                            {r.suggestions.length > 0 && (
                              <p>
                                Similar names to review:{" "}
                                {r.suggestions.map((p) => p.name).join(", ")}
                              </p>
                            )}
                            <Dialog.Close asChild>
                              <Button variant="outline">Close details</Button>
                            </Dialog.Close>
                          </Dialog.Content>
                        </Dialog.Portal>
                      </Dialog.Root>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="button-row">
            <Button disabled={!page} onClick={() => setPage(page - 1)}>
              Previous
            </Button>
            <span>
              {rows.length} results · page {page + 1}
            </span>
            <Button
              disabled={(page + 1) * 100 >= rows.length}
              onClick={() => setPage(page + 1)}
            >
              Next
            </Button>
          </div>
        </section>
      )}
    </>
  );
}
export function CategoryBrowser() {
  const { datasetId, select } = useWorkspace();
  const [query, setQuery] = useState("");
  const [dataOnly, setDataOnly] = useState(false);
  const [category, setCategory] = useState("");
  const [wave, setWave] = useState("");
  const [respondent, setRespondent] = useState("");
  const [offset, setOffset] = useState(0);
  const { data: cats = [] } = useQuery({
    queryKey: ["categories", datasetId],
    queryFn: () => api<Category[]>(`/datasets/${datasetId}/categories`),
  });
  const filters = {
    category,
    wave,
    respondent,
    ...(dataOnly ? { availability: "with_data" } : {}),
  };
  const { data: result } = useQuery({
    queryKey: ["browse", datasetId, filters, offset],
    queryFn: () =>
      api<SearchResult>("/search", {
        dataset_id: datasetId,
        filters,
        offset,
        limit: 100,
      }),
    enabled: !!category,
  });
  const { data: groups } = useQuery({
    queryKey: ["browse-groups", datasetId, category],
    queryFn: () =>
      api<{ waves: string[]; respondents: string[] }>(
        `/datasets/${datasetId}/groups?category=${encodeURIComponent(category)}`,
      ),
    enabled: !!category,
  });
  return (
    <>
      <p>
        Categories and assessment ages are inferred from names unless confirmed
        by a codebook. Every original column is included.
      </p>
      <label>
        Search categories
        <input value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      <label className="check-label">
        <input
          type="checkbox"
          checked={dataOnly}
          onChange={(e) => {
            setDataOnly(e.target.checked);
            setOffset(0);
          }}
        />
        Only categories with data
      </label>
      {cats
        .filter(
          (c) =>
            c.name.toLowerCase().includes(query.toLowerCase()) &&
            (!dataOnly || c.with_data > 0),
        )
        .map((c) => (
          <section className="card category-row" key={c.name}>
            <button
              aria-expanded={category === c.name}
              onClick={() => {
                setCategory(category === c.name ? "" : c.name);
                setWave("");
                setRespondent("");
                setOffset(0);
              }}
            >
              <Layers3 size={19} />
              <span>
                <strong>{c.name}</strong>
                <small>
                  {c.count} variables · {c.with_data} with data · {c.empty} all
                  NA
                </small>
                {!!c.waves?.length && <small>{c.waves.join(" · ")}</small>}
              </span>
              <progress
                aria-label="Share of variables with data"
                value={c.with_data}
                max={c.count || 1}
              />
            </button>
            {category === c.name && (
              <>
                <div className="button-row">
                  <label>
                    Assessment age
                    <select
                      value={wave}
                      onChange={(e) => {
                        setWave(e.target.value);
                        setOffset(0);
                      }}
                    >
                      <option value="">All detected ages</option>
                      {groups?.waves.map((w) => (
                        <option key={w}>{w}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Respondent
                    <select
                      value={respondent}
                      onChange={(e) => {
                        setRespondent(e.target.value);
                        setOffset(0);
                      }}
                    >
                      <option value="">All respondents</option>
                      {groups?.respondents.map((r) => (
                        <option key={r}>{r}</option>
                      ))}
                    </select>
                  </label>
                  <Button
                    onClick={async () => {
                      const r = await api<{ ids: string[] }>(
                        "/search/selection",
                        { dataset_id: datasetId, filters },
                      );
                      select(r.ids);
                    }}
                  >
                    Select this group
                  </Button>
                </div>
                <p>
                  {result?.total} variables · {result?.with_data} With Data ·{" "}
                  {result?.empty} All NA
                </p>
                {result && <VariableTable variables={result.items} />}
                <div className="button-row">
                  <Button
                    disabled={!offset}
                    onClick={() => setOffset(offset - 100)}
                  >
                    Previous
                  </Button>
                  <span>
                    {offset + 1}–{Math.min(offset + 100, result?.total || 0)} of{" "}
                    {result?.total}
                  </span>
                  <Button
                    disabled={offset + 100 >= (result?.total || 0)}
                    onClick={() => setOffset(offset + 100)}
                  >
                    Next
                  </Button>
                </div>
              </>
            )}
          </section>
        ))}
    </>
  );
}
