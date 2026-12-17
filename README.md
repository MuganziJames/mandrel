# Mandrel

**Free reinforcement detailing, optimization and steel procurement.**

Professional rebar detailing. Free for everyone.

Mandrel brings modelling, reinforcement detailing, cutting optimization, drawings and optional procurement into one workspace. Engineering tools, projects, quote requests and exports are free for engineers, students and contractors. There are no subscriptions, credits, watermarks, paid engineering tiers or commercial export limits. The same commitment applies to future engineering features.

## Product direction

Mandrel is proprietary. Free access to the software does not grant a source code licence. The proposed business model funds engineering tools through supplier and fabrication services, transaction commissions, logistics coordination and commercial integrations. These are potential revenue sources. No fees are collected in this implementation.

The first market is Kenya, with a longer-term focus on Africa. Engineering outputs require review by a qualified engineer before fabrication or construction.

## Data and computation

- Open `/` for the homepage or `/workspace` for the engineering tools. Neither requires an account. Production hosting should serve `index.html` for both paths and proxy `/api` to FastAPI.
- Three.js renders on the device. Valid edits trigger server-side detailing and cutting optimization. The configured database stores inputs and results. The default local installation uses SQLite. Shared deployments need access controls before handling private projects.
- Each API worker caches up to 64 successful cutting solutions by stock length, cut lengths and remaining demand. The solver runs after inventory matching. Project records, prices, reservations and supplier requests stay outside this cache.
- Supplier requests require explicit consent for each submission. The API requires JSON boolean `supplier_consent: true`. It saves the request and previews supplier matches. No outbound supplier notifications are connected.
- Browser-only offline operation, Web Workers and WebAssembly are future work. The current local installation requires the frontend and backend running on the device.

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
