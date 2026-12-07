"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useEffect } from "react";
import {
  Activity,
  CircleHelp,
  ArrowUpRight,
  BookOpen,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  Database,
  Download,
  FolderHeart,
  GitCompareArrows,
  Home,
  Layers3,
  Menu,
  MessageSquare,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  Moon,
  Users,
  X,
} from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import { api, Dataset, Variable, number, download, saveBlob } from "@/lib/api";
import { useWorkspace } from "@/lib/store";
import { Button } from "./ui/button";
const nav = [
  {
    title: "EXPLORE",
    items: [
      ["/", "Overview", Home],
      ["/search", "Find Variables", Search],
      ["/categories", "Browse Categories", Layers3],
      ["/compare", "Compare Files", GitCompareArrows],
      ["/reports", "Exports", Download],
    ],
  },
  {
    title: "MORE TOOLS",
    items: [
      ["/datasets", "My Datasets", Database],
      ["/dataset-compare", "Compare Dataset Versions", GitCompareArrows],
      ["/verification", "Variable Verification", CheckCheck],
      ["/quality", "Data Quality", Activity],
      ["/codebooks", "Codebooks & Definitions", BookOpen],
      ["/variable-builder", "Derived Variable Builder", SlidersHorizontal],
      ["/sample-size", "Sample Size Checker", Users],
      ["/assistant", "Research Assistant", MessageSquare],
      ["/collections", "My Collections", FolderHeart],
    ],
  },
  { title: "SETTINGS", items: [["/settings", "Settings", Settings]] },
] as const;
export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname(),
    router = useRouter();
  const { datasetId, browserMaster, setDataset, collapsed, collapse, selected, select } =
    useWorkspace();
  const [dark, setDark] = useState(false),
    [global, setGlobal] = useState(""),
    [more, setMore] = useState(false),
    [drawer, setDrawer] = useState(false),
    [copyStatus, setCopyStatus] = useState("");
  const { data: datasets = [] } = useQuery({
    queryKey: ["datasets"],
    queryFn: () => api<Dataset[]>("/datasets"),
    refetchInterval: 3000,
  });
  const { data: master } = useQuery({
    queryKey: ["master"],
    queryFn: () => api<{ status: string; dataset: Dataset | null }>("/master"),
    refetchInterval: 3000,
  });
  const primary = [
    "/",
    "/search",
    "/categories",
    "/compare",
    "/reports",
  ].includes(path);
  useEffect(() => {
    if (!browserMaster &&
      primary &&
      master?.status === "ready" &&
      master.dataset &&
      datasetId !== master.dataset.id
    )
      setDataset(master.dataset.id);
    if (!browserMaster && primary && master && master.status !== "ready" && datasetId)
      setDataset("");
  }, [master, browserMaster, datasetId, setDataset, primary]);
  const activeMaster = browserMaster || (master?.dataset ? { ...master.dataset, filename: master.dataset.filename, rows: master.dataset.rows, columns: master.dataset.columns, status: master.status } : null);
  const current =
    nav.flatMap((g) => [...g.items]).find((i) => i[0] === path)?.[1] ||
    "Workspace";
  const sidebarContent = (
    <>
      <Link href="/" className="brand">
        <span className="brand-icon">
          <Layers3 size={24} />
        </span>
        {!collapsed && (
          <span>
            DataLens <b>AI</b>
            <small>Research workspace</small>
          </span>
        )}
      </Link>
      <button
        className="collapse-button"
        aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
        onClick={collapse}
      >
        {collapsed ? <Menu size={17} /> : <ChevronLeft size={17} />}
      </button>
      <nav aria-label="Main navigation">
        {nav.map((group) => (
          <div className="nav-group" key={group.title}>
            {group.title === "MORE TOOLS" ? (
              <button
                className="nav-link"
                aria-expanded={more}
                onClick={() => setMore(!more)}
              >
                <ChevronDown size={16} /> More Tools
              </button>
            ) : (
              !collapsed && <p>{group.title}</p>
            )}
            {(group.title === "MORE TOOLS" && !more ? [] : group.items).map(
              ([href, title, Icon]) => (
                <Link
                  href={href}
                  key={href}
                  title={title}
                  aria-label={title}
                  onClick={() => setDrawer(false)}
                  aria-current={path === href ? "page" : undefined}
                  className={`nav-link ${path === href ? "active" : ""}`}
                >
                  <Icon size={18} />
                  {!collapsed && <span>{title}</span>}
                  {title === "Research Assistant" && !collapsed && (
                    <span className="nav-tag">LOCAL</span>
                  )}
                </Link>
              ),
            )}
          </div>
        ))}
      </nav>
      <div className="master-mini">
        <span>Master dataset</span>
        <strong>{activeMaster?.filename || "No master dataset selected."}</strong>
        <small>{browserMaster ? "ready · Private Browser Workspace" : master?.status || "No master dataset selected."}</small>
        {activeMaster && (browserMaster || master?.status === "ready") && (
          <small>
            {number(activeMaster.rows)} records · {number(activeMaster.columns)} variables
          </small>
        )}
        <details>
          <summary>Dataset options</summary>
          <Link href="/#master-settings" onClick={() => setDrawer(false)}>
            Manage master dataset
          </Link>
        </details>
      </div>
      <Link
        className="nav-link"
        href="/#guide"
        onClick={() => setDrawer(false)}
      >
        <CircleHelp size={18} /> Help &amp; Guide
      </Link>
    </>
  );
  return (
    <>
      <Dialog.Root open={drawer} onOpenChange={setDrawer}>
      <div
        className={`${dark ? "dark " : ""}app ${collapsed ? "collapsed" : ""}`}
      >
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <aside className="sidebar">{sidebarContent}</aside>
        <Dialog.Portal>
          <Dialog.Overlay className="dialog-overlay" />
          <Dialog.Content className="mobile-nav">
            <Dialog.Title className="sr-only">Navigation</Dialog.Title>
            <Dialog.Description className="sr-only">
              DataLens workspace pages
            </Dialog.Description>
            <Dialog.Close
              className="icon-button drawer-close"
              aria-label="Close navigation"
            >
              <X size={20} />
            </Dialog.Close>
            {sidebarContent}
          </Dialog.Content>
        </Dialog.Portal>
        <div className="main-shell">
          <header className="topbar">
            <Dialog.Trigger
              className="icon-button mobile-menu"
              aria-label="Open navigation"
            >
              <Menu size={20} />
            </Dialog.Trigger>
            <div className="breadcrumbs">
              Workspace <span>/</span> <strong>{current}</strong>
            </div>
            <form
              hidden={primary}
              className="global-search"
              onSubmit={(e) => {
                e.preventDefault();
                router.push("/search?q=" + encodeURIComponent(global));
              }}
            >
              <Search size={16} />
              <input
                aria-label="Global variable search"
                placeholder="Search your workspace…"
                value={global}
                onChange={(e) => setGlobal(e.target.value)}
              />
              <kbd>↵</kbd>
            </form>
            <Link
              href="/#guide"
              className="icon-button"
              aria-label="Help and guide"
            >
              <CircleHelp size={18} />
            </Link>
            <Link
              href="/settings"
              className="icon-button"
              aria-label="Workspace settings"
            >
              <Settings size={18} />
            </Link>
            <span className="local-label">
              <span className="online-dot" /> Local mode
            </span>
            <button
              aria-label={dark ? "Use light mode" : "Use dark mode"}
              className="icon-button"
              onClick={() => setDark(!dark)}
            >
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
          </header>
          <div className="dataset-bar">
            <span className="dataset-label">
              <Database size={15} />{" "}
              {primary ? "Master dataset" : "Active dataset"}
            </span>
            <select
              aria-label="Active dataset"
              disabled={primary}
              value={primary ? master?.dataset?.id || "" : datasetId}
              onChange={(e) => setDataset(e.target.value)}
            >
              <option value="">
                {primary ? "TDS_wide.csv" : "Select a dataset"}
              </option>
              {primary && master?.dataset && (
                <option value={master.dataset.id}>
                  {master.dataset.filename}
                </option>
              )}
              {!primary &&
                datasets
                  .filter((d) => d.status === "ready")
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
            </select>
            <ChevronDown size={14} />
            <span className="dataset-hint">
              {datasetId
                ? "All insights are calculated from your data"
                : "Configure your master dataset on Overview"}
            </span>
          </div>
          <main id="main" tabIndex={-1}>
            {children}
          </main>
          <footer>
            <span>
              <ShieldCheck size={13} /> Processed on your machine · No external
              AI calls
            </span>
            <span>
              DataLens AI <span className="version">v0.1</span>
            </span>
          </footer>
        </div>
        {selected.length > 0 && (
          <div className="basket" role="status">
            <span className="basket-count">{number(selected.length)}</span>
            <strong>variables selected</strong>
            {copyStatus && <span role="status">{copyStatus}</span>}
            <Button variant="ghost" onClick={() => select([])}>
              Clear
            </Button>
            <Button
              variant="outline"
              onClick={() => router.push("/collections")}
            >
              Save collection
            </Button>
            <Button
              variant="outline"
              onClick={async () => {
                try {
                  const response = await fetch("/api/export", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      dataset_id: datasetId,
                      variable_ids: selected,
                      format: "json",
                      content: "names",
                    }),
                  });
                  if (!response.ok) throw new Error("Could not load names.");
                  const { rows }: { rows: [string][] } = await response.json();
                  await navigator.clipboard.writeText(
                    rows.map(([name]) => name).join("\n"),
                  );
                  setCopyStatus("Names copied");
                } catch {
                  setCopyStatus(
                    "Could not copy names. Use the names export instead.",
                  );
                }
              }}
            >
              Copy names
            </Button>
            <Button onClick={() => router.push("/reports")}>
              Export selection <ArrowUpRight size={15} />
            </Button>
          </div>
        )}
      </div>
      </Dialog.Root>
      <Inspector />
    </>
  );
}
function Inspector() {
  const { inspected, inspect, toggle, selected, browserMaster } = useWorkspace();
  const client = useQueryClient();
  const [correctionError, setCorrectionError] = useState("");
  const [showValues, setShowValues] = useState(false);
  const { data: p, error } = useQuery({
    queryKey: ["variable", inspected, showValues],
    queryFn: () => {
      if (browserMaster) {
        const found = browserMaster.profiles.find((profile) => profile.id === inspected);
        if (!found) throw new Error("Variable is no longer available in the active browser dataset.");
        const related = browserMaster.profiles
          .filter((profile) => profile.id !== found.id && (profile.category === found.category || profile.family === found.family || profile.respondent === found.respondent))
          .slice(0, 30)
          .map((profile) => ({ ...profile, explanation: profile.category === found.category ? "Shared inferred category." : "Shared inferred naming or respondent pattern." }));
        return Promise.resolve({ ...found, related, missing_rules: ["", "NA", "N/A", "NULL"] });
      }
      return api<Variable>(`/variables/${inspected}?include_values=${showValues}`);
    },
    enabled: !!inspected,
  });
  return (
    <Dialog.Root
      open={!!inspected}
      onOpenChange={(open) => {
        if (!open) {
          inspect(null);
          setShowValues(false);
        }
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="inspector">
          <div className="panel-top">
            <span className="eyebrow">VARIABLE INSPECTOR</span>
            <Dialog.Close asChild>
              <button className="icon-button" aria-label="Close inspector">
                <X size={20} />
              </button>
            </Dialog.Close>
          </div>
          <Dialog.Title>{p?.name || "Loading variable…"}</Dialog.Title>
          <Dialog.Description>
            Original source name, calculated availability, and documented
            meaning.
          </Dialog.Description>
          {error && (
            <p role="alert" className="error">
              {error.message}
            </p>
          )}
          {p && (
            <>
              <div className="inspector-actions">
                <Button onClick={() => toggle(p.id)}>
                  {selected.includes(p.id)
                    ? "Remove from selection"
                    : "Add to selection"}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => navigator.clipboard.writeText(p.name)}
                >
                  Copy name
                </Button>
                <Link
                  className="button outline"
                  href={"/search?q=" + encodeURIComponent(p.family)}
                  onClick={() => inspect(null)}
                >
                  Find related variables
                </Link>
                <Button
                  variant="outline"
                  onClick={async () => {
                    try {
                      if (browserMaster) {
                        const row = ["Variable", "Category", "Wave", "Total", "Available", "Missing", "Missing %"].join(",") + "\n" + [p.name, p.category, p.wave || "", p.total, p.non_missing, p.missing, p.missing_percent].map((value) => `"${String(value).replaceAll('"', '""')}"`).join(",");
                        saveBlob(new Blob([row], { type: "text/csv" }), "variable-report.csv");
                        return;
                      }
                      await download(
                        {
                          dataset_id: p.dataset_id,
                          variable_ids: [p.id],
                          content: "metadata",
                          format: "csv",
                        },
                        "variable-report.csv",
                      );
                    } catch (e) {
                      setCorrectionError((e as Error).message);
                    }
                  }}
                >
                  Export this variable
                </Button>
              </div>
              <span className={`badge ${p.status}`}>
                {p.total === 0
                  ? "○ No Records"
                  : p.empty
                    ? "○ All NA"
                    : `✓ With Data · ${p.status}`}
              </span>
              <div className="definition">
                <BookOpen size={19} />
                <div>
                  <strong>
                    {p.label || "Official definition not available."}
                  </strong>
                  <p>
                    {p.definition_source ||
                      "A name-based inference is not a verified definition."}
                  </p>
                  {p.description && <p>{p.description}</p>}
                </div>
              </div>
              <h3>Data availability</h3>
              <div className="availability-track">
                <i
                  style={{ width: `${p.total ? 100 - p.missing_percent : 0}%` }}
                />
              </div>
              <div className="split">
                <strong>
                  {p.total
                    ? `${100 - p.missing_percent}% available`
                    : "No Records"}
                </strong>
                <span>{p.missing_percent}% missing</span>
              </div>
              <dl className="detail-grid">
                {Object.entries({
                  "Total rows": number(p.total),
                  "Available rows": number(p.non_missing),
                  "Missing rows": number(p.missing),
                  "Source file": p.source_file,
                  Worksheet: p.sheet || "Not applicable",
                  Category: p.category,
                  Subcategory: (p as Variable & { subcategory?: string }).subcategory || "Not identified",
                  "Category source": p.category_source,
                  "Wave (inferred)": p.wave || "Not detected",
                  "Assessment age": (p as Variable & { assessment_age?: string }).assessment_age || p.wave || "Not detected",
                  "Respondent (inferred)": p.respondent || "Not detected",
                }).map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
              <p>
                {p.total
                  ? p.empty
                    ? "This variable exists, but no values have been recorded."
                    : `This variable contains ${number(p.non_missing)} available values out of ${number(p.total)} records.`
                  : "This dataset has column names and no records."}
              </p>
              <details>
                <summary>Technical details</summary>
                <p>
                  {p.dtype} · Column {p.position} ({p.excel_column}) ·{" "}
                  {number(p.unique)} unique values
                </p>
                {p.statistics && (
                  <>
                    <h3>Numeric summary</h3>
                    <dl className="detail-grid">
                      {Object.entries(p.statistics).map(([k, v]) => (
                        <div key={k}>
                          <dt>{k}</dt>
                          <dd>
                            {v === null
                              ? "—"
                              : Number(v.toFixed(3)).toLocaleString()}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </>
                )}
                <details>
                  <summary>Missing-value rules and corrections</summary>
                  <p>Missing tokens: {JSON.stringify(p.missing_rules)}</p>
                  <Button
                    variant="outline"
                    onClick={async () => {
                      const category = prompt("Correct category", p.category);
                      if (category === null) return;
                      const wave = prompt(
                        "Correct assessment age or wave (leave empty if unknown)",
                        p.wave || "",
                      );
                      if (wave === null) return;
                      try {
                        await api(
                          `/variables/${p.id}`,
                          {
                            category: category || "Uncategorized",
                            wave: wave || null,
                          },
                          "PATCH",
                        );
                        client.invalidateQueries();
                      } catch (e) {
                        setCorrectionError((e as Error).message);
                      }
                    }}
                  >
                    Correct category or assessment age
                  </Button>
                  {correctionError && <p role="alert">{correctionError}</p>}
                </details>
              </details>
              <h3>Aggregate frequencies</h3>
              <p className="muted">
                Values are hidden by default because even aggregates may
                identify sensitive responses.
              </p>
              <label className="check-label">
                <input
                  type="checkbox"
                  checked={showValues}
                  onChange={(e) => setShowValues(e.target.checked)}
                />{" "}
                Reveal aggregate values for this inspection
              </label>
              {showValues && (
                <div>
                  {p.frequencies?.length ? (
                    p.frequencies.map((f, i) => (
                      <div className="split list-row" key={i}>
                        <span>{f.value}</span>
                        <strong>{f.count}</strong>
                      </div>
                    ))
                  ) : (
                    <p>No low-cardinality frequency distribution available.</p>
                  )}
                </div>
              )}
              <h3>Related variables</h3>
              <p className="muted">Shared family or category · inferred</p>
              {p.related?.map((r) => (
                <button
                  className="related-row"
                  key={r.id}
                  onClick={() => {
                    inspect(r.id);
                    setShowValues(false);
                  }}
                >
                  <span>{r.name}</span>
                  <ArrowUpRight size={14} />
                </button>
              ))}
            </>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
