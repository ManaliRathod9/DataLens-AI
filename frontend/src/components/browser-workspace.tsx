"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Search, ShieldCheck } from "lucide-react";
import { Button } from "./ui/button";
import { saveBlob, Variable } from "@/lib/api";
import { useWorkspace } from "@/lib/store";
import { VariableTable } from "./variable-table";

type Result = { filename: string; rows: number; columns: number; profiles: Variable[]; fingerprint?: string };

function fuzzyIncludes(value: string, query: string) {
  const words = value.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  return query.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean).every((term) => words.some((word) => {
    if (word.includes(term) || term.includes(word)) return true;
    const distance = Array.from({ length: word.length + 1 }, (_, i) => i);
    for (let i = 1; i <= term.length; i += 1) {
      let previous = distance[0]; distance[0] = i;
      for (let j = 1; j <= word.length; j += 1) {
        const current = distance[j];
        distance[j] = term[i - 1] === word[j - 1] ? previous : 1 + Math.min(previous, distance[j - 1], current);
        previous = current;
      }
    }
    return distance[word.length] <= Math.max(1, Math.floor(term.length / 5));
  }));
}

const DB_NAME = "datalens-private-workspace";
const DB_STORE = "metadata";
function openMetadata() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(DB_STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function saveMetadata(result: Result) {
  const db = await openMetadata();
  await new Promise<void>((resolve, reject) => {
    const request = db.transaction(DB_STORE, "readwrite").objectStore(DB_STORE).put(result, "master");
    request.onsuccess = () => resolve(); request.onerror = () => reject(request.error);
  });
  db.close();
}
async function loadMetadata() {
  const db = await openMetadata();
  const result = await new Promise<Result | null>((resolve, reject) => {
    const request = db.transaction(DB_STORE).objectStore(DB_STORE).get("master");
    request.onsuccess = () => resolve((request.result as Result) || null); request.onerror = () => reject(request.error);
  });
  db.close(); return result;
}
async function clearMetadata() {
  const db = await openMetadata();
  await new Promise<void>((resolve, reject) => {
    const request = db.transaction(DB_STORE, "readwrite").objectStore(DB_STORE).delete("master");
    request.onsuccess = () => resolve(); request.onerror = () => reject(request.error);
  });
  db.close();
}
async function fingerprint(file: File) {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function BrowserWorkspace() {
  const { setBrowserMaster, selected } = useWorkspace();
  const [result, setResult] = useState<Result | null>(null);
  const [query, setQuery] = useState("");
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("");
  const [consent, setConsent] = useState(false);
  const [persisted, setPersisted] = useState<Result | null>(null);
  const [comparison, setComparison] = useState<Result | null>(null);
  const [availability, setAvailability] = useState("all");
  const [category, setCategory] = useState("");
  const [wave, setWave] = useState("");
  const [grouped, setGrouped] = useState(false);
  const [replace, setReplace] = useState(false);
  const worker = useRef<Worker | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);
  useEffect(() => {
    loadMetadata().then((saved) => {
      setPersisted(saved);
      if (saved) {
        setResult(saved);
        setBrowserMaster({ id: "browser", filename: saved.filename, fingerprint: saved.fingerprint, rows: saved.rows, columns: saved.columns, profiles: saved.profiles, readyAt: new Date().toISOString(), location: "browser", persistence: "indexeddb" });
      }
    }).catch(() => undefined);
  }, [setBrowserMaster]);
  const visible = useMemo(() => {
    if (!result) return [];
    const normalized = query.trim().toLowerCase();
    return result.profiles
      .filter((profile) => !normalized || fuzzyIncludes(`${profile.name} ${profile.category} ${profile.wave || ""} ${profile.respondent || ""}`, normalized))
      .filter((profile) => !category || profile.category === category)
      .filter((profile) => !wave || profile.wave === wave)
      .filter((profile) => availability === "all" || (availability === "with_data" && profile.non_missing > 0) || (availability === "empty" && profile.empty))
      .sort((a, b) => a.position - b.position)
      .slice(0, 200);
  }, [availability, category, query, result, wave]);
  const categories = useMemo(() => [...new Set(result?.profiles.map((profile) => profile.category) || [])], [result]);
  const waves = useMemo(() => [...new Set(result?.profiles.map((profile) => profile.wave).filter(Boolean) || [])] as string[], [result]);
  const groups = useMemo(() => visible.reduce<Record<string, Variable[]>>((acc, profile) => { (acc[profile.category] ||= []).push(profile); return acc; }, {}), [visible]);
  async function select(file: File, isComparison = false) {
    setMessage(""); setProgress(1); if (!isComparison) setResult(null); worker.current?.terminate();
    const next = new Worker(new URL("../lib/csv-worker.ts", import.meta.url), { type: "module" });
    worker.current = next;
    next.onmessage = async (event: MessageEvent<{ type: string; value?: number; result?: Result; message?: string }>) => {
      if (event.data.type === "progress") setProgress(event.data.value || 1);
      if (event.data.type === "done") {
        setProgress(100);
        const parsed = event.data.result || null;
        if (isComparison) setComparison(parsed);
        else {
          const complete = parsed ? { ...parsed, fingerprint: await fingerprint(file) } : null;
          setResult(complete);
          if (complete) setBrowserMaster({ id: "browser", filename: complete.filename, fingerprint: complete.fingerprint, rows: complete.rows, columns: complete.columns, profiles: complete.profiles, readyAt: new Date().toISOString(), location: "browser", persistence: consent ? "indexeddb" : "session" });
          if (complete && consent) saveMetadata(complete).then(() => setPersisted(complete)).catch(() => setMessage("The browser could not save metadata. The dataset remains available for this session."));
        }
        next.terminate();
      }
      if (event.data.type === "error") { setProgress(0); setMessage(event.data.message || "The CSV could not be read safely."); next.terminate(); }
    };
    next.postMessage({ file });
  }
  function restore() { if (persisted) { setResult(persisted); setBrowserMaster({ id: "browser", filename: persisted.filename, fingerprint: persisted.fingerprint, rows: persisted.rows, columns: persisted.columns, profiles: persisted.profiles, readyAt: new Date().toISOString(), location: "browser", persistence: "indexeddb" }); setMessage("Restored metadata from this browser. Raw records were never stored."); } }
  async function removeStored() { await clearMetadata(); setPersisted(null); setResult(null); setBrowserMaster(null); setMessage("Stored browser metadata was removed."); }
  function exportProfiles() {
    if (!result) return;
    const header = ["Variable", "Category", "Wave", "Rows", "Available", "Missing", "Missing %"].join(",");
    const rows = result.profiles.map((p) => [p.name, p.category, p.wave || "", p.total, p.non_missing, p.missing, p.missing_percent].map((value) => `"${String(value).replaceAll('"', '""')}"`).join(","));
    saveBlob(new Blob([[header, ...rows].join("\n")], { type: "text/csv" }), "datalens-browser-profiles.csv");
  }
  return <section className="card form-card" aria-label="Private Browser Workspace">
    <h2><ShieldCheck size={18} /> Private Browser Workspace</h2>
    <p>Select an authorized CSV locally. Raw records stay in this browser and are never sent to DataLens, Vercel, analytics, or AI services.</p>
    <p><strong>Research Workspace</strong> is device-specific browser storage and is not an institutionally approved secure database.</p>
    <label><input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} /> I explicitly consent to saving metadata in IndexedDB on this device. Raw records will not be saved.</label>
    {!result || replace ? <label>Select TDS_wide.csv locally<input data-testid="master-file-input" type="file" accept=".csv,text/csv" onChange={(event) => { const file = event.target.files?.[0]; if (file) { setReplace(false); select(file); } }} /></label> : <div className="button-row"><span className="badge complete">Master dataset ready · {result.filename}</span><Button variant="outline" onClick={() => setReplace(true)}>Replace Dataset</Button><Button variant="ghost" onClick={removeStored}>Remove Dataset</Button></div>}
    {persisted && <div className="button-row"><Button variant="outline" onClick={restore}>Restore saved metadata</Button><Button variant="ghost" onClick={removeStored}>Remove saved dataset</Button></div>}
    {progress > 0 && progress < 100 && <p role="status">Reading locally… {progress}%</p>}
    {message && <p role="alert">{message}</p>}
    {result && <>
      <p role="status">Private dataset: {result.filename} · {result.rows.toLocaleString()} records · {result.columns.toLocaleString()} variables</p>
      <div className="stats-grid metric-strip">
        <div className="stat-card"><span>Available variables</span><strong>{result.profiles.filter((p) => p.non_missing > 0).length.toLocaleString()}</strong></div>
        <div className="stat-card"><span>All NA variables</span><strong>{result.profiles.filter((p) => p.empty).length.toLocaleString()}</strong></div>
        <div className="stat-card"><span>Categories</span><strong>{categories.length.toLocaleString()}</strong></div>
      </div>
      <div className="button-row"><Button onClick={exportProfiles}><Download size={16} /> Export profiles</Button></div>
      <label>Compare another CSV locally<input type="file" accept=".csv,text/csv" onChange={(event) => { const file = event.target.files?.[0]; if (file) select(file, true); }} /></label>
      {comparison && <p role="status">Comparison: {comparison.profiles.filter((profile) => result.profiles.some((masterProfile) => masterProfile.name === profile.name)).length.toLocaleString()} variable names present in the private master, {comparison.profiles.filter((profile) => !result.profiles.some((masterProfile) => masterProfile.name === profile.name)).length.toLocaleString()} not present. Both files were processed locally.</p>}
      <div className="search-box"><Search size={18} /><input aria-label="Search private variables" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search private variables" /></div>
      <div className="button-row">
        <label>Availability<select value={availability} onChange={(event) => setAvailability(event.target.value)}><option value="all">All variables</option><option value="with_data">With data</option><option value="empty">All NA</option></select></label>
        <label>Category<select value={category} onChange={(event) => setCategory(event.target.value)}><option value="">All categories</option>{categories.map((item) => <option key={item}>{item}</option>)}</select></label>
        <label>Assessment age<select value={wave} onChange={(event) => setWave(event.target.value)}><option value="">All ages</option>{waves.map((item) => <option key={item}>{item}</option>)}</select></label>
        <Button variant="outline" onClick={() => setGrouped((value) => !value)}>{grouped ? "Table view" : "Grouped view"}</Button>
      </div>
      <p role="status">Showing {visible.length.toLocaleString()} indexed variables · {selected.length.toLocaleString()} selected</p>
      {grouped ? Object.entries(groups).map(([name, profiles]) => <section className="card" key={name}><h3>{name} · {profiles.length.toLocaleString()}</h3><VariableTable variables={profiles} /></section>) : <VariableTable variables={visible} />}
    </>}
  </section>;
}
