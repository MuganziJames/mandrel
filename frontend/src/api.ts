import type {
  OffcutItemOut,
  OptimizationRequest,
  OptimizationResponse,
  PresetItem,
  ProjectRunSummary,
  RFQCreateRequest,
  RFQResponse,
} from './types';

const API_BASE = '/api/v1';

export function formatMoney(amount: number, currency: string = 'USD'): string {
  const rounded = Math.round(amount).toLocaleString();
  if (currency === 'KES') return `KSh ${rounded}`;
  if (currency === 'EUR') return `€${rounded}`;
  return `$${rounded}`;
}

export async function fetchPresets(): Promise<PresetItem[]> {
  const res = await fetch(`${API_BASE}/presets`);
  if (!res.ok) throw new Error('Failed to load presets');
  return res.json();
}

export async function runOptimization(payload: OptimizationRequest): Promise<OptimizationResponse> {
  const res = await fetch(`${API_BASE}/optimize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || 'Optimization failed');
  }
  return res.json();
}

export async function submitRFQ(payload: RFQCreateRequest): Promise<RFQResponse> {
  const res = await fetch(`${API_BASE}/rfq`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || 'Failed to submit RFQ');
  }
  return res.json();
}

export async function fetchProjects(): Promise<ProjectRunSummary[]> {
  const res = await fetch(`${API_BASE}/projects`);
  if (!res.ok) throw new Error('Failed to load projects');
  return res.json();
}

export async function fetchRunInput(runId: string): Promise<OptimizationRequest> {
  const res = await fetch(`${API_BASE}/runs/${runId}/input`);
  if (!res.ok) throw new Error('Failed to load saved run inputs');
  return res.json();
}

export async function fetchOffcuts(): Promise<OffcutItemOut[]> {
  const res = await fetch(`${API_BASE}/offcuts`);
  if (!res.ok) throw new Error('Failed to load offcuts');
  return res.json();
}

export async function createOffcut(payload: {
  site_name: string;
  diameter_mm: number;
  length_mm: number;
  quantity: number;
}): Promise<OffcutItemOut> {
  const res = await fetch(`${API_BASE}/offcuts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to add offcut');
  return res.json();
}

export async function harvestRunOffcuts(runId: string, siteName: string): Promise<OffcutItemOut[]> {
  const res = await fetch(
    `${API_BASE}/offcuts/from-run/${runId}?site_name=${encodeURIComponent(siteName)}`,
    { method: 'POST' }
  );
  if (!res.ok) throw new Error('Failed to save offcuts from run');
  return res.json();
}

export async function deleteOffcut(offcutId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/offcuts/${offcutId}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to delete offcut');
}

export function getExportUrl(
  runId: string,
  kind: 'dxf' | 'bbs-pdf' | 'calc-pdf' | 'bbs-xlsx' | 'bvbs'
): string {
  return `${API_BASE}/export/${runId}/${kind}`;
}
