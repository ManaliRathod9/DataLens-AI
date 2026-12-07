import os
import tempfile

import pytest

# Isolate tests from every real dataset, including when run inside an existing workspace.
os.environ["DATALENS_DATA_DIR"] = tempfile.mkdtemp(prefix="datalens-tests-")
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app, executor  # noqa: E402


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:
        yield c
    executor.shutdown(wait=True)


@pytest.fixture
def csv_file(tmp_path):
    path = tmp_path / "fixture.csv"
    path.write_text(
        "ID,TeacherEducationAge30,TeacherEducationAge36,DoorOpeningVisit1,Empty,Zero,Code,Duplicate,Duplicate\nS1,12,13,0,NA,0,2,1,4\nS2,NA,14,2,NULL,0,1,2,5\nS3,16,,4, ,1,3,3,6\nS4,18,17,6,,0,-999,4,7\n"
    )
    return path
