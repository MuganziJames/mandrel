# Mandrel — Structural Rebar Optimization & Digital Steel Dispatch

Mandrel sits between structural analysis software (ETABS, Prokon, SAP2000) and the construction site. It runs deterministic **Eurocode 2 (EN 1992-1-1:2004)** continuous RC beam detailing paired with a whole-floor **HiGHS 1D Cutting-Stock MILP optimizer** to slash rebar offcut scrap from ~10–15% down to ~1–3%, then outputs free construction-ready **DXF**, **BS 8666 PDF/Excel**, **Eurocode 2 Calculation Sheets**, and **BVBS (`.abs`)** CNC machine files alongside a one-click **Cut-and-Bend Supplier Quote** workflow.

## Project Structure

```text
mandrel/
├── backend/                  # Python FastAPI + SciPy HiGHS MILP + ezdxf + ReportLab
│   ├── app/
│   │   ├── api/routes.py     # /api/v1/optimize, presets, exports, rfq, suppliers
│   │   ├── core/
│   │   │   ├── eurocode2.py  # Deterministic EN 1992-1-1 rules & audit trace
│   │   │   ├── detailing.py  # Multi-span continuous beam detailing & curtailment
│   │   │   ├── optimizer.py  # Whole-floor 1D Cutting-Stock MILP solver (HiGHS)
│   │   │   └── bs8666.py     # BS 8666:2020 shape codes (00, 11, 21, 51) & weights
│   │   ├── generators/
│   │   │   ├── dxf_builder.py  # Layered AutoCAD DXF drawings (ezdxf)
│   │   │   ├── pdf_builder.py  # BS 8666 PDF, EC2 Calc Sheet PDF & Excel (.xlsx)
│   │   │   └── bvbs_builder.py # Automated CNC cut-and-bend export (.abs)
│   │   ├── models/           # SQLAlchemy ORM (PostgreSQL/Neon or SQLite) & Pydantic v2
│   │   └── services/         # Optimization orchestration & supplier RFQ routing
│   └── tests/                # Eurocode 2 hand-calc & API/export integration tests
└── frontend/                 # React + TypeScript + Vite + Tailwind CSS CAD Workspace
    └── src/components/       # InputGridPanel, BeamViewport, CuttingStockDashboard,
                              # BBSScheduleTable, EurocodeAuditPanel, RFQModal
```

## Quick Start (Local, Zero Docker)

### 1. Run the FastAPI Backend
```powershell
cd backend
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```
*(Uses local SQLite `mandrel_local.db` by default. Set `DATABASE_URL=postgresql://...` to connect directly to Neon or Supabase PostgreSQL.)*

### 2. Run the React Frontend
```powershell
cd frontend
npm run dev
```
Open `http://localhost:5173` — Vite proxies `/api` directly to `http://127.0.0.1:8000`.

### 3. Run Automated Tests
```powershell
cd backend
.\.venv\Scripts\pytest.exe -v
```
