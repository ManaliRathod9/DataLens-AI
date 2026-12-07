# Architecture
Next.js App Router provides an accessible metadata workspace. FastAPI owns all dataset calculations. SQLite via SQLAlchemy stores dataset manifests, column profiles, collections and transformation provenance. Uploaded bytes are immutable; generated UUID filenames never use user paths. Parsed data is stored in column-oriented Parquet using stable c0, c1… identifiers; original names live in metadata, so duplicate headers survive.

All public browser traffic uses a same-origin Next.js /api proxy. The backend accepts configured loopback origins, enforces a local application token when configured, and never serves its data directory. Defaults prohibit third-party AI, analytics and cloud sync. Aggregates and metadata, rather than participant records, go to the UI. Explicit selected-data export is the exception.

Parsing and profiling run in background jobs with persisted state and incremental progress. Search uses cached profiles, token normalization, fuzzy retrieval, synonyms and TF-IDF. Meaning inferred from names is never an official definition. Missing rules are fixed at ingestion and included in exports. Derived rules are validated structured operations, stored separately from source data.

The initial schema is created at startup. Schema migrations, multi-user authorization and public hosting are outside this local deployment. SQLite WAL supports local concurrent reads; a bounded worker queue avoids unbounded simultaneous ingestion. Resource limits apply to upload bytes, archive expansion and parser dimensions. Wide datasets require sufficient memory: profiling is column-oriented but parsing materializes a dataframe.

## Persistent master and simplified workflows (December 2026)

SQLite's existing record store contains a `master-config` record pointing to one dataset ID and a source size/mtime signature. `GET /api/master` discovers the canonical local CSV when unconfigured, recovers the persisted reference after restart and queues changed sources for full reindexing. Existing workspace CSV paths are constrained to the workspace after symlink resolution. Upload configuration references the immutable saved original without another copy. The source is never changed by profiling, comparison or export. The master cannot be deleted through dataset deletion. Replacement requires `confirm_replace: true`.

The existing bounded executor performs full scans, writes local Parquet and profile metadata, and exposes progress. Header-only tables retain columns and No Records status. Missing-rule changes queue reindexing. Category/wave corrections persist separately by stable column ID and original name, and are reapplied only if that name still occupies the same position.

Primary routes bind to the master ID, while More Tools retains the general dataset selector and advanced version comparison. No reference or comparison state is persisted in browser storage. Search uses cached profile metadata, never participant rows. Pagination and table virtualization bound rendered search/category rows.

`/datasets/{id}/structure` exposes header metadata and worksheet names, with a conservative dictionary-name-column heuristic. `/master/compare` receives explicit interpretation, extracts requested names from headers or a selected list column, and indexes master names for exact/case/normalized matching. Fuzzy candidates remain suggestions. Uploaded and master profiles stay separate. Reports are stored locally and exported using formula-safe CSV/XLSX. Comparison responses currently return all metadata rows; the UI paginates 100 rows at a time. Raw participant frames never enter the browser.

New endpoints: GET `/master`; POST `/master/configure`, `/master/reindex`, `/master/compare`; GET `/master/comparison/{id}/export`, `/datasets/{id}/structure`, `/datasets/{id}/groups`. Existing endpoints and advanced tools remain available. Optional embeddings/OCR and automatic derivation inference are not enabled.
