"use client";
import Link from "next/link";
import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Database,
  Download,
  FileSpreadsheet,
  FolderHeart,
  Info,
  Plus,
  Search,
  Upload,
  X,
} from "lucide-react";
import {
  api,
  Category,
  Collection,
  Dataset,
  download,
  number,
  SearchResult,
} from "@/lib/api";
import { useWorkspace } from "@/lib/store";
import { Button } from "./ui/button";
import { VariableTable } from "./variable-table";
import { MasterHome, UploadCompare, CategoryBrowser } from "./master-workflow";
import { ResearchTools } from "./research-tools";

const titles: Record<string, [string, string]> = {
  home: [
    "Find your research data.",
    "Search, explore and verify variables without manually checking thousands of spreadsheet columns.",
  ],
  datasets: [
    "My Datasets",
    "Your data, organized. Upload a file and let the exploration begin.",
  ],
  search: [
    "Find Variables",
    "Ask in your own words. Find the variables behind your research question.",
  ],
  categories: [
    "Explore your dataset",
    "Browse research variables organized by topic and assessment age.",
  ],
  assistant: [
    "Ask AI",
    "Evidence-backed discovery, powered by your local metadata.",
  ],
  verification: [
    "Variable Verification",
    "Know what exists, what is empty, and what still needs verification.",
  ],
  quality: [
    "Data Quality",
    "Understand completeness and potential issues before you analyze.",
  ],
  codebooks: [
    "Codebooks & Definitions",
    "Connect original variables to documented meanings.",
  ],
  "variable-builder": [
    "Derived Variable Builder",
    "Create reproducible transformations while preserving your source data.",
  ],
  "dataset-compare": [
    "Compare Dataset Versions",
    "Advanced metadata comparison across datasets.",
  ],
  compare: [
    "Check another file",
    "Upload a file to find which variables already exist in your master TDS dataset.",
  ],
  "sample-size": [
    "Sample Size Checker",
    "Calculate how many rows have data for your selected variables.",
  ],
  collections: [
    "My Collections",
    "Keep useful variable groups together for your next research step.",
  ],
  reports: [
    "Export Results",
    "Take the right variables and their evidence with you.",
  ],
  settings: [
    "Settings",
    "A transparent view of your local research environment.",
  ],
};
export function Workspace({ section }: { section: string }) {
  const { datasetId } = useWorkspace();
  const [upload, setUpload] = useState(false);
  const title = titles[section];
  const { data: health } = useQuery({
    queryKey: ["health"],
    queryFn: () => fetch("/health").then((response) => response.json().catch(() => ({}))),
    staleTime: 60_000,
  });
  const publicDemo = health?.mode === "demo";
  return (
    <>
      <div className="page-heading">
        <div>
          <h1>{title[0]}</h1>
          <p>{title[1]}</p>
        </div>
        {section === "datasets" && !publicDemo && (
          <Button onClick={() => setUpload(true)}>
            <Plus size={17} /> Upload dataset
          </Button>
        )}
      </div>
      {section === "home" ? (
        <MasterHome />
      ) : section === "datasets" ? (
        publicDemo ? <div className="card form-card"><h2>Public Demo Mode</h2><p>Uploads are disabled. Use the Private Browser Workspace on Home to analyze an authorized CSV without sending records to the server.</p></div> : <Datasets onUpload={() => setUpload(true)} />
      ) : section === "settings" ? (
        <ResearchTools section={section} />
      ) : !datasetId ? (
        <div className="card form-card">
          <h2>Set up TDS to begin</h2>
          <p>Your reference dataset is not ready yet.</p>
          <Link className="button primary" href="/">
            Open master setup
          </Link>
        </div>
      ) : section === "search" ? (
        <SmartSearch />
      ) : section === "categories" ? (
        <CategoryBrowser />
      ) : section === "compare" ? (
        <UploadCompare />
      ) : section === "collections" ? (
        <Collections />
      ) : section === "reports" ? (
        <Reports />
      ) : (
        <ResearchTools
          section={section === "dataset-compare" ? "compare" : section}
        />
      )}
      {!publicDemo && <UploadDialog open={upload} close={() => setUpload(false)} />}
    </>
  );
}
export function Notice({
  children,
  type = "info",
}: {
  children: React.ReactNode;
  type?: string;
}) {
  return (
    <div
      className={`notice ${type}`}
      role={type === "error" ? "alert" : "status"}
    >
      <Info size={17} />
      <span>{children}</span>
    </div>
  );
}
export function Empty({ onUpload }: { onUpload?: () => void }) {
  return (
    <div className="empty-state card">
      <div className="empty-icon">
        <Database size={30} />
      </div>
      <h2>A fresh start for your research</h2>
      <p>
        Upload a dataset to discover its variables, check availability,
        <br />
        and find exactly what you need. Your files stay on this machine.
      </p>
      {onUpload ? (
        <Button onClick={onUpload}>
          <Upload size={16} /> Upload your first dataset
        </Button>
      ) : (
        <Link href="/datasets" className="button primary">
          Go to datasets
        </Link>
      )}
      <small>CSV · TSV · Excel · SPSS · Parquet</small>
    </div>
  );
}
function Datasets({ onUpload }: { onUpload: () => void }) {
  const client = useQueryClient();
  const { setDataset, datasetId } = useWorkspace();
  const router = useRouter();
  const [message, setMessage] = useState("");
  const { data: datasets = [], error } = useQuery({
    queryKey: ["datasets"],
    queryFn: () => api<Dataset[]>("/datasets"),
    refetchInterval: 1500,
  });
  async function action(d: Dataset, kind: string) {
    try {
      if (kind === "delete") {
        if (
          !confirm(
            `Delete ${d.name}, its original file, derived data and saved work? This cannot be undone.`,
          )
        )
          return;
        await api("/datasets/" + d.id, undefined, "DELETE");
        if (datasetId === d.id) setDataset("");
      } else if (kind === "rename") {
        const name = prompt("Dataset display name", d.name);
        if (!name) return;
        await api("/datasets/" + d.id, { name }, "PATCH");
      } else await api("/datasets/" + d.id + "/" + kind, {}, "POST");
      await client.invalidateQueries();
    } catch (e) {
      setMessage((e as Error).message);
    }
  }
  return (
    <>
      {(message || error) && (
        <Notice type="error">{message || error?.message}</Notice>
      )}
      <div className="upload-banner" onDragOver={(e) => e.preventDefault()}>
        <span className="file-icon">
          <Upload size={25} />
        </span>
        <div>
          <h3>A new perspective starts with your data</h3>
          <p>
            CSV, TSV, XLSX, XLS, SAV, ZSAV, or Parquet · Maximum 100 MB by
            default
          </p>
        </div>
        <Button variant="outline" onClick={onUpload}>
          Browse files
        </Button>
      </div>
      {!datasets.length ? (
        <Empty onUpload={onUpload} />
      ) : (
        <div className="dataset-grid">
          {datasets.map((d) => (
            <section className="card dataset-tile" key={d.id}>
              <div className="split">
                <span className="file-icon">
                  <FileSpreadsheet size={25} />
                </span>
                <span
                  className={`badge ${d.status === "ready" ? "complete" : d.status === "failed" ? "missing" : "partial"}`}
                >
                  {d.status}
                </span>
              </div>
              <h2>{d.name}</h2>
              <p>{d.filename}</p>
              {d.status === "ready" ? (
                <div className="tile-stats">
                  <span>
                    <strong>{number(d.rows)}</strong>records
                  </span>
                  <span>
                    <strong>{number(d.columns)}</strong>variables
                  </span>
                  <span>
                    <strong>{number(d.empty)}</strong>empty columns
                  </span>
                </div>
              ) : (
                <>
                  <progress
                    value={d.progress}
                    max={100}
                    aria-label="Ingestion progress"
                  />
                  <p>{d.error || `${d.progress}% · Parsing and profiling`}</p>
                </>
              )}
              <div className="button-row">
                {d.status === "ready" && (
                  <>
                    <Button
                      onClick={() => {
                        setDataset(d.id);
                        router.push("/search");
                      }}
                    >
                      Explore <ArrowRight size={14} />
                    </Button>
                    <Button variant="ghost" onClick={() => action(d, "rename")}>
                      Rename
                    </Button>
                  </>
                )}
                {["processing", "queued"].includes(d.status) ? (
                  <Button variant="outline" onClick={() => action(d, "cancel")}>
                    Cancel
                  </Button>
                ) : (
                  <>
                    <Button variant="ghost" onClick={() => action(d, "delete")}>
                      Delete
                    </Button>
                    {d.status === "failed" && (
                      <Button onClick={() => action(d, "retry")}>Retry</Button>
                    )}
                  </>
                )}
              </div>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
function UploadDialog({ open, close }: { open: boolean; close: () => void }) {
  const [file, setFile] = useState<File | null>(null),
    [header, setHeader] = useState(1),
    [sheet, setSheet] = useState(""),
    [missing, setMissing] = useState(""),
    [delimiter, setDelimiter] = useState(""),
    [progress, setProgress] = useState<number | null>(null),
    [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const client = useQueryClient();
  const xhr = useRef<XMLHttpRequest | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (open) dialog.current?.showModal();
    else dialog.current?.close();
  }, [open]);
  function upload() {
    if (!file) return;
    setError("");
    setProgress(0);
    const form = new FormData();
    form.append("file", file);
    form.append("header_row", String(header));
    if (sheet) form.append("sheet", sheet);
    if (delimiter)
      form.append("delimiter", delimiter === "TAB" ? "\t" : delimiter);
    form.append(
      "missing_tokens",
      JSON.stringify(
        missing
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      ),
    );
    const request = new XMLHttpRequest();
    xhr.current = request;
    request.open("POST", "/api/datasets/upload");
    request.upload.onprogress = (e) => {
      if (e.lengthComputable)
        setProgress(Math.round((e.loaded / e.total) * 100));
    };
    request.onload = () => {
      setProgress(null);
      if (request.status < 300) {
        client.invalidateQueries({ queryKey: ["datasets"] });
        setFile(null);
        close();
      } else {
        try {
          setError(
            JSON.parse(request.responseText).error?.message ||
              "Upload failed. Check your options.",
          );
        } catch {
          setError("Upload failed. The local server may be unavailable.");
        }
      }
    };
    request.onerror = () => {
      setProgress(null);
      setError("Connection failed. Start the local backend and retry.");
    };
    request.send(form);
  }
  return (
    <dialog ref={dialog} className="upload-dialog" onCancel={close}>
      <div className="split">
        <h2>Upload a dataset</h2>
        <button
          className="icon-button"
          aria-label="Close upload"
          onClick={() => {
            xhr.current?.abort();
            setProgress(null);
            close();
          }}
        >
          <X size={20} />
        </button>
      </div>
      <p>Every original column is preserved. Processing happens locally.</p>
      <div
        className="dropzone"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          setFile(e.dataTransfer.files[0] || null);
        }}
      >
        <Upload size={30} />
        <strong>{file?.name || "Drop your dataset here"}</strong>
        <span>or choose a file from your computer</span>
        <Button variant="outline" onClick={() => input.current?.click()}>
          Browse files
        </Button>
        <input
          ref={input}
          hidden
          type="file"
          accept=".csv,.tsv,.xlsx,.xls,.sav,.zsav,.parquet"
          onChange={(e) => setFile(e.target.files?.[0] || null)}
        />
      </div>
      <div className="form-grid">
        <label>
          Header row
          <input
            type="number"
            min={1}
            value={header}
            onChange={(e) => setHeader(Number(e.target.value))}
          />
        </label>
        <label>
          Excel worksheet
          <input
            value={sheet}
            onChange={(e) => setSheet(e.target.value)}
            placeholder="Blank = first worksheet"
          />
        </label>
        <label>
          Delimiter
          <select
            value={delimiter}
            onChange={(e) => setDelimiter(e.target.value)}
          >
            <option value="">Detect automatically</option>
            <option value=",">Comma</option>
            <option value=";">Semicolon</option>
            <option value="TAB">Tab</option>
            <option value="|">Pipe</option>
          </select>
        </label>
        <label>
          Additional missing codes
          <input
            value={missing}
            onChange={(e) => setMissing(e.target.value)}
            placeholder="e.g. -999, -99 (optional)"
          />
        </label>
      </div>
      <Notice>
        Zero is valid data. Numeric missing codes are used only when you
        explicitly enter them.
      </Notice>
      {error && <Notice type="error">{error}</Notice>}
      {progress !== null && (
        <>
          <progress max={100} value={progress} />
          <p role="status">
            {progress}% uploaded · profiling continues in My Datasets
          </p>
        </>
      )}
      <div className="button-row end">
        <Button variant="outline" onClick={close} disabled={progress !== null}>
          Cancel
        </Button>
        <Button disabled={!file || progress !== null} onClick={upload}>
          <Upload size={16} /> Upload & index
        </Button>
      </div>
    </dialog>
  );
}
function SmartSearch() {
  const { datasetId, select } = useWorkspace();
  const [grouped, setGrouped] = useState(false);
  const groupPanel = useRef<HTMLDivElement>(null);
  function toggleGroups(open: boolean) {
    groupPanel.current?.querySelectorAll("details").forEach((detail) => {
      detail.open = open;
    });
  }
  const initialQuery =
    typeof window === "undefined"
      ? ""
      : new URLSearchParams(window.location.search).get("q") || "";
  const [query, setQuery] = useState(initialQuery),
    [submitted, setSubmitted] = useState(initialQuery),
    [filters, setFilters] = useState<Record<string, string>>({}),
    [offset, setOffset] = useState(0),
    [sort, setSort] = useState("relevance"),
    [error, setError] = useState("");
  const { data: cats = [] } = useQuery({
    queryKey: ["categories", datasetId],
    queryFn: () => api<Category[]>(`/datasets/${datasetId}/categories`),
  });
  const { data: sum } = useQuery({
    queryKey: ["summary", datasetId],
    queryFn: () => api<Dataset>(`/datasets/${datasetId}/summary`),
  });
  const body = {
    dataset_id: datasetId,
    query: submitted,
    filters,
    offset,
    limit: 100,
    sort,
  };
  const {
    data,
    isFetching,
    error: searchError,
  } = useQuery({
    queryKey: ["search", body],
    queryFn: () => api<SearchResult>("/search", body),
  });
  function filter(k: string, v: string) {
    setFilters({ ...filters, [k]: v });
    setOffset(0);
  }
  async function selectAll(
    availability = "",
    group: Record<string, string> = {},
  ) {
    try {
      const result = await api<{ ids: string[] }>("/search/selection", {
        ...body,
        filters: {
          ...filters,
          ...group,
          ...(availability ? { availability } : {}),
        },
      });
      select(result.ids);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  return (
    <>
      <form
        className="search-box"
        onSubmit={(e) => {
          e.preventDefault();
          setSubmitted(query);
          setOffset(0);
        }}
      >
        <Search size={21} />
        <input
          aria-label="Search variables"
          placeholder="Search for anything, such as Teacher Demographics, Door Opening, CBCL, or Father..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {query && (
          <button
            type="button"
            className="icon-button"
            aria-label="Clear search"
            onClick={() => {
              setQuery("");
              setSubmitted("");
              setOffset(0);
            }}
          >
            <X size={18} />
          </button>
        )}
        <Button type="submit">
          Search variables <ArrowRight size={16} />
        </Button>
      </form>
      <div className="suggestions light">
        <span>Try</span>
        {[
          "Show variables with data",
          "Show all NA variables",
          ...cats.slice(0, 2).map((c) => c.name),
        ].map((q) => (
          <button
            key={q}
            onClick={() => {
              setQuery(q);
              setSubmitted(q);
              setOffset(0);
            }}
          >
            {q}
          </button>
        ))}
      </div>
      {data && (
        <p role="status">
          We found {data.total} variables. {data.with_data} contain data and{" "}
          {data.empty} are All NA. Available and missing counts are shown below.
        </p>
      )}
      <div className="stats-grid search-stats">
        {[
          ["Variables found", data?.total],
          ["With data", data?.with_data],
          ["All NA", data?.empty],
        ].map(([k, v]) => (
          <div className="stat-card" key={k}>
            <span>{k}</span>
            <strong>{number(v as number | undefined)}</strong>
          </div>
        ))}
      </div>
      <section className="card results-card">
        <div className="filter-tabs" aria-label="Filter results">
          {[
            ["", "All variables"],
            ["with_data", "With data"],
            ["empty", "All NA"],
            ["related", "Related variables"],
          ].map(([value, label]) => (
            <button
              key={label}
              type="button"
              aria-pressed={
                value === "related"
                  ? filters.match_type === "related"
                  : !filters.match_type &&
                    (filters.availability || "") === value
              }
              onClick={() => {
                setFilters({
                  ...filters,
                  availability: value === "related" ? "" : value,
                  match_type: value === "related" ? "related" : "",
                });
                setOffset(0);
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="filter-bar">
          <label>
            Category
            <select
              value={filters.category || ""}
              onChange={(e) => filter("category", e.target.value)}
            >
              <option value="">All categories</option>
              {cats.map((c) => (
                <option key={c.name}>{c.name}</option>
              ))}
            </select>
          </label>
          <label>
            Availability
            <select
              value={filters.availability || ""}
              onChange={(e) => filter("availability", e.target.value)}
            >
              <option value="">Any availability</option>
              <option value="with_data">With data</option>
              <option value="complete">Complete</option>
              <option value="partial">Partial</option>
              <option value="empty">All NA</option>
            </select>
          </label>
          <label>
            Wave
            <select
              value={filters.wave || ""}
              onChange={(e) => filter("wave", e.target.value)}
            >
              <option value="">All waves</option>
              {sum?.waves?.map((w) => (
                <option key={w}>{w}</option>
              ))}
            </select>
          </label>
          <details>
            <summary>More filters</summary>
            <label>
              Data type
              <select
                value={filters.dtype || ""}
                onChange={(e) => filter("dtype", e.target.value)}
              >
                <option value="">All types</option>
                <option value="numeric">Numeric</option>
                <option value="text">Text</option>
              </select>
            </label>
            <label>
              Sort by
              <select
                value={sort}
                onChange={(e) => {
                  setSort(e.target.value);
                  setOffset(0);
                }}
              >
                <option value="relevance">Relevance</option>
                <option value="name">Original name</option>
                <option value="missing_percent">Missing %</option>
                <option value="position">Source position</option>
              </select>
            </label>
            <Button
              variant="ghost"
              onClick={() => {
                setFilters({});
                setOffset(0);
              }}
            >
              Reset
            </Button>
          </details>
        </div>
        <div className="table-toolbar">
          <span>
            {isFetching
              ? "Searching…"
              : `${number(data?.total)} matches across ${number(data?.searched)} variables`}
          </span>
          <div className="button-row">
            <Button variant="ghost" size="sm" onClick={() => selectAll()}>
              Select all matches
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => selectAll("with_data")}
            >
              Select with data
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => selectAll("empty")}
            >
              Select All NA
            </Button>
          </div>
        </div>
        {(error || searchError) && (
          <Notice type="error">{error || searchError?.message}</Notice>
        )}
        {data && (
          <>
            <p>
              {data.complete} complete · {data.partial} partial ·{" "}
              {data.categories.length} categories ·{" "}
              {data.waves.join(", ") || "No assessment ages detected"}
            </p>
            {submitted && !data.exact_name_found && (
              <p>
                No exact-name match for “{submitted}”. Topic and related matches
                below do not confirm an exact variable.
              </p>
            )}
            {data.groups.related > 0 && (
              <label>
                Match group
                <select
                  value={filters.match_type || ""}
                  onChange={(e) => filter("match_type", e.target.value)}
                >
                  <option value="">All matches</option>
                  <option value="related">Related Variables</option>
                </select>
              </label>
            )}
            <div className="filter-tabs" aria-label="Results layout">
              <button aria-pressed={!grouped} onClick={() => setGrouped(false)}>
                Table view
              </button>
              <button aria-pressed={grouped} onClick={() => setGrouped(true)}>
                Grouped view
              </button>
            </div>
            {grouped && (
              <div className="results-groups" ref={groupPanel}>
                <div className="button-row">
                  <Button variant="outline" onClick={() => toggleGroups(true)}>
                    Expand all
                  </Button>
                  <Button variant="outline" onClick={() => toggleGroups(false)}>
                    Collapse all
                  </Button>
                </div>
                {[
                  ...new Set(
                    data.availability_groups?.map((group) => group.category),
                  ),
                ].map((category) => (
                  <details key={category}>
                    <summary>{category}</summary>
                    <div className="button-row">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => selectAll("", { category })}
                      >
                        Select category
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => selectAll("with_data", { category })}
                      >
                        Select with data
                      </Button>
                    </div>
                    {[
                      ...new Set(
                        data.availability_groups
                          ?.filter((group) => group.category === category)
                          .map((group) => group.wave),
                      ),
                    ].map((wave) => (
                      <details key={wave ?? "unknown"}>
                        <summary>{wave || "Age not identified"}</summary>
                        {wave && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => selectAll("", { category, wave })}
                          >
                            Select {wave}
                          </Button>
                        )}
                        {data.availability_groups
                          ?.filter(
                            (group) =>
                              group.category === category &&
                              group.wave === wave,
                          )
                          .map((group) => (
                            <button
                              className="related-row"
                              key={group.respondent ?? "unknown"}
                              onClick={() => {
                                setFilters({
                                  ...filters,
                                  category,
                                  wave: wave || "",
                                  respondent: group.respondent || "",
                                });
                                setGrouped(false);
                                setOffset(0);
                              }}
                            >
                              {group.respondent || "Respondent not identified"}{" "}
                              · {group.total} found · {group.with_data} with
                              data · {group.empty} all NA
                            </button>
                          ))}
                      </details>
                    ))}
                  </details>
                ))}
              </div>
            )}
            {!grouped && data.items.some((p) => p.match_type !== "related") && (
              <>
                <h3>Direct matches</h3>
                <VariableTable
                  variables={data.items.filter(
                    (p) => p.match_type !== "related",
                  )}
                />
              </>
            )}
            {!grouped && data.items.some((p) => p.match_type === "related") && (
              <>
                <h3>Related variables — review before use</h3>
                <VariableTable
                  variables={data.items.filter(
                    (p) => p.match_type === "related",
                  )}
                />
              </>
            )}
            {!data.items.length && <VariableTable variables={[]} />}
          </>
        )}
        <div className="table-pagination">
          <span>
            Related variables need review; their meaning is not confirmed.
          </span>
          <div>
            <Button
              variant="outline"
              size="sm"
              disabled={offset === 0}
              onClick={() => setOffset(Math.max(0, offset - 100))}
            >
              Previous
            </Button>
            <span>
              {data?.total ? offset + 1 : 0}–
              {Math.min(offset + 100, data?.total || 0)}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={offset + 100 >= (data?.total || 0)}
              onClick={() => setOffset(offset + 100)}
            >
              Next
            </Button>
          </div>
        </div>
      </section>
    </>
  );
}
function Collections() {
  const { datasetId, selected, select, setDataset } = useWorkspace();
  const client = useQueryClient();
  const [name, setName] = useState(""),
    [notes, setNotes] = useState(""),
    [message, setMessage] = useState("");
  const { data: items = [] } = useQuery({
    queryKey: ["collections"],
    queryFn: () => api<Collection[]>("/collections"),
  });
  async function save() {
    try {
      await api("/collections", {
        name,
        dataset_id: datasetId,
        variable_ids: selected,
        notes,
      });
      setName("");
      setNotes("");
      client.invalidateQueries({ queryKey: ["collections"] });
      setMessage("Collection saved locally.");
    } catch (e) {
      setMessage((e as Error).message);
    }
  }
  return (
    <>
      <section className="card form-card">
        <h2>Save your selection</h2>
        <p>
          {selected.length} variables selected. Select variables in Smart Search
          first.
        </p>
        <div className="form-grid">
          <label>
            Collection name
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Baseline measures"
            />
          </label>
          <label>
            Notes
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="What is this collection for?"
            />
          </label>
        </div>
        <Button disabled={!name || !selected.length} onClick={save}>
          Save collection
        </Button>
      </section>
      {message && <Notice>{message}</Notice>}
      <div className="dataset-grid">
        {items.map((c) => (
          <div className="card dataset-tile" key={c.id}>
            <FolderHeart size={24} />
            <h2>{c.name}</h2>
            <p>
              {c.variable_ids.length} variables · {c.notes || "No notes yet"}
            </p>
            <div className="button-row">
              <Button
                onClick={() => {
                  setDataset(c.dataset_id);
                  select(c.variable_ids);
                }}
              >
                Open selection
              </Button>
              <Button
                variant="ghost"
                onClick={async () => {
                  const name = prompt("New collection name", c.name);
                  if (name) {
                    await api(
                      "/collections/" + c.id,
                      {
                        name,
                        dataset_id: c.dataset_id,
                        variable_ids: c.variable_ids,
                        notes: c.notes,
                        tags: c.tags,
                        query: c.query,
                      },
                      "PATCH",
                    );
                    client.invalidateQueries({ queryKey: ["collections"] });
                  }
                }}
              >
                Rename
              </Button>
              <Button
                variant="ghost"
                onClick={async () => {
                  await api("/collections", {
                    name: c.name + " copy",
                    dataset_id: c.dataset_id,
                    variable_ids: c.variable_ids,
                    notes: c.notes,
                    tags: c.tags,
                    query: c.query,
                  });
                  client.invalidateQueries({ queryKey: ["collections"] });
                }}
              >
                Duplicate
              </Button>
              <Button
                variant="ghost"
                onClick={async () => {
                  if (confirm("Delete this saved collection?")) {
                    await api("/collections/" + c.id, undefined, "DELETE");
                    client.invalidateQueries({ queryKey: ["collections"] });
                  }
                }}
              >
                Delete
              </Button>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
function Reports() {
  const { datasetId, selected } = useWorkspace();
  const [format, setFormat] = useState("xlsx"),
    [content, setContent] = useState("metadata"),
    [scope, setScope] = useState("selected"),
    [message, setMessage] = useState(""),
    [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    try {
      await download(
        {
          dataset_id: datasetId,
          variable_ids: scope === "selected" ? selected : [],
          filters:
            scope === "empty"
              ? { availability: "empty" }
              : scope === "with_data"
                ? { availability: "with_data" }
                : {},
          format,
          content,
        },
        "datalens-export." + format,
      );
      setMessage("Export generated from the selected source variables.");
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card form-card">
      <div className="file-icon">
        <Download size={24} />
      </div>
      <h2>Build your export</h2>
      <p>Original names and calculated counts, ready for your next step.</p>
      <div className="form-grid">
        <label>
          Variables
          <select value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="selected">
              Selected variables ({selected.length})
            </option>
            <option value="all">All variables</option>
            <option value="with_data">Variables with data</option>
            <option value="empty">All NA variables</option>
          </select>
        </label>
        <label>
          Content
          <select value={content} onChange={(e) => setContent(e.target.value)}>
            <option value="metadata">Metadata & data dictionary</option>
            <option value="names">Exact variable names</option>
            <option value="missing">Missing-value summary</option>
            <option value="categories">Category summary</option>
            <option value="data">Selected raw data columns (sensitive)</option>
          </select>
        </label>
        <label>
          Format
          <select value={format} onChange={(e) => setFormat(e.target.value)}>
            {["xlsx", "csv", "json", "txt", "html", "pdf"].map((f) => (
              <option key={f} value={f}>
                {f.toUpperCase()}
              </option>
            ))}
          </select>
        </label>
      </div>
      <Notice>
        Use XLSX or JSON for embedded provenance and missing-value rules.
        Formula-like text in spreadsheet exports is safely escaped; JSON retains
        exact values.
      </Notice>
      {content === "data" && (
        <Notice>
          Raw exports contain participant records. Keep downloaded files in a
          secure local location.
        </Notice>
      )}
      <Dialog.Root>
        <Dialog.Trigger asChild>
          <Button disabled={busy || (scope === "selected" && !selected.length)}>
            <Download size={16} /> Review export
          </Button>
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content className="export-dialog card form-card">
            <Dialog.Title>Download export</Dialog.Title>
            <Dialog.Description>
              {format.toUpperCase()} ·{" "}
              {content === "data"
                ? "Includes participant records"
                : "Variable information only"}
            </Dialog.Description>
            <div className="button-row">
              <Dialog.Close asChild>
                <Button variant="outline">Back</Button>
              </Dialog.Close>
              <Button disabled={busy} onClick={run}>
                {busy ? "Preparing export…" : "Download export"}
              </Button>
            </div>
            {message && <Notice>{message}</Notice>}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      {message && <Notice>{message}</Notice>}
    </section>
  );
}
