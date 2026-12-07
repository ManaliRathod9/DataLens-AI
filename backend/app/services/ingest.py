import csv
import hashlib
import io
import math
import re
import zipfile
from collections import Counter
from pathlib import Path

import polars as pl
from charset_normalizer import from_bytes
from openpyxl import load_workbook
from openpyxl.utils import get_column_letter

DEFAULT_MISSING = ["", "na", "n/a", "nan", "null", "none"]
ALLOWED = {".csv", ".tsv", ".xlsx", ".xls", ".sav", ".zsav", ".parquet"}
MAX_CELLS = 30_000_000


def tokens(text):
    text = re.sub(r"([a-z])([A-Z])", r"\1 \2", text)
    text = re.sub(r"([A-Z]+)([A-Z][a-z])", r"\1 \2", text)
    return re.findall(r"[a-z]+|\d+", text.lower())


def archive_check(path):
    if zipfile.is_zipfile(path):
        with zipfile.ZipFile(path) as z:
            if len(z.infolist()) > 10000 or sum(i.file_size for i in z.infolist()) > 512 * 1024**2:
                raise ValueError("Archive expands beyond the safe limit (512 MiB / 10,000 entries).")
            if any(
                i.file_size > 1024**2 and i.file_size / max(i.compress_size, 1) > 1000 for i in z.infolist()
            ):
                raise ValueError("Suspicious archive compression ratio.")


def read_file(path: Path, sheet=None, header_row=1, delimiter=None):
    suffix = path.suffix.lower()
    metadata = {}
    sheets = []
    selected_sheet = None
    if suffix not in ALLOWED:
        raise ValueError("Unsupported file type.")
    if not path.stat().st_size:
        raise ValueError("The file is empty.")
    archive_check(path)
    if suffix in {".csv", ".tsv"}:
        raw = path.read_bytes()
        try:
            text = raw.decode("utf-8-sig")
            metadata["encoding"] = "utf-8-sig"
        except UnicodeDecodeError:
            guess = from_bytes(raw).best()
            if guess is None:
                raise ValueError("Encoding could not be detected. Convert the file to UTF-8.")
            text = str(guess)
            metadata["encoding"] = guess.encoding
        if "\x00" in text:
            raise ValueError("Invalid binary content in a text dataset.")
        if not delimiter:
            try:
                delimiter = (
                    "\t"
                    if suffix == ".tsv"
                    else csv.Sniffer().sniff(text[:65536], delimiters=",;\t|").delimiter
                )
            except csv.Error:
                delimiter = ","
        reader = csv.reader(io.StringIO(text), delimiter=delimiter, strict=True)
        for _ in range(header_row - 1):
            next(reader, None)
        names = next(reader, [])
        columns = [[] for _ in names]
        for line, row in enumerate(reader, header_row + 1):
            if len(row) != len(names):
                raise ValueError(f"Malformed row {line}: expected {len(names)} cells, received {len(row)}.")
            if line * len(names) > MAX_CELLS:
                raise ValueError("Dataset exceeds the 30 million cell memory safety limit.")
            for col, value in zip(columns, row):
                col.append(value)
        metadata["delimiter"] = delimiter
    elif suffix in {".xlsx", ".xls"}:
        if suffix == ".xlsx":
            book = load_workbook(path, read_only=True, data_only=True)
            sheets = book.sheetnames
            selected_sheet = sheet or sheets[0]
            if selected_sheet not in sheets:
                book.close()
                raise ValueError("Worksheet not found.")
            rows = book[selected_sheet].iter_rows(values_only=True)
        else:
            import xlrd

            book = xlrd.open_workbook(path)
            sheets = book.sheet_names()
            selected_sheet = sheet or sheets[0]
            if selected_sheet not in sheets:
                raise ValueError("Worksheet not found.")
            ws = book.sheet_by_name(selected_sheet)
            rows = (ws.row_values(i) for i in range(ws.nrows))
        try:
            for _ in range(header_row - 1):
                next(rows, None)
            names = [str(x) if x is not None else "" for x in next(rows, [])]
            columns = [[] for _ in names]
            for index, row in enumerate(rows):
                if (index + 1) * len(names) > MAX_CELLS:
                    raise ValueError("Dataset exceeds the 30 million cell memory safety limit.")
                for col, value in zip(columns, row):
                    col.append(None if value is None else str(value))
        finally:
            if suffix == ".xlsx":
                book.close()
    elif suffix == ".parquet":
        lazy = pl.scan_parquet(path)
        names = lazy.collect_schema().names()
        count = lazy.select(pl.len()).collect().item()
        if count * len(names) > MAX_CELLS:
            raise ValueError("Dataset exceeds the 30 million cell memory safety limit.")
        df = lazy.collect()
        columns = [df[n].cast(pl.String).to_list() for n in names]
    else:
        import pyreadstat

        _, meta = pyreadstat.read_sav(str(path), metadataonly=True, output_format="dict")
        if (meta.number_rows or 0) * len(meta.column_names) > MAX_CELLS:
            raise ValueError("Dataset exceeds the 30 million cell memory safety limit.")
        data, meta = pyreadstat.read_sav(str(path), output_format="dict", user_missing=True)
        names = meta.column_names
        columns = [
            [None if v is None or (isinstance(v, float) and math.isnan(v)) else str(v) for v in data[n]]
            for n in names
        ]
        metadata = {
            "labels": meta.column_names_to_labels,
            "value_labels": meta.variable_value_labels,
            "missing_ranges": meta.missing_ranges,
            "definition_source": "SPSS metadata",
        }
    if not names or any(not n.strip() for n in names):
        raise ValueError("Missing column headers. Select the correct header row; no names were invented.")
    if len(names) > 50000:
        raise ValueError("Maximum supported width is 50,000 columns.")
    frame = pl.DataFrame({f"c{i}": pl.Series(f"c{i}", col, dtype=pl.String) for i, col in enumerate(columns)})
    return names, frame, selected_sheet, sheets, metadata


def missing_mask(series, rules, ranges=None):
    mask = series.is_null() | series.str.strip_chars().str.to_lowercase().is_in(rules)
    for value in ranges or []:
        low, high = value["lo"], value["hi"]
        if isinstance(low, (int, float)) and isinstance(high, (int, float)):
            mask = mask | series.cast(pl.Float64, strict=False).is_between(low, high).fill_null(False)
        else:
            mask = mask | series.eq(str(low)).fill_null(False)
    return mask.fill_null(True)


def infer(name):
    ts = tokens(name)
    text = " ".join(ts)
    wave = re.search(r"\b(age|year|month|wave|visit|time|t)\s*(\d+)\b|\b(baseline|follow up)\b", text)
    label = wave.group(0) if wave else None
    family = (text[: wave.start()] + text[wave.end() :]).strip() if wave else text
    respondent = next(
        (
            r
            for r in [
                "primary caregiver",
                "secondary caregiver",
                "parenting partner",
                "mother",
                "father",
                "teacher",
                "child",
                "self",
                "observer",
            ]
            if re.search(r"\b" + r + r"\b", text)
        ),
        None,
    )
    return ts, label, family, respondent


def profile(dataset, names, frame, metadata, progress=lambda _: None):
    rows = frame.height
    rules = dataset["missing_rules"]
    inferred = [infer(n) for n in names]
    prefixes = Counter(" ".join(t[0][:2]) for t in inferred if len(t[0]) >= 2)
    profiles = []
    for i, name in enumerate(names):
        s = frame[f"c{i}"]
        mask = missing_mask(s, rules, metadata.get("missing_ranges", {}).get(name))
        clean = s.filter(~mask)
        nonmissing = len(clean)
        numeric = clean.cast(pl.Float64, strict=False)
        numeric = numeric.filter(numeric.is_finite())
        dtype = "numeric" if nonmissing and len(numeric) == nonmissing else "text"
        ts, wave, family, respondent = inferred[i]
        prefix = " ".join(ts[:2])
        category = prefix.title() if prefixes[prefix] > 1 else (ts[0].title() if ts else "Uncategorized")
        if "teacher" in ts and any(
            t in ts for t in ("demographics", "education", "background", "gender", "experience")
        ):
            category = "Teacher Demographics"
        elif "door" in ts and "opening" in ts:
            category = "Door Opening"
        elif "cbcl" in ts or "brief" in ts:
            category = "CBCL" if "cbcl" in ts else "BRIEF"
        elif ts and ts[0] in ("id", "identifier"):
            category = "Identifiers"
        statistics = None
        if dtype == "numeric":
            statistics = {
                "min": numeric.min(),
                "max": numeric.max(),
                "mean": numeric.mean(),
                "median": numeric.median(),
                "std": numeric.std(),
                "q25": numeric.quantile(0.25),
                "q75": numeric.quantile(0.75),
            }
        unique = clean.n_unique()
        # Frequencies are hidden by default in API responses; explicit opt-in is required.
        frequencies = (
            [{"value": r[0], "count": r[1]} for r in clean.value_counts(sort=True).head(20).iter_rows()]
            if unique <= 50
            else []
        )
        p = {
            "id": f"{dataset['id']}:c{i}",
            "key": f"c{i}",
            "dataset_id": dataset["id"],
            "name": name,
            "label": metadata.get("labels", {}).get(name),
            "definition_source": metadata.get("definition_source")
            if metadata.get("labels", {}).get(name)
            else None,
            "value_labels": metadata.get("value_labels", {}).get(name, {}),
            "source_file": dataset["filename"],
            "sheet": dataset.get("sheet"),
            "position": i + 1,
            "excel_column": get_column_letter(i + 1),
            "category": category,
            "category_source": "Inferred from naming pattern",
            "subcategory": None,
            "wave": wave,
            "wave_source": "Inferred; age unit not established" if wave else None,
            "family": family,
            "respondent": respondent,
            "inference_confidence": "Unverified name-based inference",
            "dtype": dtype,
            "total": rows,
            "non_missing": nonmissing,
            "missing": rows - nonmissing,
            "missing_percent": round((rows - nonmissing) * 100 / rows, 2) if rows else 0,
            "non_missing_percent": round(nonmissing * 100 / rows, 2) if rows else 0,
            "unique": unique,
            "empty": rows > 0 and nonmissing == 0,
            "constant": unique == 1,
            "mixed": 0 < len(numeric) < nonmissing,
            "status": "no_records"
            if not rows
            else "empty"
            if not nonmissing
            else ("complete" if nonmissing == rows else "partial"),
            "statistics": statistics,
            "frequencies": frequencies,
            "tokens": ts,
        }
        profiles.append(p)
        if i % 250 == 0:
            progress(round((i + 1) * 100 / len(names)))
    hashes = [
        hashlib.sha256(frame[f"c{i}"].fill_null("\x00").str.join("\x1f").item().encode()).hexdigest()
        for i in range(len(names))
    ]
    counts = Counter(hashes)
    for p, fingerprint in zip(profiles, hashes):
        p["potential_duplicate_measure"] = counts[fingerprint] > 1
    return profiles
