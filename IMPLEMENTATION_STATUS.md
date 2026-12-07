# Implementation status

TDS-only runtime correction December 7, 2026. Synthetic data is no longer loaded or exposed by the application runtime. The browser-selected authorized dataset is stored in the shared Zustand master state and drives the global header and overview. Synthetic fixtures remain only in test/demo fixture locations and historical validation notes.

Functionality audit December 7, 2026. Restored the existing variable table and inspector for browser profiles, clickable inferred related variables, browser metadata export, category/wave/availability filters, grouped profiles, fuzzy search, and shared sidebar/overview master state. The complete feature-by-feature status is recorded in `docs/FUNCTIONALITY_AUDIT.md`. Advanced Excel, codebook, heatmap, participant-aware, and raw-record workflows remain backend-dependent or partial in browser-only mode.

Regression audit follow-up December 7, 2026. Playwright web-server ports are configurable through `DATALENS_TEST_BACKEND_PORT` and `DATALENS_TEST_FRONTEND_PORT`. The current sandbox denied binding to loopback ports before browser tests could start. Backend tests and production checks remain passing.

Validated December 1, 2026. This update modifies the existing project; no second application was created. No real TDS dataset was found or profiled. All automated validation used isolated synthetic data.

Pre-publication audit December 7, 2026. Git-eligible files were reviewed for research records, participant information, credentials, local paths, and generated artifacts. No such content was found in eligible source, configuration, documentation, fixtures, or screenshots. Local database files, uploads, processed data, generated exports, caches, environments, dependencies, logs, and temporary artifacts are ignored. The three `SYNTHETIC_*` fixtures match the repository generator and contain invented sample data. Do not publish files that bypass `.gitignore`, especially any real `data/master` source or later uploads.

Vercel Services configuration added December 7, 2026. The root `vercel.json` routes `/api/*` to the FastAPI service and all other paths to Next.js under one deployment. `DATALENS_MODE=demo` uses the verified synthetic CSV from `/tmp` and rejects uploads. Local Research Mode retains SQLite and authorized local master processing. Vercel deployment itself has not been performed in this workspace.

Browser privacy path added December 7, 2026. Private Browser Workspace parses local CSV files in a Web Worker with chunked decoding, preserves duplicate headers and zero values, profiles availability/missingness/categories/waves, supports local search and profile export, and does not call the backend. Public Demo Mode now hides server upload controls. Demo master initialization processes synchronously so it cannot remain queued after a serverless request ends. Excel, SPSS, Parquet, multi-file comparison, and full browser parity with every advanced research tool remain server-backed or unavailable in the browser.

## Implemented correction

- Persistent master role in local SQLite, separate from the active advanced-tool dataset and comparison uploads.
- Canonical `data/master/TDS_wide.csv` discovery; existing workspace CSV configuration without copying; one-time CSV upload setup; explicit master replacement confirmation; protected master deletion; source-change detection, reindexing and last-indexed display.
- Full-row/full-column profiling, cached metadata, exact original names and duplicate IDs, zero preservation, configurable missing tokens, documented SPSS missing codes, full availability totals and header-only No Records status.
- Primary categories from naming families and explicit topic heuristics, inferred assessment patterns/respondents, codebook support inherited from the existing app, and category/age corrections persisted through reindexing when name and position still agree.
- Five primary sections: Home, Find Variables, Browse Categories, Upload & Compare, Export Results. Advanced features, including the original general dataset-version comparison, remain under More Tools.
- Home setup/processing/failure/ready states, actual summary counts, three main actions and a short first-use guide. No implicit demo data or fabricated counts.
- Search with exact/case/keyword/CamelCase/fuzzy/abbreviation/synonym/related-topic retrieval; direct and related results displayed separately; automatic counts, match explanations, group summaries, filters and selection; paginated virtualized six-column table.
- Complete category access with search, with-data filtering, detected age/respondent filtering, group selection and pagination. No former 100-variable category dead end.
- Automatic comparison for unambiguous uploaded dataset headers; explicit dictionary/name-list interpretation, name-column selection, worksheet selection including recovery from an invalid first sheet, and pasted names.
- Exact, case-insensitive, normalized, similar and absent classifications. Similar suggestions never count as presence. Duplicate master matches remain distinct. Master and uploaded counts use independent denominators; name-list participant counts are Not Applicable.
- Comparison summary/filter/detail views, category/age summaries, master-variable selection and CSV/XLSX metadata exports.
- Variable details, hidden-by-default values, availability, copy/select/find-related/export actions, missing rules and category/age corrections.
- Names, verification metadata, missing summary, category summary and explicit participant-column exports; formula protection retained. Source originals remain unchanged.
- Existing codebooks, overlap, structured derivations, collections, quality and deterministic assistant retained.

## Final validation

- Backend: **25 passed**, 4.70 seconds on the final run. One upstream Starlette/httpx deprecation warning.
- Ruff: **passed**.
- Frontend ESLint: **passed**, no warnings.
- Strict TypeScript: **passed**.
- Next.js 16.4.6 production webpack build: **passed**, 17 generated pages plus API proxy.
- Playwright: **1 end-to-end workflow passed**, 10.4 seconds including test runner/server overhead (test itself 5.3 seconds). Covers initial setup, search, browse, CSV comparison, pasted names, selection/export, reload, browser-storage absence and 390px mobile overflow/navigation. Mobile Home screenshot was inspected.
- Browser testing used an installed Chromium executable through `DATALENS_TEST_BROWSER`, because the exact browser revision expected by Playwright was not installed. Local servers used a new temporary synthetic data directory, not the research database.
- Master persistence is also tested from a fresh Python process. Source immutability uses before/after SHA-256 checks. CSV/XLSX report values are checked against independent expected counts.

## Measured performance

Final run of `scripts/benchmark_wide.py`, Python 3.13.7 / Polars 1.44.2 on this Mac:

| Synthetic workload | Measured result |
|---|---:|
| Rows × columns | 1,000 × 15,000 |
| Cells fully profiled | 15,000,000 |
| In-memory fixture generation | 3.204 seconds |
| Full profiling | 8.832 seconds |
| Hybrid search | 0.403 seconds |
| Peak process RSS | 516.0 MiB |

An earlier concurrent-build run measured 14.781 seconds profiling / 0.528 seconds search / 430.5 MiB RSS. These are observations, not guarantees. The benchmark excludes file parsing and comparison uploads. Parsing materializes a dataframe and retains the existing 30-million-cell safety limit.

## Remaining limitations

- Real TDS naming conventions, official categories, age conventions and codebook meanings still require validation with the authorized real file. Bare numeric suffixes are intentionally not assumed to be ages. Topic aliases and categories are inferred, not official scientific definitions.
- Categorization is based on built-in naming/topic rules plus per-variable corrections and codebook mapping; there is no general custom rule-editor UI. Codebook mapping workflows remain advanced.
- No automatic derivability claim is generated without verified rules. Structured derivation remains available in More Tools. OCR, local embeddings, external AI, participant joins and advanced conditional rule trees remain unavailable.
- File-structure detection is heuristic and asks for confirmation for likely lists, one-column files and multi-sheet workbooks. It is not a general document understanding system. Existing PDF/DOCX native-text extraction remains in advanced verification.
- Comparison renders 100 metadata results per page but currently computes/returns the full metadata report in one request. Very large collections of unmatched names can be slower because fuzzy suggestions inspect master names. No full wide-upload/large-comparison benchmark was run.
- File freshness uses modification time and size, not a full content hash on every request. Keep the source stable during indexing; a same-size edit with an intentionally preserved modification time requires manual reindexing.
- Category/age/respondent browsing uses expandable categories and filters rather than a fully nested virtual tree. The browser suite is a smoke test, not a formal WCAG audit or full visual regression suite.
- Public/multi-user deployment still requires authentication, security review and migration planning. Services remain localhost only.

## Files modified or added

- Backend: `backend/app/main.py`, `backend/app/schemas.py`, `backend/app/services/ingest.py`, `backend/app/services/search.py`, `backend/app/services/exporting.py`.
- Backend tests: `backend/tests/test_core.py`, `backend/tests/test_master.py`.
- Frontend: `frontend/src/components/master-workflow.tsx`, `workspace.tsx`, `shell.tsx`, `variable-table.tsx`; `frontend/src/lib/api.ts`; `frontend/src/app/[section]/page.tsx`; `frontend/src/app/globals.css`; `frontend/package.json`.
- Browser validation: `frontend/playwright.config.ts`, `frontend/tests/workflow.spec.ts`.
- Data/privacy: `data/master/.gitkeep`, `.gitignore`.
- Documentation: `AGENTS.md`, `README.md`, this file, `docs/PRODUCT_REQUIREMENTS.md`, `docs/ARCHITECTURE.md`, `docs/USER_GUIDE.md`, `docs/API_DOCUMENTATION.md`, `docs/TESTING.md`.

## Startup and master configuration

From the project root:

```bash
uv sync --project backend
npm --prefix frontend install
backend/.venv/bin/uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port 8000 --no-access-log
```

In a second terminal at the project root:

```bash
npm --prefix frontend run dev
```

Open `http://127.0.0.1:3000`. Place the authorized CSV at `data/master/TDS_wide.csv` before startup, or configure an existing workspace CSV path on Home, or select a master CSV and confirm after indexing. Never commit the real file. The app remembers the reference across restarts. `DATALENS_DATA_DIR`, when set, changes the canonical root to `<DATALENS_DATA_DIR>/master/TDS_wide.csv`.

## Premium redesign and resume checkpoint

The existing TDS master, backend, and advanced research tools were recovered in place. The parent Git repository lists this project directory as untracked, so project-specific historical diffs are unavailable. The working files were preserved.

Implemented and verified the light workspace shell, local Geist font with its OFL notice, teal and neutral theme tokens, collapsible desktop sidebar, mobile navigation dialog, master status and metrics, search-first Overview, search availability filters and expandable category/age/respondent summaries, refreshed category rows, variable details with technical disclosure, file drop zone, comparison metrics, selection copy, and export review dialog.

Fixed the frontend API proxy to honor configured allowed origins while retaining the default localhost restrictions. Browser tests use separate localhost ports and a temporary synthetic database. The header takes the master filename directly from the master response, including during indexing.

- Backend pytest: **25 passed** with one upstream deprecation warning. Ruff passed.
- Frontend ESLint, strict TypeScript, and Next.js production build passed. Build generated 17 static pages plus the API proxy.
- Playwright: **1 production workflow passed** in **12.0 seconds** (8.6-second test). Verified setup, Teacher Demographics, Door Opening, CBCL and Father searches, grouped results, drawer Escape behavior, category browsing, invalid-file feedback, CSV comparison, pasted names, Excel upload and worksheet control, export download, reload, browser storage, and mobile navigation.
- Overview passed page-level overflow checks at 320, 375, 390, 768, 1024, 1280, 1440, 1920 and 2560 pixels. Reviewed rendered desktop search and Overview and mobile Overview screenshots.
- Synthetic previews are in `docs/ui-preview/`. They include master setup, search and grouped results, categories, variable details, upload, comparison, export review, empty results, error state, and desktop/tablet/mobile Overview. A separate transient loading screenshot and a matched before/after set were not captured.

Modified `frontend/src/components/{shell,workspace,master-workflow}.tsx`, `frontend/src/app/globals.css`, and `frontend/src/app/api/[...path]/route.ts`. Added the local Geist font and license under `frontend/public/fonts/`. Updated browser configuration and test, README, user guide, testing guide, and this status.

Remaining refinements include a dedicated table/group toggle with expand-all controls, independent comparison columns in a full-width detail view, and complete keyboard/contrast, dark-mode, and per-page responsive audits. Excel worksheet parsing is verified in backend tests. The browser flow verifies the Excel upload and visible worksheet selector. Real TDS conventions remain unverified. There was no formal WCAG conformance test. The next visual pass can focus on keyboard navigation and data-heavy pages at narrow widths.

## Redesign follow-through

Added distinct Table view and Grouped view controls, expand/collapse actions, selection by category or assessment age, and available age labels in Browse Categories. Comparison details now open in a keyboard-dismissible dialog with independent master and upload sections. The sections stack on narrow screens. Category summaries expose the detected ages from the same cached metadata used by search.

Updated the workspace and comparison components, shared CSS and frontend API types, backend category summary, browser workflow and user documentation. Ruff and all 25 backend tests passed. ESLint, TypeScript and the production build passed. The existing synthetic layouts remain the basis for visual checks. A matched before-and-after set and formal WCAG conformance audit remain outstanding.

Final Chromium production workflow passed in 14.5 seconds including startup (9.4 seconds for the test). It verified the grouped view and expand-all action, the comparison dialog, and the single-column mobile layout at 390px. The rendered comparison review also surfaced an empty worksheet selector on CSV files. The selector now appears only when worksheets are available. Added loading and desktop/mobile comparison detail captures to the synthetic preview set.
