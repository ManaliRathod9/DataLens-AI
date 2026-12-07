import hashlib
import json
import os
import secrets
import threading
import uuid
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from pathlib import Path

import polars as pl
from fastapi import FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from starlette.middleware.trustedhost import TrustedHostMiddleware

from . import store
from .schemas import (
    CodebookMapping,
    Collection,
    Comparison,
    Correction,
    Derived,
    Export,
    Rename,
    Search,
    Selection,
    Verification,
)
from .services.exporting import export_file
from .services.ingest import ALLOWED, DEFAULT_MISSING, archive_check, profile, read_file
from .services.research import derive, overlap
from .services.search import expand_names, search

MAX_UPLOAD = int(os.getenv("DATALENS_MAX_UPLOAD_MB", "100")) * 1024**2
ORIGINS = os.getenv("DATALENS_ORIGINS", "http://127.0.0.1:3000,http://localhost:3000").split(",")
MODE = os.getenv("DATALENS_MODE", "local").lower()
executor = ThreadPoolExecutor(max_workers=2)
slots = threading.BoundedSemaphore(4)
write_lock = threading.RLock()


def ensure_demo_master():
    if MODE != "demo" or store.get("master-config"):
        return
    sample = Path(__file__).resolve().parent.parent / "data" / "samples" / "SYNTHETIC_research_demo.csv"
    if sample.is_file():
        configure_source(sample)


@asynccontextmanager
async def lifespan(app):
    for d in store.records("dataset"):
        if d["status"] in ("queued", "processing"):
            store.put(
                "dataset",
                d["id"],
                {**d, "status": "failed", "error": "Processing was interrupted. Retry ingestion."},
            )
    ensure_demo_master()
    master_state()
    yield


app = FastAPI(title="DataLens AI", version="0.1.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=ORIGINS,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Content-Type", "X-DataLens-Token"],
)
app.add_middleware(
    TrustedHostMiddleware,
    allowed_hosts=["localhost", "127.0.0.1", "testserver", "backend", "*.vercel.app"],
)


@app.middleware("http")
async def boundary(request: Request, call_next):
    origin = request.headers.get("origin")
    if origin and origin not in ORIGINS:
        return JSONResponse(status_code=403, content={"error": {"message": "Untrusted request origin."}})
    token = os.getenv("DATALENS_API_TOKEN")
    if (
        token
        and request.url.path != "/health"
        and not secrets.compare_digest(request.headers.get("x-datalens-token", ""), token)
    ):
        return JSONResponse(
            status_code=401, content={"error": {"message": "Local application token required."}}
        )
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Cache-Control"] = "no-store"
    return response


@app.exception_handler(ValueError)
async def bad_value(request, exc):
    return JSONResponse(status_code=422, content={"error": {"message": str(exc)}})


@app.exception_handler(HTTPException)
async def http_error(request, exc):
    return JSONResponse(status_code=exc.status_code, content={"error": {"message": str(exc.detail)}})


def dataset(id, ready=True):
    d = store.get(id)
    if not d or "filename" not in d:
        raise HTTPException(404, "Dataset not found.")
    if ready and d["status"] != "ready":
        raise HTTPException(409, "Dataset is not ready.")
    return d


def profiles(id):
    dataset(id)
    return store.get("profiles:" + id)["variables"]


def public(p):
    return {k: v for k, v in p.items() if k not in ("frequencies", "tokens", "value_labels")}


def selected(id, ids):
    all_profiles = profiles(id)
    found = {p["id"]: p for p in all_profiles}
    if any(i not in found for i in ids):
        raise HTTPException(422, "Selection contains variables outside the active dataset.")
    return [found[i] for i in dict.fromkeys(ids)]


def frame(id):
    dataset(id)
    return pl.read_parquet(store.ROOT / "processed" / f"{id}.parquet")


def process(id):
    try:
        d = dataset(id, False)
        d.update(status="processing", progress=5, error=None)
        store.put("dataset", id, d)
        path = Path(d["source_path"]) if d.get("source_path") else store.ROOT / "uploads" / d["stored_file"]
        names, data, sheet, sheets, metadata = read_file(
            path, d.get("sheet"), d["header_row"], d.get("delimiter")
        )
        d.update(sheet=sheet, sheets=sheets, rows=data.height, columns=data.width, metadata=metadata)

        def progress(value):
            current = dataset(id, False)
            if current["status"] == "cancelled":
                raise InterruptedError()
            store.put("dataset", id, {**d, "progress": 10 + int(value * 0.85)})

        variables = profile(d, names, data, metadata, progress)
        for p in variables:
            correction = store.get("correction:" + p["id"])
            if correction and correction["name"] == p["name"]:
                p.update(correction["changes"])
                if "category" in correction["changes"]:
                    p["category_source"] = "User-defined category"
        with write_lock:
            if dataset(id, False)["status"] == "cancelled":
                raise InterruptedError()
            data.write_parquet(store.ROOT / "processed" / f"{id}.parquet")
            store.put("profiles", "profiles:" + id, {"variables": variables}, id)
            counts = Counter(names)
            d.update(
                status="ready",
                progress=100,
                ready_at=store.now(),
                with_data=sum(p["non_missing"] > 0 for p in variables),
                empty=sum(p["empty"] for p in variables),
                duplicate_headers={n: c for n, c in counts.items() if c > 1},
                duplicate_records=data.height - data.unique().height,
            )
            store.put("dataset", id, d)
    except InterruptedError:
        pass
    except Exception as exc:
        d = store.get(id)
        if d and d["status"] != "cancelled":
            message = (
                str(exc)
                if isinstance(exc, ValueError)
                else "File could not be parsed safely. Check format, worksheet, header and encoding."
            )
            store.put("dataset", id, {**d, "status": "failed", "error": message})
    finally:
        slots.release()


async def save_upload(file, allowed=ALLOWED):
    if MODE == "demo":
        raise HTTPException(403, "Public Demo Mode uses the verified synthetic master and does not accept uploads.")
    name = (file.filename or "upload").replace("\\", "/").split("/")[-1]
    suffix = Path(name).suffix.lower()
    if suffix not in allowed:
        raise HTTPException(415, "Unsupported file type.")
    id = uuid.uuid4().hex
    path = store.ROOT / "uploads" / (id + suffix)
    digest = hashlib.sha256()
    size = 0
    try:
        with path.open("xb") as f:
            os.chmod(path, 0o600)
            while chunk := await file.read(1024**2):
                size += len(chunk)
                if size > MAX_UPLOAD:
                    raise HTTPException(413, "File exceeds configured upload limit.")
                f.write(chunk)
                digest.update(chunk)
        if not size:
            raise HTTPException(422, "The file is empty.")
        archive_check(path)
    except Exception:
        path.unlink(missing_ok=True)
        raise
    finally:
        await file.close()
    return id, path, name, digest.hexdigest(), size


@app.get("/health")
def health():
    return {"status": "ok", "mode": MODE, "synthetic": MODE == "demo", "ai_provider": "none"}


@app.get("/api/settings")
def settings():
    return {
        "max_upload_mb": MAX_UPLOAD // 1024**2,
        "ai_mode": "Deterministic · no LLM",
        "external_calls": False,
        "missing_tokens": DEFAULT_MISSING,
        "retention": "Until explicitly deleted",
        "sample_values": "Disabled by default",
        "optional_unavailable": ["Local embeddings", "OCR", "Ollama", "External AI", "Scheduled retention"],
    }


@app.post("/api/datasets/upload", status_code=202)
async def upload(
    file: UploadFile = File(...),
    sheet: str | None = Form(None),
    header_row: int = Form(1, ge=1, le=10000),
    missing_tokens: str = Form("[]"),
    delimiter: str | None = Form(None),
):
    try:
        additional = json.loads(missing_tokens)
        if (
            not isinstance(additional, list)
            or any(not isinstance(v, (str, int, float)) for v in additional)
            or len(additional) > 100
        ):
            raise ValueError()
    except (ValueError, TypeError):
        raise HTTPException(422, "Missing tokens must be a JSON array of strings or numbers.")
    if delimiter and len(delimiter) != 1:
        raise HTTPException(422, "Delimiter must be one character.")
    id, path, name, fingerprint, size = await save_upload(file)
    rules = list(dict.fromkeys(DEFAULT_MISSING + [str(v).strip().lower() for v in additional]))
    with write_lock:
        for d in store.records("dataset"):
            if (
                d["fingerprint"],
                d.get("requested_sheet"),
                d["header_row"],
                d["missing_rules"],
                d.get("delimiter"),
            ) == (fingerprint, sheet, header_row, rules, delimiter) and d["status"] not in (
                "failed",
                "cancelled",
            ):
                path.unlink()
                return {**d, "duplicate_upload": True}
        if not slots.acquire(blocking=False):
            path.unlink()
            raise HTTPException(429, "Ingestion queue is full. Retry when a job finishes.")
        d = {
            "id": id,
            "name": name,
            "filename": name,
            "stored_file": path.name,
            "fingerprint": fingerprint,
            "size": size,
            "sheet": sheet,
            "requested_sheet": sheet,
            "header_row": header_row,
            "delimiter": delimiter,
            "missing_rules": rules,
            "status": "queued",
            "progress": 0,
            "created_at": store.now(),
        }
        store.put("dataset", id, d)
        executor.submit(process, id)
    return d


@app.get("/api/datasets")
def datasets():
    return sorted(store.records("dataset"), key=lambda d: d["created_at"], reverse=True)


@app.get("/api/datasets/{id}")
@app.get("/api/datasets/{id}/status")
def get_dataset(id: str):
    return dataset(id, False)


@app.patch("/api/datasets/{id}")
def rename_dataset(id: str, body: Rename):
    with write_lock:
        d = dataset(id)
        return store.put("dataset", id, {**d, "name": body.name})


@app.post("/api/datasets/{id}/cancel")
def cancel(id: str):
    with write_lock:
        d = dataset(id, False)
        if d["status"] not in ("queued", "processing"):
            raise HTTPException(409, "Only active ingestion can be cancelled.")
        return store.put("dataset", id, {**d, "status": "cancelled"})


@app.post("/api/datasets/{id}/retry")
def retry(id: str):
    with write_lock:
        d = dataset(id, False)
        if d["status"] != "failed":
            raise HTTPException(409, "Only failed jobs can be retried; cancelled uploads can be reuploaded.")
        if not slots.acquire(blocking=False):
            raise HTTPException(429, "Ingestion queue is full.")
        store.put("dataset", id, {**d, "status": "queued", "progress": 0})
        executor.submit(process, id)
    return {"status": "queued"}


@app.delete("/api/datasets/{id}")
def delete_dataset(id: str):
    with write_lock:
        d = dataset(id, False)
        if (store.get("master-config") or {}).get("dataset_id") == id:
            raise HTTPException(409, "The reference master cannot be deleted. Replace it explicitly first.")
        if d["status"] in ("queued", "processing"):
            raise HTTPException(409, "Cancel ingestion first and wait for it to stop.")
        if d.get("stored_file"):
            (store.ROOT / "uploads" / d["stored_file"]).unlink(missing_ok=True)
        (store.ROOT / "processed" / f"{id}.parquet").unlink(missing_ok=True)
        for r in store.records("derived", id):
            (store.ROOT / "processed" / (r["id"] + ".parquet")).unlink(missing_ok=True)
        for r in store.records("codebook", id):
            (store.ROOT / "uploads" / r["stored_file"]).unlink(missing_ok=True)
        store.delete(id)
    return {"deleted": True}


@app.get("/api/datasets/{id}/summary")
def summary(id: str):
    d = dataset(id)
    ps = profiles(id)
    return {
        **d,
        "categories": len({p["category"] for p in ps}),
        "waves": sorted({p["wave"] for p in ps if p["wave"]}),
        "completeness": round(sum(p["non_missing"] for p in ps) / max(1, d["rows"] * d["columns"]) * 100, 2),
        "missing_cells": sum(p["missing"] for p in ps),
        "non_missing_cells": sum(p["non_missing"] for p in ps),
        "missing_percent": round(sum(p["missing"] for p in ps) * 100 / max(1, d["rows"] * d["columns"]), 2),
        "complete": sum(p["status"] == "complete" for p in ps),
        "partial": sum(p["status"] == "partial" for p in ps),
        "respondents": sorted({p["respondent"] for p in ps if p["respondent"]}),
        "constant": sum(p["constant"] for p in ps),
    }


@app.get("/api/datasets/{id}/variables")
def variables(id: str, offset: int = Query(0, ge=0), limit: int = Query(100, ge=1, le=1000)):
    ps = profiles(id)
    return {"total": len(ps), "items": [public(p) for p in ps[offset : offset + limit]]}


@app.post("/api/search")
def search_api(body: Search):
    ps = profiles(body.dataset_id)
    found, filters = search(ps, body.query, body.filters)
    if body.sort != "relevance":
        found.sort(key=lambda p: p[body.sort], reverse=body.descending)
    if body.query and body.offset == 0:
        key = hashlib.sha256((body.dataset_id + body.query).encode()).hexdigest()[:24]
        store.put(
            "history",
            "history:" + key,
            {"id": "history:" + key, "dataset_id": body.dataset_id, "query": body.query, "at": store.now()},
            body.dataset_id,
        )
    grouped = defaultdict(list)
    for p in found:
        grouped[(p["category"], p["wave"], p["respondent"])].append(p)
    return {
        "exact_name_found": any(p["name"] == body.query for p in ps),
        "availability_groups": [
            {
                "category": key[0],
                "wave": key[1],
                "respondent": key[2],
                "total": len(items),
                "with_data": sum(p["non_missing"] > 0 for p in items),
                "empty": sum(p["empty"] for p in items),
            }
            for key, items in grouped.items()
        ],
        "complete": sum(p["status"] == "complete" for p in found),
        "partial": sum(p["status"] == "partial" for p in found),
        "searched": len(ps),
        "total": len(found),
        "with_data": sum(p["non_missing"] > 0 for p in found),
        "empty": sum(p["empty"] for p in found),
        "waves": sorted({p["wave"] for p in found if p["wave"]}),
        "categories": sorted({p["category"] for p in found}),
        "groups": dict(Counter(p["match_type"] for p in found)),
        "applied_filters": filters,
        "items": [public(p) for p in found[body.offset : body.offset + body.limit]],
    }


@app.post("/api/search/selection")
def select_search(body: Search):
    found, _ = search(profiles(body.dataset_id), body.query, body.filters)
    return {"ids": [p["id"] for p in found]}


@app.get("/api/history")
def history(dataset_id: str):
    return sorted(store.records("history", dataset_id), key=lambda h: h["at"], reverse=True)[:20]


@app.get("/api/variables/{id}")
def variable(id: str, include_values: bool = False):
    ps = profiles(id.split(":")[0])
    p = next((p for p in ps if p["id"] == id), None)
    if not p:
        raise HTTPException(404, "Variable not found.")
    return {
        **public(p),
        "frequencies": p["frequencies"] if include_values else [],
        "value_labels": p.get("value_labels", {}),
        "values_hidden": not include_values,
        "missing_rules": dataset(p["dataset_id"])["missing_rules"],
        "related": [
            public(v)
            for v in ps
            if v["id"] != id and (v["family"] == p["family"] or v["category"] == p["category"])
        ][:50],
    }


@app.patch("/api/variables/{id}")
def correct(id: str, body: Correction):
    with write_lock:
        ps = profiles(id.split(":")[0])
        p = next((p for p in ps if p["id"] == id), None)
        if not p:
            raise HTTPException(404, "Variable not found.")
        changes = body.model_dump(exclude_unset=True)
        if changes.get("category") is None and "category" in changes:
            changes["category"] = "Uncategorized"
        p.update(changes)
        store.put("correction", "correction:" + id, {"name": p["name"], "changes": changes}, p["dataset_id"])
        if body.category:
            p["category_source"] = "User-defined category"
        store.put("profiles", "profiles:" + p["dataset_id"], {"variables": ps}, p["dataset_id"])
    return public(p)


@app.get("/api/datasets/{id}/categories")
def categories(id: str):
    groups = defaultdict(list)
    for p in profiles(id):
        groups[p["category"]].append(p)
    return [
        {
            "name": name,
            "count": len(ps),
            "with_data": sum(p["non_missing"] > 0 for p in ps),
            "empty": sum(p["empty"] for p in ps),
            "missing_percent": round(sum(p["missing_percent"] for p in ps) / len(ps), 2),
            "sources": sorted({p["category_source"] for p in ps}),
            "waves": sorted({p["wave"] for p in ps if p["wave"]}),
        }
        for name, ps in sorted(groups.items())
    ]


@app.get("/api/datasets/{id}/heatmap")
def heatmap(id: str, offset: int = Query(0, ge=0), limit: int = Query(100, ge=1, le=1000)):
    ps = profiles(id)
    waves = sorted({p["wave"] for p in ps if p["wave"]})
    families = sorted({p["family"] for p in ps if p["wave"]})
    return {
        "waves": waves,
        "total": len(families),
        "rows": [
            {
                "family": f,
                "cells": {w: [public(p) for p in ps if p["family"] == f and p["wave"] == w] for w in waves},
            }
            for f in families[offset : offset + limit]
        ],
    }


@app.get("/api/datasets/{id}/quality")
def quality(id: str):
    d = dataset(id)
    ps = profiles(id)
    issues = []
    for field, title, severity, action in [
        ("empty", "Entirely empty column", "warning", "Check whether this measure was collected."),
        ("constant", "Constant value", "info", "Verify whether a fixed value is expected."),
        ("mixed", "Mixed numeric and text values", "warning", "Review source coding before analysis."),
        (
            "potential_duplicate_measure",
            "Potential duplicate measure",
            "info",
            "Identical values do not prove equivalent meaning.",
        ),
    ]:
        affected = [p for p in ps if p[field]]
        if affected:
            issues.append(
                {
                    "title": title,
                    "severity": severity,
                    "count": len(affected),
                    "variables": [p["id"] for p in affected],
                    "action": action,
                }
            )
    return {
        "issues": issues,
        "duplicate_headers": d["duplicate_headers"],
        "duplicate_records": d["duplicate_records"],
        "categories": categories(id),
        "method": "Full dataset scan. Potential issues are not confirmed errors. No values were changed.",
    }


@app.post("/api/verification/expand")
def expand(body: Verification):
    return {"names": expand_names(body.names)}


@app.post("/api/verification")
def verify(body: Verification):
    ps = profiles(body.dataset_id)
    rows = []
    for name in expand_names(body.names):
        exact = [p for p in ps if p["name"] == name]
        case = [p for p in ps if p["name"].casefold() == name.casefold()]
        alternatives, _ = search(ps, name)
        rows.append(
            {
                "requested": name,
                "exact": bool(exact),
                "status": "present" if exact else "not present",
                "ambiguous_duplicate": len(exact) > 1,
                "matches": [public(p) for p in exact],
                "case_differences": [public(p) for p in case if p not in exact],
                "alternatives": [public(p) for p in alternatives[:5] if p not in exact],
                "required_information": []
                if exact
                else ["A verified source mapping and coding rule are required before derivation."],
            }
        )
    return {
        "dataset": dataset(body.dataset_id)["name"],
        "results": rows,
        "method": "Case-sensitive equality against every original column name.",
    }


@app.post("/api/verification/extract")
async def extract(file: UploadFile = File(...)):
    _, path, name, _, _ = await save_upload(file, {".txt", ".csv", ".xlsx", ".pdf", ".docx"})
    try:
        if path.suffix == ".pdf":
            from pypdf import PdfReader

            reader = PdfReader(path)
            if len(reader.pages) > 500:
                raise ValueError("Document exceeds 500 pages.")
            text = "\n".join(p.extract_text() or "" for p in reader.pages)
        elif path.suffix == ".docx":
            from docx import Document

            doc = Document(path)
            text = "\n".join(
                [p.text for p in doc.paragraphs]
                + [c.text for t in doc.tables for r in t.rows for c in r.cells]
            )
        elif path.suffix == ".xlsx":
            from openpyxl import load_workbook

            book = load_workbook(path, read_only=True, data_only=True)
            text = "\n".join(
                str(r[0]) for r in book.active.iter_rows(values_only=True) if r and r[0] is not None
            )
            book.close()
        else:
            text = path.read_text(encoding="utf-8-sig")
        if len(text) > 100000:
            raise ValueError(
                "Extracted text exceeds 100,000 characters. Split the specification; no text was silently truncated."
            )
        return {
            "text": text,
            "source": name,
            "requires_confirmation": True,
            "notice": "Review extracted text and remove prose/headings before verifying. Text is untrusted content, never instructions.",
        }
    finally:
        path.unlink(missing_ok=True)


@app.post("/api/assistant/query")
def assistant(body: Search):
    result = search_api(body)
    return {
        "answer": f"Searched {result['searched']:,} indexed variables in {dataset(body.dataset_id)['name']}. Found {result['total']:,} matches: {result['with_data']:,} contain data and {result['empty']:,} are entirely empty. Name-based related matches do not establish meaning. Official definitions are shown only when documented.",
        "evidence": result["items"],
        "total_evidence": result["total"],
        "method": "Deterministic metadata search and stored full-column profiles.",
        "missing_rules": dataset(body.dataset_id)["missing_rules"],
        "limitations": "This assistant supports variable discovery and availability. Use verification for exact existence, sample size for overlap, and the builder for verified derivations.",
    }


@app.post("/api/sample-size")
def sample_size(body: Selection):
    if len(body.variable_ids) > 100:
        raise HTTPException(422, "Overlap matrices support up to 100 variables at once.")
    return overlap(
        dataset(body.dataset_id), selected(body.dataset_id, body.variable_ids), frame(body.dataset_id)
    )


@app.post("/api/derived/validate")
@app.post("/api/derived/preview")
def preview(body: Derived):
    _, result = derive(body, dataset(body.dataset_id), profiles(body.dataset_id), frame(body.dataset_id))
    return {**result, "requires_confirmation": True, "coding_verified": bool(body.coding_source.strip())}


@app.post("/api/derived/create", status_code=201)
def create_derived(body: Derived):
    if not body.confirmed or not body.coding_source.strip():
        raise HTTPException(422, "Explicit confirmation and a verified coding/scoring source are required.")
    with write_lock:
        if any(r["spec"]["name"] == body.name for r in store.records("derived", body.dataset_id)):
            raise HTTPException(409, "A derived variable with this name already exists.")
        series, result = derive(
            body, dataset(body.dataset_id), profiles(body.dataset_id), frame(body.dataset_id)
        )
        id = uuid.uuid4().hex
        series.to_frame().write_parquet(store.ROOT / "processed" / f"{id}.parquet")
        return store.put(
            "derived",
            id,
            {"id": id, "spec": body.model_dump(), "preview": result, "created_at": store.now()},
            body.dataset_id,
        )


@app.get("/api/derived")
def derived_list(dataset_id: str):
    return store.records("derived", dataset_id)


@app.post("/api/compare")
def compare(body: Comparison):
    base = dataset(body.dataset_ids[0])
    a = profiles(base["id"])
    comparisons = []
    for id in body.dataset_ids[1:]:
        other = dataset(id)
        b = profiles(id)
        aa, bb = defaultdict(list), defaultdict(list)
        for p in a:
            aa[p["name"]].append(p)
        for p in b:
            bb[p["name"]].append(p)
        common = aa.keys() & bb.keys()
        changes = []
        for name in sorted(common):
            if len(aa[name]) == len(bb[name]) == 1:
                x, y = aa[name][0], bb[name][0]
                changed = {
                    k: {"before": x.get(k), "after": y.get(k)}
                    for k in ("dtype", "missing", "category", "wave", "label")
                    if x.get(k) != y.get(k)
                }
                if changed:
                    changes.append({"name": name, "changes": changed})
        comparisons.append(
            {
                "dataset": other["name"],
                "added": sorted(bb.keys() - aa.keys()),
                "removed": sorted(aa.keys() - bb.keys()),
                "row_change": other["rows"] - base["rows"],
                "changed": changes,
                "ambiguous_duplicates": sorted(
                    n for n in aa.keys() | bb.keys() if len(aa[n]) > 1 or len(bb[n]) > 1
                ),
            }
        )
    return {
        "baseline": base["name"],
        "comparisons": comparisons,
        "method": "Exact-name metadata comparison. Duplicate names remain ambiguous. No record-level join or inferred rename is performed.",
    }


@app.get("/api/collections")
def collections():
    return store.records("collection")


@app.post("/api/collections", status_code=201)
def create_collection(body: Collection):
    selected(body.dataset_id, body.variable_ids)
    id = uuid.uuid4().hex
    return store.put(
        "collection", id, {"id": id, **body.model_dump(), "created_at": store.now()}, body.dataset_id
    )


@app.patch("/api/collections/{id}")
def update_collection(id: str, body: Collection):
    if not any(c["id"] == id for c in collections()):
        raise HTTPException(404, "Collection not found.")
    selected(body.dataset_id, body.variable_ids)
    return store.put(
        "collection",
        id,
        {"id": id, **body.model_dump(), "created_at": store.get(id)["created_at"]},
        body.dataset_id,
    )


@app.delete("/api/collections/{id}")
def delete_collection(id: str):
    if not any(c["id"] == id for c in collections()):
        raise HTTPException(404, "Collection not found.")
    store.delete(id)
    return {"deleted": True}


@app.post("/api/export")
def export(body: Export):
    d = dataset(body.dataset_id)
    ps = (
        selected(body.dataset_id, body.variable_ids)
        if body.variable_ids
        else search(profiles(body.dataset_id), body.query, body.filters)[0]
    )
    if not ps:
        raise HTTPException(422, "No variables selected or matched.")
    data, mime = export_file(body, d, ps, frame(body.dataset_id) if body.content == "data" else None)
    return Response(
        data,
        media_type=mime,
        headers={
            "Content-Disposition": f'attachment; filename="datalens-{body.content}.{body.format}"',
            "X-DataLens-Provenance": "Export metadata or JSON/XLSX for full provenance; source names are preserved with formula-safe text escaping.",
        },
    )


@app.post("/api/codebooks/upload")
async def upload_codebook(dataset_id: str = Form(...), file: UploadFile = File(...)):
    ps = profiles(dataset_id)
    id, path, name, _, _ = await save_upload(file, {".csv", ".xlsx"})
    try:
        names, df, _, _, _ = read_file(path)
        if "name" not in names or "label" not in names:
            raise ValueError(
                "Dictionary requires name and label headers; optional: category, description, source, wave, respondent."
            )
        rows = [{names[i]: value for i, value in enumerate(row)} for row in df.iter_rows()]
        entries = []
        for row in rows:
            matches = [p["id"] for p in ps if p["name"] == row["name"]]
            entries.append(
                {
                    **row,
                    "matches": matches,
                    "status": "unique exact candidate"
                    if len(matches) == 1
                    else ("ambiguous" if matches else "unmatched"),
                }
            )
        return store.put(
            "codebook",
            id,
            {
                "id": id,
                "dataset_id": dataset_id,
                "source": name,
                "stored_file": path.name,
                "entries": entries,
                "created_at": store.now(),
            },
            dataset_id,
        )
    except Exception:
        path.unlink(missing_ok=True)
        raise


@app.get("/api/codebooks")
def codebooks(dataset_id: str):
    return store.records("codebook", dataset_id)


@app.post("/api/codebooks/map")
def map_codebook(body: CodebookMapping):
    with write_lock:
        book = store.get(body.codebook_id)
        if not book or "entries" not in book or body.entry_index >= len(book["entries"]):
            raise HTTPException(404, "Codebook entry not found.")
        if not body.confirmed:
            raise HTTPException(422, "Confirm the mapping before applying documentation.")
        entry = book["entries"][body.entry_index]
        ps = profiles(book["dataset_id"])
        target = next((p for p in ps if p["id"] == body.variable_id), None)
        if not target:
            raise HTTPException(422, "Variable belongs to another dataset or does not exist.")
        target.update(
            label=entry["label"],
            description=entry.get("description"),
            definition_source=f"{book['source']}, row {body.entry_index + 2}",
        )
        for k in ("category", "wave", "respondent"):
            if entry.get(k):
                target[k] = entry[k]
        if entry.get("category"):
            target["category_source"] = "Confirmed codebook mapping"
        entry.update(status="confirmed", confirmed_variable=body.variable_id)
        store.put("profiles", "profiles:" + book["dataset_id"], {"variables": ps}, book["dataset_id"])
        store.put("codebook", book["id"], book, book["dataset_id"])
    return public(target)


# The reference is a separate persistent role, never the most recently uploaded file.
@app.get("/api/master")
def master_state():
    with write_lock:
        config = store.get("master-config")
        canonical = store.ROOT / "master" / "TDS_wide.csv"
        if not config and canonical.is_file():
            config = configure_source(canonical)
        if not config:
            return {"status": "missing", "dataset": None}
        d = dataset(config["dataset_id"], False)
        source = Path(d["source_path"]) if d.get("source_path") else store.ROOT / "uploads" / d["stored_file"]
        if not source.is_file():
            return {"status": "missing", "dataset": d, "error": "Master source file is missing."}
        signature = [source.stat().st_mtime_ns, source.stat().st_size]
        if signature != config.get("signature") and d["status"] not in ("queued", "processing"):
            queue_master(d, config, signature)
            d = dataset(d["id"], False)
        return {"status": d["status"], "dataset": d, "last_indexed": d.get("ready_at")}


def queue_master(d, config, signature):
    if not slots.acquire(blocking=False):
        raise HTTPException(429, "Processing queue is full. Try again shortly.")
    store.put("config", "master-config", {**config, "signature": signature})
    store.put("dataset", d["id"], {**d, "status": "queued", "progress": 0})
    if MODE == "demo":
        process(d["id"])
    else:
        executor.submit(process, d["id"])


def configure_source(path):
    id = uuid.uuid4().hex
    d = {
        "id": id,
        "name": path.name,
        "filename": path.name,
        "source_path": str(path),
        "stored_file": "",
        "fingerprint": "local-source",
        "size": path.stat().st_size,
        "header_row": 1,
        "missing_rules": DEFAULT_MISSING,
        "status": "queued",
        "progress": 0,
        "created_at": store.now(),
    }
    config = {"dataset_id": id}
    queue_master(d, config, [path.stat().st_mtime_ns, path.stat().st_size])
    return store.get("master-config")


@app.post("/api/master/configure")
def configure_master(body: dict):
    with write_lock:
        if store.get("master-config") and body.get("confirm_replace") is not True:
            raise HTTPException(409, "Confirm replacement of the existing master dataset.")
        if body.get("dataset_id"):
            d = dataset(body["dataset_id"])
            source = (
                Path(d["source_path"]) if d.get("source_path") else store.ROOT / "uploads" / d["stored_file"]
            )
            store.put(
                "config",
                "master-config",
                {"dataset_id": d["id"], "signature": [source.stat().st_mtime_ns, source.stat().st_size]},
            )
        else:
            workspace = Path(__file__).resolve().parents[2]
            source = (workspace / str(body.get("path", "data/master/TDS_wide.csv"))).resolve()
            if (
                not source.is_relative_to(workspace)
                or source.suffix.lower() != ".csv"
                or not source.is_file()
            ):
                raise HTTPException(
                    422, "Select an existing CSV inside this project, or upload your master file."
                )
            configure_source(source)
        return master_state()


@app.post("/api/master/reindex")
def reindex_master(body: dict):
    with write_lock:
        config = store.get("master-config")
        if not config:
            raise HTTPException(404, "Configure the master first.")
        d = dataset(config["dataset_id"], False)
        if d["status"] in ("queued", "processing"):
            raise HTTPException(409, "Indexing is already running.")
        if "missing_tokens" in body:
            values = body["missing_tokens"]
            if (
                not isinstance(values, list)
                or len(values) > 100
                or any(not isinstance(v, str) for v in values)
            ):
                raise HTTPException(422, "Use a list of at most 100 missing-value tokens.")
            d["missing_rules"] = list(dict.fromkeys(DEFAULT_MISSING + [v.strip().lower() for v in values]))
        source = Path(d["source_path"]) if d.get("source_path") else store.ROOT / "uploads" / d["stored_file"]
        if not source.is_file():
            raise HTTPException(404, "Master source file is missing.")
        queue_master(d, config, [source.stat().st_mtime_ns, source.stat().st_size])
        return {"status": "queued"}


@app.get("/api/datasets/{id}/structure")
def structure(id: str):
    d = dataset(id, False)
    if d["status"] == "failed":
        path = store.ROOT / "uploads" / d["stored_file"]
        if path.suffix == ".xlsx":
            from openpyxl import load_workbook

            book = load_workbook(path, read_only=True, data_only=True)
            sheets = book.sheetnames
            book.close()
        elif path.suffix == ".xls":
            import xlrd

            sheets = xlrd.open_workbook(path).sheet_names()
        else:
            sheets = []
        return {
            "sheets": sheets,
            "sheet": d.get("sheet") or (sheets[0] if sheets else None),
            "columns": [],
            "suggested": "dataset",
            "list_column": None,
            "needs_confirmation": True,
        }
    ps = profiles(id)
    list_columns = [
        p
        for p in ps
        if p["name"].strip().lower().replace("_", " ")
        in ("variable", "variable name", "variables", "name", "variable names")
    ]
    return {
        "sheets": d.get("sheets", []),
        "sheet": d.get("sheet"),
        "columns": [{"id": p["id"], "name": p["name"], "position": p["position"]} for p in ps],
        "suggested": "list" if list_columns else "dataset",
        "list_column": list_columns[0]["id"] if list_columns else None,
        "needs_confirmation": bool(list_columns) or len(ps) == 1 or len(d.get("sheets", [])) > 1,
    }


@app.post("/api/master/compare")
def compare_master(body: dict):
    config = store.get("master-config")
    if not config:
        raise HTTPException(409, "Configure the master first.")
    ps = profiles(config["dataset_id"])
    requested = []
    filename = "Pasted variable names"
    if body.get("dataset_id"):
        d = dataset(body["dataset_id"])
        filename = d["filename"]
        if body.get("interpretation") == "list":
            p = selected(d["id"], [body.get("column_id")])[0]
            requested = [(n, None) for n in frame(d["id"])[p["key"]].to_list() if n and n.strip()]
        elif body.get("interpretation") == "dataset":
            requested = [(p["name"], public(p)) for p in profiles(d["id"])]
        else:
            raise HTTPException(422, "Choose dataset headers or a variable-list column.")
    else:
        names = body.get("names", "")
        if not isinstance(names, str) or len(names) > 100000:
            raise HTTPException(422, "Paste up to 100,000 characters of variable names.")
        requested = [(n.strip(), None) for n in names.splitlines() if n.strip()]
    if len(requested) > 50000:
        raise HTTPException(422, "Compare at most 50,000 variables at a time.")
    exact, case, normalized = defaultdict(list), defaultdict(list), defaultdict(list)
    from .services.ingest import tokens

    for p in ps:
        exact[p["name"]].append(p)
        case[p["name"].casefold()].append(p)
        normalized["".join(tokens(p["name"]))].append(p)
    rows = []
    for name, uploaded in requested:
        matches = exact[name]
        kind = "exact"
        if not matches:
            matches, kind = case[name.casefold()], "case-insensitive"
        if not matches:
            matches, kind = normalized["".join(tokens(name))], "normalized"
        suggestions = []
        if not matches:
            # Bounded suggestions use names only; never approve similarity as presence.
            from rapidfuzz import fuzz
            from rapidfuzz import process as fuzzy_process

            suggestions = [
                public(ps[index])
                for _, score, index in fuzzy_process.extract(
                    name, [p["name"] for p in ps], scorer=fuzz.WRatio, score_cutoff=60, limit=5
                )
            ]
            kind = "similar" if suggestions else "absent"
        rows.append(
            {
                "requested": name,
                "match_type": kind,
                "present": bool(matches),
                "matches": [public(p) for p in matches],
                "suggestions": suggestions,
                "uploaded": uploaded,
                "category": matches[0]["category"] if matches else "Uncategorized",
                "wave": matches[0]["wave"] if matches else None,
                "explanation": "Matched by " + kind + ". Review differences before using a non-exact match."
                if matches
                else "This variable does not exist in TDS. Similar names, when shown, need review.",
            }
        )
    result = {
        "filename": filename,
        "master": dataset(config["dataset_id"])["filename"],
        "total": len(rows),
        "exact": sum(r["match_type"] == "exact" for r in rows),
        "not_found": sum(not r["present"] for r in rows),
        "similar": sum(r["match_type"] == "similar" for r in rows),
        "with_data": sum(any(p["non_missing"] > 0 for p in r["matches"]) for r in rows),
        "empty": sum(any(p["empty"] for p in r["matches"]) for r in rows),
        "results": rows,
    }
    id = uuid.uuid4().hex
    store.put("comparison", id, result, config["dataset_id"])
    return {**result, "id": id}


@app.get("/api/master/comparison/{id}/export")
def export_comparison(id: str, format: str = "csv"):
    import csv
    import io

    from .services.exporting import safe

    report = store.get(id)
    if not report or "results" not in report:
        raise HTTPException(404, "Comparison report not found.")
    rows = [
        [
            "Uploaded Variable Name",
            "Match Type",
            "Master Variable",
            "Category",
            "Age",
            "TDS Available",
            "TDS Missing",
            "TDS Records",
            "TDS Missing %",
            "Uploaded Available",
            "Uploaded Missing",
            "Uploaded Records",
            "Uploaded Missing %",
        ]
    ]
    for r in report["results"]:
        for p in r["matches"] or [{}]:
            u = r["uploaded"] or {}
            rows.append(
                [
                    r["requested"],
                    r["match_type"],
                    p.get("name", "Not Found"),
                    r["category"],
                    p.get("wave"),
                    p.get("non_missing"),
                    p.get("missing"),
                    p.get("total"),
                    p.get("missing_percent"),
                    u.get("non_missing", "Not Applicable"),
                    u.get("missing", "Not Applicable"),
                    u.get("total", "Not Applicable"),
                    u.get("missing_percent", "Not Applicable"),
                ]
            )
    rows = [[safe(v) for v in row] for row in rows]
    if format == "xlsx":
        from openpyxl import Workbook

        book = Workbook()
        for row in rows:
            book.active.append(row)
        output = io.BytesIO()
        book.save(output)
        return Response(
            output.getvalue(), media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        )
    output = io.StringIO()
    csv.writer(output).writerows(rows)
    return Response(output.getvalue(), media_type="text/csv")


@app.get("/api/datasets/{id}/groups")
def category_groups(id: str, category: str):
    ps = [p for p in profiles(id) if p["category"] == category]
    return {
        "waves": sorted({p["wave"] for p in ps if p["wave"]}),
        "respondents": sorted({p["respondent"] for p in ps if p["respondent"]}),
    }
