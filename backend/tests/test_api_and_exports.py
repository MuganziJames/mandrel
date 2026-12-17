"""Integration tests for FastAPI endpoints, DXF/PDF/XLSX/BVBS exports, and RFQ routing."""

from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app


def test_full_api_optimize_export_and_rfq_flow() -> None:
    with TestClient(app) as client:
        # 1. Health & Presets
        assert client.get("/api/v1/health").status_code == 200
        presets = client.get("/api/v1/presets").json()
        assert len(presets) >= 3

        # 2. Optimize using first preset
        payload = presets[0]["payload"]
        resp = client.post("/api/v1/optimize", json=payload)
        assert resp.status_code == 200, resp.text
        data = resp.json()
        run_id = data["run_id"]
        assert len(data["bars"]) > 5
        assert len(data["cutting_patterns"]) > 0
        assert data["waste_metrics"]["optimized_waste_pct"] < data["waste_metrics"]["naive_waste_pct"]

        # 3. DXF CAD Export
        dxf = client.get(f"/api/v1/export/{run_id}/dxf")
        assert dxf.status_code == 200
        assert b"SECTION" in dxf.content and b"REBAR_BOTTOM" in dxf.content

        # 4. BS 8666 + Cutting Plan PDF Export
        bbs_pdf = client.get(f"/api/v1/export/{run_id}/bbs-pdf")
        assert bbs_pdf.status_code == 200
        assert bbs_pdf.content.startswith(b"%PDF")

        # 5. Eurocode 2 Calculation Sheet PDF Export
        calc_pdf = client.get(f"/api/v1/export/{run_id}/calc-pdf")
        assert calc_pdf.status_code == 200
        assert calc_pdf.content.startswith(b"%PDF")

        # 6. Excel BS 8666 Export
        xlsx = client.get(f"/api/v1/export/{run_id}/bbs-xlsx")
        assert xlsx.status_code == 200
        assert xlsx.content.startswith(b"PK")

        # 7. BVBS CNC (.abs) Export
        bvbs = client.get(f"/api/v1/export/{run_id}/bvbs")
        assert bvbs.status_code == 200
        assert bvbs.content.startswith(b"BF2D@Hj")

        # 8. RFQ Cut-and-Bend Quote Routing
        quote = {
            "run_id": run_id,
            "contact_name": "Eng. Amina Ochieng",
            "company_name": "Kestrel Structural Consultants",
            "contact_email": "amina@kestrel.example",
            "contact_phone": "+254700111222",
            "site_location": "Westlands, Nairobi",
            "target_delivery_date": "2027-01-15",
            "require_cut_and_bend": True,
            "require_bvbs_cnc": True,
            "notes": "Deliver tagged by beam mark B1/B2.",
        }
        for invalid in [quote, *[dict(quote, supplier_consent=v) for v in (False, 1, "true", None)]]:
            denied = client.post("/api/v1/rfq", json=invalid)
            assert denied.status_code == 422
            assert "consent" in denied.text
        rfq_resp = client.post("/api/v1/rfq", json=dict(quote, supplier_consent=True))
        assert rfq_resp.status_code == 200, rfq_resp.text
        rfq_data = rfq_resp.json()
        assert rfq_data["status"] == "SAVED"
        assert rfq_data["total_tonnage_tonnes"] > 0
        assert len(rfq_data["routed_suppliers"]) >= 2
        assert all(s["supports_bvbs"] for s in rfq_data["routed_suppliers"])

        # 9. Projects Dashboard & Offcut Inventory APIs
        projects = client.get("/api/v1/projects").json()
        assert any(p["run_id"] == run_id for p in projects)

        offcuts_before = client.get("/api/v1/offcuts").json()
        assert len(offcuts_before) >= 1

        added = client.post(
            "/api/v1/offcuts",
            json={"site_name": "Site A", "diameter_mm": 16, "length_mm": 3200, "quantity": 3},
        )
        assert added.status_code == 200
        oid = added.json()["id"]
        assert client.delete(f"/api/v1/offcuts/{oid}").status_code == 200
