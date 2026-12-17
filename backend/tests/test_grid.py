from copy import deepcopy

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.presets import PRESETS


def grid():
    return deepcopy(next(p["payload"] for p in PRESETS if p["id"] == "grid-cross"))


def test_shared_column_and_saved_coordinates():
    with TestClient(app) as client:
        req = grid()
        for _ in range(2):
            response = client.post("/api/v1/optimize", json=req)
            assert response.status_code == 200, response.text
            data = response.json()
            supports = [s for m in data["members_geometry"] for s in m["supports"]]
            assert len({s["node_id"] for s in supports}) == 5
            centre = [s for s in supports if s["node_id"] == "0,0,0"]
            assert len(centre) == 4 and len({s["owner"] for s in centre}) == 1
            for role in ("column_vertical", "column_link"):
                bars = [b for b in data["bars"] if b["role"] == role]
                assert len(bars) == 5
                assert sum("C(0,0,0)" in b["location"] for b in bars) == 1
            saved = client.get(f"/api/v1/runs/{data['run_id']}/input").json()
            assert saved["members"][0]["placement"] == req["members"][0]["placement"]
            req["members"].reverse()


@pytest.mark.parametrize("problem", ["overlap", "quantity", "section", "missing"])
def test_ambiguous_grid_rejected(problem):
    req = grid()
    beam = req["members"][1]
    if problem == "overlap":
        beam["placement"]["x_mm"] = -1000
    elif problem == "quantity":
        beam["quantity"] = 2
    elif problem == "section":
        beam["spans"][0]["left_support_width_mm"] = 450
    else:
        del beam["placement"]
    with TestClient(app) as client:
        assert client.post("/api/v1/optimize", json=req).status_code == 422
