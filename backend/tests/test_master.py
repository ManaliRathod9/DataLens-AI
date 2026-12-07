"""Synthetic independent expectations for the simplified master workflows."""

import csv
import hashlib
import io
import time
from pathlib import Path

from openpyxl import Workbook, load_workbook
from test_core import ingest

from app import store
from app.main import master_state
from app.services.ingest import DEFAULT_MISSING, profile, read_file
from app.services.search import search


def wait_master(client):
    for _ in range(400):
        state = client.get("/api/master").json()
        if state["status"] not in ("queued", "processing"):
            return state
        time.sleep(0.02)
    raise AssertionError("Master did not finish")


def test_header_only_is_no_records(client, tmp_path):
    path = tmp_path / "empty.csv"
    path.write_text("Zero,Zero,Empty\n")
    d = ingest(client, path)
    ps = client.get(f"/api/datasets/{d['id']}/variables").json()["items"]
    assert len(ps) == 3
    assert all(p["status"] == "no_records" and p["total"] == 0 and not p["empty"] for p in ps)
    summary = client.get(f"/api/datasets/{d['id']}/summary").json()
    assert summary["with_data"] == summary["empty"] == summary["missing_cells"] == 0


def test_master_persistence_comparison_and_exports(client, tmp_path):
    path = tmp_path / "TDS_wide.csv"
    path.write_text(
        "TeacherEducationAge30,DoorOpeningAge36,Empty,Zero,Dup,Dup\n12,0,NA,0,1,\n,2,,0,2,\n18,4, ,0,3,\n"
    )
    before = hashlib.sha256(path.read_bytes()).hexdigest()
    d = ingest(client, path)
    response = client.post("/api/master/configure", json={"dataset_id": d["id"], "confirm_replace": True})
    assert response.status_code == 200
    assert master_state()["dataset"]["id"] == d["id"]
    # A fresh SQLAlchemy session recovers the reference instead of a browser selection.
    store.engine.dispose()
    assert master_state()["dataset"]["id"] == d["id"]
    import subprocess
    import sys

    recovered = subprocess.run(
        [sys.executable, "-c", "from app.main import master_state; print(master_state()['dataset']['id'])"],
        cwd=Path(__file__).resolve().parents[1],
        capture_output=True,
        text=True,
        check=True,
    )
    assert recovered.stdout.strip() == d["id"]
    summary = client.get(f"/api/datasets/{d['id']}/summary").json()
    assert (summary["rows"], summary["columns"], summary["with_data"], summary["empty"]) == (3, 6, 4, 2)
    assert summary["missing_cells"] == 7 and summary["non_missing_cells"] == 11
    assert client.delete("/api/datasets/" + d["id"]).status_code == 409
    comparison = tmp_path / "comparison.csv"
    comparison.write_text(
        "TeacherEducationAge30,dooropeningage36,Door_Opening_Age36,DoorOpeningAge35,Absent,Dup\n,0,1,2,,0\n9,,1,3,,1\n"
    )
    other = ingest(client, comparison)
    assert master_state()["dataset"]["id"] == d["id"]
    assert client.post("/api/master/configure", json={"dataset_id": other["id"]}).status_code == 409
    report = client.post(
        "/api/master/compare", json={"dataset_id": other["id"], "interpretation": "dataset"}
    ).json()
    rows = report["results"]
    assert [r["match_type"] for r in rows[:4]] == ["exact", "case-insensitive", "normalized", "similar"]
    assert not rows[3]["present"] and not rows[4]["present"]
    assert len(rows[5]["matches"]) == 2
    assert rows[0]["uploaded"]["non_missing"] == 1 and rows[0]["uploaded"]["missing"] == 1
    assert rows[0]["matches"][0]["non_missing"] == 2 and rows[0]["matches"][0]["missing"] == 1
    assert rows[0]["uploaded"]["total"] == 2 and rows[0]["matches"][0]["total"] == 3
    assert rows[0]["category"] == "Teacher Demographics" and rows[0]["wave"] == "age 30"
    assert "frequencies" not in rows[0]["matches"][0]
    exported = client.get(f"/api/master/comparison/{report['id']}/export")
    output = list(csv.reader(io.StringIO(exported.text)))
    assert output[1][0:4] == [
        "TeacherEducationAge30",
        "exact",
        "TeacherEducationAge30",
        "Teacher Demographics",
    ]
    assert output[1][5:9] == ["2", "1", "3", "33.33"]
    book = load_workbook(
        io.BytesIO(client.get(f"/api/master/comparison/{report['id']}/export?format=xlsx").content)
    )
    assert book.active.cell(2, 6).value == 2
    assert hashlib.sha256(path.read_bytes()).hexdigest() == before
    assert client.get("/api/master/configure").status_code == 405
    assert (
        client.post(
            "/api/master/configure", json={"path": "/etc/passwd", "confirm_replace": True}
        ).status_code
        == 422
    )


def test_variable_dictionary_worksheet_and_na(client, tmp_path):
    master = tmp_path / "master.csv"
    master.write_text("CBCLFatherAge54,Zero\nNA,0\n,0\n")
    d = ingest(client, master)
    client.post("/api/master/configure", json={"dataset_id": d["id"], "confirm_replace": True})
    path = tmp_path / "dictionary.xlsx"
    book = Workbook()
    book.active.title = "Instructions"
    book.active.append(["Ignore"])
    book.active.append(["text"])
    sheet = book.create_sheet("Proposed")
    sheet.append(["variable_name", "description"])
    sheet.append(["CBCLFatherAge54", "label"])
    sheet.append(["Unknown", "label"])
    book.save(path)
    other = ingest(client, path, sheet="Proposed")
    structure = client.get(f"/api/datasets/{other['id']}/structure").json()
    assert structure["sheets"] == ["Instructions", "Proposed"]
    assert structure["suggested"] == "list" and structure["needs_confirmation"]
    report = client.post(
        "/api/master/compare",
        json={"dataset_id": other["id"], "interpretation": "list", "column_id": structure["list_column"]},
    ).json()
    assert report["total"] == 2 and report["empty"] == 1
    assert report["results"][0]["uploaded"] is None
    assert report["results"][0]["matches"][0]["missing"] == 2
    assert "Not Applicable" in client.get(f"/api/master/comparison/{report['id']}/export").text
    report = client.post("/api/master/compare", json={"names": "Zero\nUnknown"}).json()
    assert report["exact"] == 1 and report["with_data"] == 1


def test_canonical_refresh_rules_and_corrections(client):
    store.delete("master-config")
    folder = store.ROOT / "master"
    folder.mkdir(exist_ok=True)
    source = folder / "TDS_wide.csv"
    source.write_text("TeacherEducationAge30,Zero\nNA,0\n9,0\n")
    state = wait_master(client)
    assert state["status"] == "ready"
    d = state["dataset"]
    assert d["source_path"] == str(source)
    assert not d["stored_file"]
    client.patch(f"/api/variables/{d['id']}:c0", json={"category": "Corrected", "wave": "age 31"})
    source.write_text("TeacherEducationAge30,Zero\nNA,0\n9,0\n10,0\n")
    state = wait_master(client)
    assert state["dataset"]["rows"] == 3
    p = client.get(f"/api/variables/{d['id']}:c0").json()
    assert p["category"] == "Corrected" and p["wave"] == "age 31"
    assert client.post("/api/master/reindex", json={"missing_tokens": ["9"]}).status_code == 200
    wait_master(client)
    p = client.get(f"/api/variables/{d['id']}:c0").json()
    assert p["missing"] == 2
    assert client.get(f"/api/variables/{d['id']}:c1").json()["non_missing"] == 3
    source.unlink()
    assert client.get("/api/master").json()["status"] == "missing"
    store.delete("master-config")


def test_categories_search_and_all_rows(tmp_path):
    path = tmp_path / "wide.csv"
    names = [
        "TeacherEducationAge30",
        "TeacherExperienceAge36",
        "DoorOpeningAge30",
        "CBCLFatherAge54",
        "Measure123",
    ]
    path.write_text(",".join(names) + "\n" + ("NA,NA,NA,NA,NA\n" * 150) + "0,1,2,3,4\n")
    headers, frame, _, _, metadata = read_file(path)
    ps = profile(
        {"id": "synthetic", "filename": path.name, "missing_rules": DEFAULT_MISSING}, headers, frame, metadata
    )
    assert all(p["non_missing"] == 1 and p["missing"] == 150 for p in ps)
    assert len(search(ps, "Teacher Demographics")[0]) == 2
    assert len(search(ps, "teacher background information")[0]) == 2
    assert search(ps, "door opning")[0][0]["name"] == "DoorOpeningAge30"
    assert search(ps, "Door Opening")[0][0]["name"] == "DoorOpeningAge30"
    related = search(ps, "child behavior")[0]
    assert related[0]["name"] == "CBCLFatherAge54" and related[0]["match_type"] == "related"
    assert ps[-1]["wave"] is None
    assert len({p["id"] for p in ps}) == len(names)


def test_summary_exports_and_failed_first_worksheet(client, tmp_path):
    source = tmp_path / "summary.csv"
    source.write_text("TeacherEducationAge30,TeacherExperienceAge36,Zero\n,2,0\nNA,3,0\n")
    d = ingest(client, source)
    for content in ("categories", "missing"):
        r = client.post("/api/export", json={"dataset_id": d["id"], "content": content, "format": "csv"})
        assert r.status_code == 200
        rows = list(csv.reader(io.StringIO(r.content.decode("utf-8-sig"))))
        if content == "categories":
            group = next(row for row in rows if row[0] == "Teacher Demographics")
            assert group[1:] == ["2", "1", "1", "2", "2"]
        else:
            assert rows[1][1:] == ["2", "0", "2", "100.0", "empty"]
    path = tmp_path / "empty-first.xlsx"
    book = Workbook()
    book.active.title = "Empty"
    sheet = book.create_sheet("Variables")
    sheet.append(["variable"])
    sheet.append(["Zero"])
    book.save(path)
    with path.open("rb") as f:
        response = client.post("/api/datasets/upload", files={"file": (path.name, f)})
    id = response.json()["id"]
    for _ in range(400):
        d = client.get("/api/datasets/" + id).json()
        if d["status"] == "failed":
            break
        time.sleep(0.02)
    assert d["status"] == "failed"
    structure = client.get(f"/api/datasets/{id}/structure").json()
    assert structure["sheets"] == ["Empty", "Variables"]
    assert not structure["columns"]
