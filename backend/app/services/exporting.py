import csv
import html
import io
import json
from datetime import datetime, timezone

from openpyxl import Workbook

FIELDS = [
    "name",
    "id",
    "source_file",
    "sheet",
    "position",
    "excel_column",
    "label",
    "definition_source",
    "category",
    "category_source",
    "wave",
    "respondent",
    "dtype",
    "status",
    "total",
    "non_missing",
    "missing",
    "missing_percent",
]


def safe(value):
    if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@", "\t", "\r")):
        return "'" + value
    return value


def export_file(spec, dataset, profiles, frame=None):
    context = {
        "dataset": dataset["name"],
        "source_file": dataset["filename"],
        "fingerprint": dataset["fingerprint"],
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "missing_rules": dataset["missing_rules"],
        "query": spec.query,
        "filters": spec.filters,
        "formula_safety": "Text beginning with formula characters is prefixed with an apostrophe in CSV/XLSX/TXT. JSON preserves exact values.",
    }
    if spec.content == "data":
        headers = [p["name"] for p in profiles]
        rows = list(frame.select([p["key"] for p in profiles]).iter_rows())
    elif spec.content == "categories":
        from collections import defaultdict

        groups = defaultdict(list)
        for p in profiles:
            groups[p["category"]].append(p)
        headers = ["category", "variables", "with_data", "all_na", "available_cells", "missing_cells"]
        rows = [
            [
                category,
                len(ps),
                sum(p["non_missing"] > 0 for p in ps),
                sum(p["empty"] for p in ps),
                sum(p["non_missing"] for p in ps),
                sum(p["missing"] for p in ps),
            ]
            for category, ps in sorted(groups.items())
        ]
    else:
        headers = (
            ["name", "total", "non_missing", "missing", "missing_percent", "status"]
            if spec.content == "missing"
            else ["name"]
            if spec.content == "names"
            else FIELDS
        )
        rows = [[p.get(k) for k in headers] for p in profiles]
    if spec.format == "json":
        return json.dumps(
            {"provenance": context, "columns": headers, "rows": rows}, ensure_ascii=False, indent=2
        ).encode(), "application/json"
    if spec.format in ("csv", "txt"):
        output = io.StringIO()
        writer = csv.writer(output, delimiter="\t" if spec.format == "txt" else ",")
        writer.writerow([safe(v) for v in headers])
        writer.writerows([[safe(v) for v in r] for r in rows])
        return output.getvalue().encode("utf-8-sig"), "text/csv" if spec.format == "csv" else "text/plain"
    if spec.format == "xlsx":
        if len(headers) > 16384 or len(rows) > 1048575:
            raise ValueError(
                "Excel limits exceeded. Export CSV or Parquet-derived JSON instead; no data was truncated."
            )
        book = Workbook()
        summary = book.active
        summary.title = "Summary"
        for k, v in context.items():
            summary.append([k, safe(str(v))])
        sheet = book.create_sheet("Selected Data" if spec.content == "data" else "Variables")
        sheet.append([safe(v) for v in headers])
        for row in rows:
            sheet.append([safe(v) for v in row])
        if spec.content != "data":
            for title, keys in [
                ("Missing Values", ["name", "total", "missing", "missing_percent"]),
                ("Data Dictionary", ["name", "label", "definition_source"]),
            ]:
                ws = book.create_sheet(title)
                ws.append(keys)
                for p in profiles:
                    ws.append([safe(p.get(k)) for k in keys])
        out = io.BytesIO()
        book.save(out)
        return out.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    if spec.content == "data":
        raise ValueError("Participant-level export is available only as CSV, XLSX, JSON or TXT.")
    if spec.format == "html":

        def esc(value):
            return html.escape(str(value if value is not None else ""))

        content = '<!doctype html><html lang="en"><meta charset="utf-8"><title>DataLens report</title><style>body{font:14px system-ui;margin:32px}table{border-collapse:collapse}td,th{padding:8px;border:1px solid #ddd;text-align:left}thead{display:table-header-group}</style><h1>DataLens AI · Variable report</h1>'
        content += (
            "<pre>"
            + esc(json.dumps(context, indent=2))
            + "</pre><table><thead><tr>"
            + "".join("<th>" + esc(k) + "</th>" for k in headers)
            + "</tr></thead><tbody>"
        )
        content += (
            "".join("<tr>" + "".join("<td>" + esc(v) + "</td>" for v in row) + "</tr>" for row in rows)
            + "</tbody></table></html>"
        )
        return content.encode(), "text/html"
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.platypus import LongTable, Paragraph, SimpleDocTemplate, Spacer, TableStyle

    out = io.BytesIO()
    styles = getSampleStyleSheet()
    story = [
        Paragraph("DataLens AI — Variable report", styles["Title"]),
        Paragraph(html.escape(json.dumps(context)), styles["BodyText"]),
        Spacer(1, 16),
    ]
    table_rows = [["Original name", "Column", "Status", "Available", "Missing %"]]
    table_rows += [
        [
            Paragraph(html.escape(p["name"]), styles["BodyText"]),
            p["position"],
            p["status"],
            p["non_missing"],
            p["missing_percent"],
        ]
        for p in profiles
    ]
    table = LongTable(table_rows, colWidths=[360, 70, 90, 90, 90], repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#dff4f1")),
                ("GRID", (0, 0), (-1, -1), 0.3, colors.grey),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ]
        )
    )
    story.append(table)
    SimpleDocTemplate(out, pagesize=landscape(A4), rightMargin=20, leftMargin=20).build(story)
    return out.getvalue(), "application/pdf"
