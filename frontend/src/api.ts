import type {
  OptimizationRequest,
  OptimizationResponse,
  PresetItem,
  RFQCreateRequest,
  RFQResponse,
} from './types';

const API_BASE = '/api/v1';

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

export function getExportUrl(
  runId: string,
  kind: 'dxf' | 'bbs-pdf' | 'calc-pdf' | 'bbs-xlsx' | 'bvbs'
): string {
  return `${API_BASE}/export/${runId}/${kind}`;
}
