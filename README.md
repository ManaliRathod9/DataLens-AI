# DataLens AI

**Find your data. Understand your data. Trust your data.**

DataLens AI is a local-first research data discovery and verification platform designed to help researchers, students, and data analysts explore complex datasets without programming or manually searching thousands of spreadsheet columns.

## Key Features

- **Smart Search:** Find exact and related variables using natural language.
- **Automatic Categorization:** Organize variables by topic, assessment age, and respondent.
- **Data Availability:** Automatically identify available values, missing values, and empty columns.
- **Dataset Comparison:** Verify uploaded CSV and Excel files against a master dataset.
- **Variable Explorer:** View variable details and related measures.
- **Export:** Download selected variables and verification reports.
- **Privacy First:** Keep research data local.

## Technology Stack

- **Frontend:** Next.js, React, TypeScript, Tailwind CSS
- **Backend:** Python, FastAPI
- **Data Processing:** Polars, Pandas
- **Database:** SQLite

## Getting Started

### Frontend

```bash
cd frontend
npm install
npm run dev
```

### Backend

```bash
cd backend
uv sync
source .venv/bin/activate
python -m uvicorn app.main:app --port 8000
```

Open `http://localhost:3000` to access the application.

## Data Privacy

Confidential research datasets are not included in this repository. Synthetic datasets are provided for demonstration and testing.

## Developer

**Manali Rathod**

[GitHub](https://github.com/ManaliRathod9)
