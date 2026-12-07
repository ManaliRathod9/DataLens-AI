# Testing

Backend tests cover CSV, XLSX sheets and headers, SPSS metadata, Parquet, encoding fallback, malformed and empty input, duplicate headers, zero preservation, configurable sentinels, exact/partial/case/CamelCase/fuzzy/synonym/filter search, no results, wide result sets, waves, respondents, verification expansion, overlap, safe derivation, exports, formula injection, path traversal, prompt-like document text, origins, codebook confirmation, and deletion.

Run:

```bash
backend/.venv/bin/pytest -q backend/tests
backend/.venv/bin/ruff check backend
cd frontend
npm run lint
npm run typecheck
npm run build
npm audit
```

The current frontend validation covers compile-time route/component integration, strict TypeScript, ESLint accessibility-related rules, and the production build. Browser-driven Playwright tests and automated visual regression remain pending.

## Corrected master workflow

`backend/tests/test_master.py` uses isolated synthetic CSV/XLSX fixtures for master persistence (including recovery in a fresh Python process), canonical source refresh, missing-rule changes, correction persistence, immutable source bytes, duplicate header matching, independent denominators, name-list Not Applicable status, failed-first-sheet recovery, summary exports and topic search. Header-only datasets are valid No Records cases.

`frontend/tests/workflow.spec.ts` runs the production build against a newly created temporary backend data directory. It covers first-time setup, search, browse, comparison upload/paste, selection/export, reload, absence of browser persistence and a 390px layout check. It never uses the normal local research database.

```bash
cd frontend
npm run build
npx playwright install chromium
npm run test:e2e
```

If a compatible browser is already installed, `DATALENS_TEST_BROWSER=/absolute/path/to/browser npm run test:e2e` selects it explicitly. The test starts servers on 127.0.0.1:3310 and :8310 and refuses to reuse existing servers. Keep those two test ports available. The suite is a workflow smoke test, not a formal WCAG or visual-regression audit.

The redesign browser suite starts its own servers on 127.0.0.1:3310 and :8310. It captures synthetic previews in `docs/ui-preview/` and checks overview overflow at 320, 375, 390, 768, 1024, 1280, 1440, 1920 and 2560 pixels.
