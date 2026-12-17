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

export class ServiceError extends Error {}

async function fetchApi(url: string, options?: RequestInit) {
  let response: Response;
  try {
    response = await fetch(url, options);
  } catch {
    throw new ServiceError('Check your connection and try again.');
  }
  const type = response.headers.get('content-type')?.toLowerCase() ?? '';
  if (response.status >= 500 || response.status === 429) {
    throw new ServiceError('The server is busy or unavailable. Try again in a moment.');
  }
  if (!type.includes('application/json') && !type.includes('+json')) {
    throw new ServiceError(response.status === 404
      ? 'This address could not reach the API. Check that you are using the current Mandrel site.'
      : 'The server returned an unexpected response. Try again in a moment.');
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
  if (!res.ok) throw new ServiceError('Could not load the project presets.');
  const presets = await res.json().catch(() => null);
  if (!Array.isArray(presets) || !presets.length || !presets[0]?.payload) {
    throw new ServiceError('Could not read the project presets. Please retry.');
  }
  return presets;
}

export async function runOptimization(payload: OptimizationRequest): Promise<OptimizationResponse> {
  const res = await fetchApi(`${API_BASE}/optimize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => null);
  if (res.status === 422 && data?.detail) throw new Error(JSON.stringify(data));
  if (!res.ok || !data?.run_id || !data.waste_metrics || !Array.isArray(data.members_geometry)) {
    throw new ServiceError('No usable result came back. Please retry.');
  }
  return data;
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
