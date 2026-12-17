import type {
  OffcutItemOut,
  OptimizationRequest,
  OptimizationResponse,
  PresetItem,
  ProjectRunSummary,
  RFQCreateRequest,
  RFQResponse,
} from './types';

// A bare hostname becomes a relative browser path and hits the SPA fallback.
// Use the Netlify/Vite proxy unless an explicit HTTP(S) origin is provided.
function apiBase(configured = '') {
  const address = configured.trim();
  if (/^https?:\/\//i.test(address)) {
    try {
      const url = new URL(address);
      if (!url.username && !url.password) return url.origin + '/api/v1';
    } catch {
      // Invalid overrides fall back to the same-origin proxy.
    }
  }
  return '/api/v1';
}

const API_BASE = apiBase(import.meta.env.VITE_API_BASE_URL);

async function fetchApi(url: string, options?: RequestInit) {
  const response = await fetch(url, options);
  if (response.headers.get('content-type')?.includes('text/html')) {
    throw new Error('The API returned a web page. Check the deployment settings for /api/v1.');
  }
  return response;
}

export function formatMoney(amount: number, currency: string = 'USD'): string {
  const rounded = Math.round(amount).toLocaleString();
  if (currency === 'KES') return `KSh ${rounded}`;
  if (currency === 'EUR') return `€${rounded}`;
  return `$${rounded}`;
}

export async function fetchPresets(): Promise<PresetItem[]> {
  const res = await fetchApi(`${API_BASE}/presets`);
  if (!res.ok) throw new Error('Failed to load presets');
  return res.json();
}

export async function runOptimization(payload: OptimizationRequest): Promise<OptimizationResponse> {
  const res = await fetchApi(`${API_BASE}/optimize`, {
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
  const res = await fetchApi(`${API_BASE}/rfq`, {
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
  const res = await fetchApi(`${API_BASE}/projects`);
  if (!res.ok) throw new Error('Failed to load projects');
  return res.json();
}

export async function fetchRunInput(runId: string): Promise<OptimizationRequest> {
  const res = await fetchApi(`${API_BASE}/runs/${runId}/input`);
  if (!res.ok) throw new Error('Failed to load saved run inputs');
  return res.json();
}

export async function fetchOffcuts(): Promise<OffcutItemOut[]> {
  const res = await fetchApi(`${API_BASE}/offcuts`);
  if (!res.ok) throw new Error('Failed to load offcuts');
  return res.json();
}

export async function createOffcut(payload: {
  site_name: string;
  diameter_mm: number;
  length_mm: number;
  quantity: number;
}): Promise<OffcutItemOut> {
  const res = await fetchApi(`${API_BASE}/offcuts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error('Failed to add offcut');
  return res.json();
}

export interface Reservation {
  run_id: string;
  project: string;
  pieces: number;
}

export async function reservations(): Promise<Reservation[]> {
  const res = await fetchApi(`${API_BASE}/inventory/runs`);
  if (!res.ok) throw new Error('Cannot load reservations');
  return res.json();
}

export async function changeInventory(run: string, action: 'reserve' | 'release' | 'consume', site: string) {
  const res = await fetchApi(`${API_BASE}/inventory/${run}/${action}?site_name=${encodeURIComponent(site)}`, {method:'POST'});
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || 'Inventory update failed');
  return data as OffcutItemOut[];
}

export async function deleteOffcut(offcutId: string): Promise<void> {
  const res = await fetchApi(`${API_BASE}/offcuts/${offcutId}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to delete offcut');
}

export function getExportUrl(
  runId: string,
  kind: 'dxf' | 'bbs-pdf' | 'calc-pdf' | 'bbs-xlsx' | 'bvbs'
): string {
  return `${API_BASE}/export/${runId}/${kind}`;
}
