"""Measure full profiling and search on a reproducible synthetic wide dataset."""
import json
import platform
import resource
import sys
import time
from pathlib import Path

import polars as pl

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.services.ingest import DEFAULT_MISSING, profile  # noqa: E402
from app.services.search import search  # noqa: E402


def main():
    rows = 1_000
    columns = 15_000
    started = time.perf_counter()
    # Every value is invented. Modulo patterns create complete, partial, and empty columns.
    values = {}
    names = []
    for index in range(columns):
        name = f"SyntheticMeasure{index % 250}Wave{index // 250 + 1}Item{index}"
        names.append(name)
        if index % 101 == 0:
            column = [None] * rows
        else:
            column = [None if (index + row) % 17 == 0 else str((index * 7 + row) % 23) for row in range(rows)]
        values[f"c{index}"] = pl.Series(f"c{index}", column, dtype=pl.String)
    frame = pl.DataFrame(values)
    generated = time.perf_counter()
    dataset = {
        "id": "benchmark",
        "filename": "generated-in-memory",
        "sheet": None,
        "missing_rules": DEFAULT_MISSING,
    }
    profiles = profile(dataset, names, frame, {})
    profiled = time.perf_counter()
    result, _ = search(profiles, "synthetic measure 42 with data")
    searched = time.perf_counter()
    peak_rss = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
    peak_rss_mib = peak_rss / (1024**2 if sys.platform == "darwin" else 1024)
    output = {
        "synthetic": True,
        "rows": rows,
        "columns": columns,
        "cells": rows * columns,
        "generation_seconds": round(generated - started, 3),
        "full_profile_seconds": round(profiled - generated, 3),
        "search_seconds": round(searched - profiled, 3),
        "search_matches": len(result),
        "peak_rss_mib": round(peak_rss_mib, 1),
        "python": platform.python_version(),
        "polars": pl.__version__,
        "platform": platform.platform(),
        "method": "In-memory generation, full scan of all 15,000 columns, then hybrid search. No file I/O.",
    }
    print(json.dumps(output, indent=2))


if __name__ == "__main__":
    main()
