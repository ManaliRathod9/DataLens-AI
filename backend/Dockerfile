FROM python:3.13-slim
WORKDIR /workspace
COPY backend/pyproject.toml backend/uv.lock ./backend/
RUN pip install --no-cache-dir uv && uv sync --project backend --frozen --no-dev
COPY backend/app ./backend/app
RUN mkdir -p data/uploads data/processed data/exports
EXPOSE 8000
CMD ["backend/.venv/bin/uvicorn", "app.main:app", "--app-dir", "backend", "--host", "0.0.0.0", "--port", "8000"]
