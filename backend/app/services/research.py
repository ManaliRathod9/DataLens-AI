from collections import Counter

import polars as pl

from .ingest import missing_mask


def clean_frame(dataset, profiles, frame):
    return frame.with_columns(
        [
            pl.when(
                missing_mask(
                    pl.col(p["key"]),
                    dataset["missing_rules"],
                    dataset.get("metadata", {}).get("missing_ranges", {}).get(p["name"]),
                )
            )
            .then(None)
            .otherwise(pl.col(p["key"]))
            .alias(p["key"])
            for p in profiles
        ]
    )


def overlap(dataset, profiles, frame):
    clean = clean_frame(dataset, profiles, frame)
    masks = [clean[p["key"]].is_not_null() for p in profiles]
    matrix = [[int((a & b).sum()) for b in masks] for a in masks]
    patterns = Counter(
        "".join("1" if v else "0" for v in row)
        for row in pl.DataFrame({str(i): m for i, m in enumerate(masks)}).iter_rows()
    )
    return {
        "unit": "rows, not unique participants",
        "total_rows": frame.height,
        "complete_case": sum(count for pattern, count in patterns.items() if "0" not in pattern),
        "at_least_one": sum(count for pattern, count in patterns.items() if "1" in pattern),
        "variables": [
            {"id": p["id"], "name": p["name"], "non_missing": p["non_missing"], "wave": p["wave"]}
            for p in profiles
        ],
        "pairwise": matrix,
        "missing_combinations": dict(patterns),
        "method": "Intersection of non-missing masks using dataset ingestion rules.",
    }


def derive(spec, dataset, profiles, frame):
    by_id = {p["id"]: p for p in profiles}
    if not spec.sources or any(id not in by_id for id in spec.sources):
        raise ValueError("Every source must exist in this dataset.")
    chosen = [by_id[id] for id in spec.sources]
    if any(p["empty"] for p in chosen):
        raise ValueError("A required source is entirely empty.")
    if any(p["name"] == spec.name for p in profiles):
        raise ValueError("This name already exists. Originals cannot be overwritten.")
    clean = clean_frame(dataset, chosen, frame)
    cols = [pl.col(p["key"]).cast(pl.Float64, strict=False) for p in chosen]
    if spec.operation in ("sum", "mean", "reverse", "add", "subtract", "multiply", "divide") and any(
        p["dtype"] != "numeric" for p in chosen
    ):
        raise ValueError("Numeric operations require numeric source variables.")
    available = pl.all_horizontal([pl.col(p["key"]).is_not_null() for p in chosen])
    if spec.operation == "sum":
        expr = pl.sum_horizontal(cols)
    elif spec.operation == "mean":
        expr = pl.mean_horizontal(cols)
    elif spec.operation == "reverse":
        if len(cols) != 1 or spec.minimum is None or spec.maximum is None or spec.minimum >= spec.maximum:
            raise ValueError("Reverse scoring requires one source and a valid verified minimum/maximum.")
        if clean.filter(
            pl.col(chosen[0]["key"]).cast(pl.Float64).is_between(spec.minimum, spec.maximum).not_()
        ).height:
            raise ValueError("Values fall outside the verified scoring range.")
        expr = spec.minimum + spec.maximum - cols[0]
    elif spec.operation in ("add", "subtract", "multiply", "divide"):
        if len(cols) != 2:
            raise ValueError("Arithmetic requires exactly two source variables.")
        a, b = cols
        expr = {
            "add": a + b,
            "subtract": a - b,
            "multiply": a * b,
            "divide": pl.when(b != 0).then(a / b).otherwise(None),
        }[spec.operation]
    else:
        if len(cols) != 1 or not spec.mapping:
            raise ValueError("Recoding requires one source and an explicit value mapping.")
        expr = pl.col(chosen[0]["key"]).replace_strict(spec.mapping, default=None, return_dtype=pl.Float64)
    result = clean.select(pl.when(available).then(expr).otherwise(None).alias("derived"))["derived"]
    return result, {
        "name": spec.name,
        "rows": len(result),
        "non_missing": len(result) - result.null_count(),
        "missing": result.null_count(),
        "distribution": [
            {"value": r[0], "count": r[1]} for r in result.value_counts(sort=True).head(50).iter_rows()
        ],
        "distribution_truncated": result.n_unique() > 50,
        "method": "Complete-source records only. Unmapped recodes and division by zero become missing.",
        "sources": [{"id": p["id"], "name": p["name"]} for p in chosen],
    }
