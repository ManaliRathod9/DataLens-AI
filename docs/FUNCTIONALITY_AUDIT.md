# DataLens AI functionality audit

Audit date: December 7, 2026. Scope covered the current source tree, previous Git commits `bbc9bb7`, `c4542fd`, `88cf161`, `8481559`, backend tests, frontend lint/type checks, and the production build. No real TDS file was available in the workspace, so real-dataset calculations remain NOT VERIFIED.

## Runtime and privacy boundary

The production runtime has no synthetic master initialization or synthetic fallback. Browser CSV processing runs in a Web Worker. Raw browser-selected records are not sent to the FastAPI proxy. IndexedDB persistence stores metadata and profiles only after explicit consent. Local Research Mode retains the existing FastAPI and SQLite path.

## Feature audit

| Feature | Expected behavior | Current implementation and test | Status |
|---|---|---|---|
| Overview | Select and process the authorized master, show actual totals and status | Browser Workspace profiles local CSVs and publishes one Zustand master. Backend local master remains available. No real TDS fixture was available for independent totals. | PARTIAL |
| Find Variables | Exact, keyword, fuzzy, related search with filters and table/grouped views | Browser Workspace supports token/fuzzy search, availability/category/wave filters, grouped view, virtualization, and selection. Full backend natural-language search remains separate. | PARTIAL |
| Variable Details | Clickable drawer with actual metadata and availability | Existing inspector is reused. Browser profiles populate it, including related variables, availability, technical details, and local export. | PASS for browser metadata |
| Related Variables | Clickable related results with explanations | Related profiles are derived from shared family/category/respondent and remain clickable. Scientific meaning is labeled inferred. | PARTIAL |
| Browse Categories | Discover, group, filter, select, and export all categories | Existing backend category browser remains available. Browser Workspace provides category filters and grouped profiles. Full category-browser parity for browser-only metadata is not complete. | PARTIAL |
| Compare Files | CSV/Excel/list comparison against the active master | Existing FastAPI comparison remains available in Local Research Mode. Browser Workspace supports local CSV header/profile comparison. Browser Excel comparison is not implemented. | PARTIAL |
| Availability heatmap | Counts/percentages across waves with clickable cells | Backend heatmap remains implemented. Browser-native heatmap is not implemented. | PARTIAL |
| Bulk verification | Pasted/uploaded names, expansion, exact/absent/similar results, export | Existing backend verification routes and UI remain. Browser-native verification parity is not implemented. | PARTIAL |
| Data quality | Missingness, empty, duplicate, constant, mixed-type, and integrity summaries | Backend quality routes remain tested. Browser profiles calculate missingness, empty, constant, unique, and numeric summaries. Full browser quality report is not implemented. | PARTIAL |
| Codebook integration | Parse and map verified definitions and labels | Existing backend codebook upload/mapping remains. Browser codebook integration is not implemented. | PARTIAL |
| Derived variables | Safe validation, preview, provenance, and export | Existing backend structured derivation routes remain covered by tests. Browser-derived variables are not implemented. | PARTIAL |
| Sample size | Available/complete/pairwise/participant-aware calculations | Existing backend sample-size route remains. Browser participant-aware calculations are not implemented. | PARTIAL |
| Dataset version comparison | Added/removed/changed variables and values | Existing backend dataset comparison remains. Browser-native version comparison is not implemented. | PARTIAL |
| Collections | Create, rename, annotate, restore, and export selections | Existing backend collection UI/routes remain. Browser selections persist in Zustand during navigation, but browser collection persistence is not implemented. | PARTIAL |
| Exports | Metadata, selected variables, category, comparison, verification, CSV/XLSX | Existing backend exports remain. Browser metadata/profile CSV export and individual-variable export work. Browser XLSX/raw-record export is not implemented. | PARTIAL |
| Settings | Master, missing rules, persistence, removal, preferences | Local backend settings remain. Browser consent, metadata restore, and metadata removal exist. Browser missing-rule editing and full clear-storage UI are not complete. | PARTIAL |
| Help and guide | Explain setup, NA, search, categories, comparison, export, persistence | README and existing guide cover local setup and privacy. Browser-specific help is incomplete. | PARTIAL |
| Interactive controls | Every visible control performs its advertised action | Lint, type checking, and build pass. Playwright ports are now configurable with `DATALENS_TEST_BACKEND_PORT` and `DATALENS_TEST_FRONTEND_PORT`, but this sandbox denied binding even `127.0.0.1:8000`. | NOT VERIFIED |
| Security | No raw research transmission or synthetic production fallback | Static search found no synthetic runtime references outside test/history material. Browser worker performs local processing. Network behavior requires live browser inspection. | PARTIAL |
| Vercel Services | Combined frontend/backend routing and browser worker loading | `vercel.json` defines separate Next.js/FastAPI services. No live deployment was performed. | NOT VERIFIED |

## Independent calculations and fixture testing

Backend automated tests passed 25/25. Ruff, ESLint, TypeScript, and the Next.js production build passed. Tests use isolated generated fixtures and do not include real research data. A 12,001-column synthetic header fixture was generated during the browser-processing work. Browser memory consumption with thousands of rows and 15,000 populated columns was not measured in a real browser session. Playwright was attempted with configurable ports and was blocked by the execution environment before the server could bind.

## Known limitations

Browser metadata and search are now shared across the application shell and navigation, but advanced pages that depend on backend dataset IDs still require Local Research Mode. Excel, SPSS, Parquet, codebooks, raw-record derivations, participant-aware sample-size calculations, heatmaps, and full browser collection persistence need browser-native implementations before they can be marked PASS. Real TDS validation remains pending because the authorized file was not present in this workspace.
