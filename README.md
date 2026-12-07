# DataLens AI

**Find your data. Understand your data. Trust your data.**

DataLens AI is an intelligent research data discovery platform that simplifies dataset exploration, variable verification, missing-value analysis, and dataset comparison through a user-friendly interface.

## Features

- Natural-language variable search
- Automatic variable categorization
- Missing-value and data availability analysis
- Assessment-age and respondent grouping
- CSV and Excel dataset comparison
- Variable selection and report export
- Local-first research data privacy

## Tech Stack

- **Frontend:** Next.js, React, TypeScript, Tailwind CSS
- **Backend:** Python, FastAPI
- **Data Processing:** Polars, Pandas
- **Database:** SQLite
- **Deployment:** Vercel Services

## Data Privacy

Confidential research datasets remain local. The deployed browser workspace is intended for authorized TDS research files and does not transmit selected CSV contents.

## Research Workspace

The deployed Home page provides Private Browser Workspace. An authorized researcher can select a CSV and process it in a Web Worker without sending raw records to the backend. Optional IndexedDB persistence stores metadata and profiles only after explicit consent. Browser storage is device-specific and is not an institutionally approved secure database. The removal action clears saved metadata. The browser path supports CSV profiling, search, local comparison, and profile export. Excel, SPSS, Parquet, codebook ingestion, and advanced backend research tools remain server-backed.

## Future shared research deployment

A shared real-dataset deployment requires institution-approved hosting, private encrypted object storage, a private database, authentication, role-based access control, encryption in transit and at rest, audit logging, access revocation, and retention/deletion controls. This repository does not provision that infrastructure or upload research records. Institutional approval and a separate security review are required before implementation.

## Developer

**Manali Rathod** | [GitHub](https://github.com/ManaliRathod9)
