# API documentation

FastAPI publishes the authoritative OpenAPI schema at `/docs` and `/openapi.json`. All errors use `{"error":{"message":"..."}}`. Search lists use `offset` and `limit`; limits are explicit and the response always includes total matches.

Core routes:

- `GET /health`, `GET /api/settings`
- `POST /api/datasets/upload`, `GET /api/datasets`, `GET|PATCH|DELETE /api/datasets/{id}`
- `POST /api/datasets/{id}/cancel|retry`, `GET /api/datasets/{id}/summary|variables|categories|quality|heatmap`
- `POST /api/search`, `POST /api/search/selection`, `GET /api/history`
- `GET|PATCH /api/variables/{id}`
- `POST /api/verification`, `/api/verification/expand`, `/api/verification/extract`
- `POST /api/codebooks/upload|map`, `GET /api/codebooks`
- `POST /api/assistant/query`, `/api/sample-size`, `/api/compare`
- `POST /api/derived/validate|preview|create`, `GET /api/derived`
- `GET|POST /api/collections`, `PATCH|DELETE /api/collections/{id}`
- `POST /api/export`

Upload is multipart form data. `missing_tokens` is a JSON array; numeric sentinels are opt-in. A `202` response contains a job ID; poll the dataset status until `ready` or `failed`. Raw values are absent from metadata APIs. `GET /api/variables/{id}?include_values=true` explicitly reveals low-cardinality aggregate frequencies. Raw rows are available only through an explicit `content: "data"` export.

## Persistent master and comparison

- `GET /api/master`: configured reference, state and last indexing date; automatically detects source-file changes.
- `POST /api/master/configure`: `{ "dataset_id": "..." }` for an existing ready upload, or `{ "path": "data/master/TDS_wide.csv" }` for a workspace CSV. An existing master requires `confirm_replace: true`.
- `POST /api/master/reindex`: `{}` to refresh, or `{ "missing_tokens": ["-999"] }` to refresh with explicit additional missing tokens.
- `GET /api/datasets/{id}/structure`: header IDs/positions, worksheet names and suggested dataset/list interpretation; failed Excel indexing still exposes worksheet names for recovery.
- `POST /api/master/compare`: `{ "dataset_id": "...", "interpretation": "dataset" }`, `{ "dataset_id": "...", "interpretation": "list", "column_id": "...:c0" }`, or `{ "names": "ExactName\nAnotherName" }`. Returns a locally stored report ID and independent uploaded/master profiles. Similar suggestions never set `present`.
- `GET /api/master/comparison/{id}/export?format=csv|xlsx`: metadata report only.
- `GET /api/datasets/{id}/groups?category=...`: detected waves and respondents for a category.
- `POST /api/export`: existing content choices plus `missing` and `categories` summaries.
