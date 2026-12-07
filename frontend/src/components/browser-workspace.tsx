"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Search, ShieldCheck } from "lucide-react";
import { Button } from "./ui/button";
import { saveBlob, Variable } from "@/lib/api";
import { useWorkspace } from "@/lib/store";

type Result = { filename: string; rows: number; columns: number; profiles: Variable[]; fingerprint?: string };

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
  const setBrowserMaster = useWorkspace((state) => state.setBrowserMaster);
  const [result, setResult] = useState<Result | null>(null);
  const [query, setQuery] = useState("");
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("");
  const [consent, setConsent] = useState(false);
  const [persisted, setPersisted] = useState<Result | null>(null);
  const [comparison, setComparison] = useState<Result | null>(null);
  const worker = useRef<Worker | null>(null);
  useEffect(() => () => worker.current?.terminate(), []);
  useEffect(() => { loadMetadata().then(setPersisted).catch(() => undefined); }, []);
  const visible = useMemo(() => {
    if (!result) return [];
    const normalized = query.trim().toLowerCase();
    return result.profiles.filter((profile) => !normalized || `${profile.name} ${profile.category} ${profile.wave || ""}`.toLowerCase().includes(normalized)).slice(0, 200);
  }, [query, result]);
  const categories = useMemo(() => [...new Set(result?.profiles.map((profile) => profile.category) || [])], [result]);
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
    <label>Select TDS_wide.csv locally<input type="file" accept=".csv,text/csv" onChange={(event) => { const file = event.target.files?.[0]; if (file) select(file); }} /></label>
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
      <div className="table-scroll"><table><thead><tr><th>Variable</th><th>Category</th><th>Wave</th><th>Available</th><th>Missing</th><th>Missing %</th></tr></thead><tbody>{visible.map((p) => <tr key={p.id}><td>{p.name}</td><td>{p.category}</td><td>{p.wave || "—"}</td><td>{p.non_missing.toLocaleString()}</td><td>{p.missing.toLocaleString()}</td><td>{p.missing_percent}%</td></tr>)}</tbody></table></div>
    </>}
  </section>;
}
