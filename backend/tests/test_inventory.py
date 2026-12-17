import uuid
from fastapi.testclient import TestClient

from app.main import app
from app.presets import PRESETS


def test_reserve_compete_release_consume():
    site = uuid.uuid4().hex
    req = next(p["payload"] for p in PRESETS if p["id"] == "grid-cross")
    with TestClient(app) as client:
        batch = client.post("/api/v1/offcuts", json=dict(
            site_name=site, diameter_mm=10, length_mm=12000, quantity=1)).json()
        plans = [client.post("/api/v1/optimize", json=dict(
            req, site_name=site, use_offcut_inventory=True)).json() for _ in range(2)]
        a, b = [p["run_id"] for p in plans]
        assert len(plans[0]["offcuts_used"]) > 1
        assert plans[0]["waste_metrics"]["offcuts_reused_count"] == 1
        assert client.post(f"/api/v1/inventory/{a}/reserve").status_code == 200
        assert client.post(f"/api/v1/inventory/{b}/reserve").status_code == 409
        assert client.post(f"/api/v1/inventory/{a}/release").status_code == 200
        assert client.post(f"/api/v1/inventory/{b}/reserve").status_code == 200
        assert client.post(f"/api/v1/inventory/{b}/consume?site_name={site}").status_code == 200
        assert client.post(f"/api/v1/inventory/{b}/release").status_code == 409
        assert client.post(f"/api/v1/offcuts/from-run/{b}").status_code == 409
        assert batch["id"] not in [o["id"] for o in client.get("/api/v1/offcuts").json()]


def test_harvest_once_even_after_deletion():
    req = next(p["payload"] for p in PRESETS if p["id"] == "grid-cross")
    with TestClient(app) as client:
        run = client.post("/api/v1/optimize", json=req).json()["run_id"]
        url = f"/api/v1/offcuts/from-run/{run}"
        rows = client.post(url).json()
        assert rows
        for row in rows:
            assert client.delete("/api/v1/offcuts/" + row["id"]).status_code == 200
        assert client.post(url).status_code == 409


def test_simultaneous_reservations():
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier

    site = uuid.uuid4().hex
    req = next(p["payload"] for p in PRESETS if p["id"] == "grid-cross")
    with TestClient(app) as client:
        client.post("/api/v1/offcuts", json=dict(
            site_name=site, diameter_mm=10, length_mm=12000, quantity=1)).raise_for_status()
        runs = [client.post("/api/v1/optimize", json=dict(
            req, site_name=site, use_offcut_inventory=True)).json()["run_id"] for _ in range(2)]
        ready = Barrier(2)

        def reserve(run):
            ready.wait(timeout=10)
            return client.post(f"/api/v1/inventory/{run}/reserve").status_code

        with ThreadPoolExecutor(max_workers=2) as executor:
            statuses = list(executor.map(reserve, runs))
        assert sorted(statuses) == [200, 409]
        winner = runs[statuses.index(200)]
        assert client.post(f"/api/v1/inventory/{winner}/release").status_code == 200
