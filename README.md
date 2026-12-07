# DataLens AI — TDS variable explorer

Find, understand, and verify research variables without searching through thousands of spreadsheet columns.

## Configure the real master

Use your authorized `TDS_wide.csv`; no real research dataset is included. Place it at `data/master/TDS_wide.csv` before startup for automatic configuration. To avoid copying an existing workspace CSV, enter its project-relative path in **Home → Set up your master dataset once → Use local CSV**. You can also select a CSV on Home and confirm **Use this file as the master** after indexing. The reference persists in the local SQLite database. Replacement requires explicit confirmation; comparison uploads do not change it.

The five main sections are **Home**, **Find Variables**, **Browse Categories**, **Upload & Compare**, and **Export Results**. Availability is calculated automatically. Advanced tools remain under **More Tools**. Read [the user guide](docs/USER_GUIDE.md) and [current validation and limitations](IMPLEMENTATION_STATUS.md).

## Local setup

Prerequisites: Node.js 20.9 or newer, npm, Python 3.11 or newer, and `uv`. The validated local versions were Node 22.14 and Python 3.13.

macOS/Linux:

```bash
uv sync --project backend
cd frontend && npm install && cd ..
cp .env.example .env
backend/.venv/bin/uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000 --no-access-log
```

In a second terminal:

```bash
cd frontend
npm run dev
```

Open `http://127.0.0.1:3000`. API documentation is at `http://127.0.0.1:8000/docs`.

Windows PowerShell:

```powershell
uv sync --project backend
Set-Location frontend
npm install
Set-Location ..
backend\.venv\Scripts\uvicorn.exe app.main:app --app-dir backend --host 127.0.0.1 --port 8000 --no-access-log
```

Run `npm run dev` from `frontend` in a second PowerShell window.

## Docker

```bash
docker compose up --build
```

Docker binds the web app and API to `127.0.0.1` and persists local data in `./data`.

## Demo data

Upload `data/samples/SYNTHETIC_research_demo.csv` or the multi-sheet workbook through **My Datasets**. Every identifier and value is invented. Duplicate headers, missing tokens, legitimate zeroes, ambiguous numeric suffixes, repeated waves, and an optional synthetic codebook are included deliberately.

## Vercel deployment

This repository uses Vercel Services with one project and one domain. The root [`vercel.json`](vercel.json) builds `frontend/` as the Next.js service and `backend/` as the FastAPI service. `/api/*` is routed directly to FastAPI and every other path is routed to Next.js, so production requests do not use `localhost:8000`.

Import the repository into Vercel with the **Root Directory** left at the repository root. Do not create separate Vercel projects for the two directories. Add these environment variables for **Production**, **Preview**, and **Development** as appropriate:

```text
DATALENS_MODE=demo
DATALENS_DATA_DIR=/tmp/datalens-demo
DATALENS_MAX_UPLOAD_MB=10
DATALENS_ORIGINS=https://YOUR_PROJECT.vercel.app
```

Public Demo Mode automatically indexes `data/samples/SYNTHETIC_research_demo.csv`, reports `synthetic: true` from `/health`, and rejects uploads. It never reads `data/master/TDS_wide.csv` or accepts research records. The `/tmp` data directory is ephemeral to a serverless instance, so demo changes are not durable. Leave `DATALENS_BACKEND_URL` unset in Vercel because the top-level Services rewrite sends `/api/*` directly to FastAPI. The frontend proxy uses `http://127.0.0.1:8000` only for local development.

Local Research Mode remains the default in `.env.example`. It preserves the existing SQLite, upload, processing, and authorized `data/master/TDS_wide.csv` workflow. It is not suitable for public multi-user hosting because Vercel serverless storage is ephemeral. Persistent research deployment requires an approved external database and object-storage design, followed by a separate security review.

After importing, verify `https://YOUR_PROJECT.vercel.app/health` returns status `ok` and `synthetic: true`, then open the site and confirm the Home page shows the synthetic master. Vercel Services is currently documented as beta. Deployment success must be confirmed from the Vercel deployment and runtime logs.

## Validation

```bash
backend/.venv/bin/pytest -q backend/tests
backend/.venv/bin/ruff check backend
cd frontend
npm run lint
npm run typecheck
npm run build
npm audit
```

## Environment

`DATALENS_DATA_DIR` changes local storage, `DATALENS_MAX_UPLOAD_MB` changes the 100 MB upload limit, `DATALENS_ORIGINS` sets allowed browser origins, and `DATALENS_API_TOKEN` optionally requires a shared local token. `DATALENS_BACKEND_URL` configures the frontend proxy. See `.env.example`.

## Privacy and limitations

Uploaded files and codebook text are treated as untrusted data. Original files remain unchanged. The app does not claim HIPAA, FERPA, GDPR, or IRB compliance. Keep the backend on loopback; public or multi-user use needs authentication and a separate security review.

OCR, semantic embeddings, Ollama/external AI, advanced conditional rule trees, PDF/Word codebook structure extraction, record-level version comparison, cross-dataset participant joins, migration tooling, and automated retention are not enabled. XLS parsing is supported but retains fewer native metadata features than XLSX. Parsing currently materializes a dataset in backend memory; the configured cell limit prevents unbounded ingestion. See [IMPLEMENTATION_STATUS.md](IMPLEMENTATION_STATUS.md) for the exact scope and benchmark.

## Troubleshooting

- **Backend unavailable:** confirm port 8000 is free and `/health` returns `{"status":"ok"}`.
- **Worksheet not found:** enter the exact Excel sheet name or leave it blank for the first sheet.
- **Wrong headers:** set the 1-based header row during upload.
- **Numeric sentinel counted as data:** reupload and explicitly add that missing code. Zero is always data unless source metadata explicitly says otherwise.
- **Frontend build tries an internal Turbopack port:** this project uses `next build --webpack`, which avoids that environment-specific compiler restriction.

The roadmap is to add chunked ingestion for larger-than-memory files, structured questionnaire extraction, user-configurable inference rules, verified identifier-based longitudinal joins, and optional local semantic models.

Frontend workflow tests: build first, install a Playwright Chromium browser if needed, then run `npm --prefix frontend test`. The tests use a temporary synthetic database and refuse to reuse running servers. See [testing instructions](docs/TESTING.md).

The redesigned workspace uses a search-first Overview, a collapsible desktop sidebar and a mobile navigation drawer. Browse Categories, Compare Files and Exports remain one click away. Synthetic browser captures are in [docs/ui-preview](docs/ui-preview/).

Search results support table and grouped views. Comparison details show master and uploaded counts together, using each dataset's own record count.
