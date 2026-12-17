import type { BeamMemberInput, OptimizationRequest } from './types';

export interface Issue {
  key: string; // field key, e.g. "m0.s1.clear_span_mm" or "p.fck_mpa"
  message: string;
  member: number; // member index, -1 for global
}

const SPAN_RULES: Record<string, { label: string; min: number; max: number; minExclusive?: boolean }> = {
  clear_span_mm: { label: 'Clear span', min: 500, max: 20000, minExclusive: true },
  width_mm: { label: 'Width b', min: 150, max: 2000 },
  depth_mm: { label: 'Depth h', min: 200, max: 2500 },
  left_support_width_mm: { label: 'Support width', min: 150, max: 2000 },
  right_support_width_mm: { label: 'Support width', min: 150, max: 2000 },
  m_sagging_knm: { label: 'M sagging', min: 0, max: 1e6 },
  m_hogging_left_knm: { label: 'M hogging L', min: 0, max: 1e6 },
  m_hogging_right_knm: { label: 'M hogging R', min: 0, max: 1e6 },
  v_ed_left_kn: { label: 'V_Ed L', min: 0, max: 1e6 },
  v_ed_right_kn: { label: 'V_Ed R', min: 0, max: 1e6 },
};

const PARAM_RULES: Record<string, { label: string; min: number; max: number }> = {
  fck_mpa: { label: 'f_ck', min: 20, max: 90 },
  fyk_mpa: { label: 'f_yk', min: 400, max: 600 },
  cover_mm: { label: 'Cover', min: 15, max: 75 },
  stock_length_mm: { label: 'Stock length', min: 6000, max: 18000 },
  steel_price_per_tonne: { label: 'Steel price', min: 50, max: 500000 },
};

function check(
  out: Issue[],
  key: string,
  member: number,
  where: string,
  label: string,
  v: number,
  min: number,
  max: number,
  minExclusive = false
) {
  if (!Number.isFinite(v)) {
    out.push({ key, member, message: `${where}${label} is required` });
  } else if (minExclusive ? v <= min : v < min) {
    out.push({ key, member, message: `${where}${label} must be ${minExclusive ? 'greater than' : 'at least'} ${min} (got ${v})` });
  } else if (v > max) {
    out.push({ key, member, message: `${where}${label} must be at most ${max} (got ${v})` });
  }
}

export function validateRequest(req: OptimizationRequest): Issue[] {
  const out: Issue[] = [];
  Object.entries(PARAM_RULES).forEach(([f, r]) => {
    check(out, `p.${f}`, -1, 'Design parameters: ', r.label, (req.params as unknown as Record<string, number>)[f], r.min, r.max);
  });
  req.members.forEach((m, i) => {
    if (m.placement) {
      if (m.quantity !== 1) out.push({key: `m${i}.qty`, member: i, message: `${m.member_name}: grid beams need quantity 1`});
      for (const k of ['x_mm','y_mm','z_mm'] as const) {
        const v = m.placement[k];
        if (!Number.isInteger(v) || Math.abs(v) > 1000000)
          out.push({key: `m${i}.${k}`, member: i, message: `${m.member_name}: enter whole mm within +/-1,000,000 for ${k}`});
      }
    }
    if (!m.member_name.trim()) out.push({ key: `m${i}.name`, member: i, message: `Beam ${i + 1}: mark is required` });
    check(out, `m${i}.qty`, i, `${m.member_name || `Beam ${i + 1}`}: `, 'Quantity', m.quantity, 1, 500);
    if (m.spans.length === 0) out.push({ key: `m${i}.spans`, member: i, message: `${m.member_name}: needs at least one span` });
    m.spans.forEach((sp, j) => {
      Object.entries(SPAN_RULES).forEach(([f, r]) => {
        check(
          out,
          `m${i}.s${j}.${f}`,
          i,
          `${m.member_name} / ${sp.span_id}: `,
          r.label,
          (sp as unknown as Record<string, number>)[f],
          r.min,
          r.max,
          r.minExclusive
        );
      });
    });
  });
  return out;
}

/** Turn a FastAPI/Pydantic error response body into readable lines. */
export function formatApiError(text: string): string[] {
  try {
    const j = JSON.parse(text);
    if (Array.isArray(j.detail)) {
      return j.detail.map((d: { loc?: (string | number)[]; msg?: string; input?: unknown }) => {
        const loc = (d.loc ?? []).filter((p) => p !== 'body');
        const parts: string[] = [];
        for (let k = 0; k < loc.length; k++) {
          if (loc[k] === 'members') parts.push(`Beam ${Number(loc[++k]) + 1}`);
          else if (loc[k] === 'spans') parts.push(`Span ${Number(loc[++k]) + 1}`);
          else parts.push(String(loc[k]));
        }
        return `${parts.join(' › ')}: ${d.msg ?? 'invalid'}${d.input !== undefined ? ` (got ${JSON.stringify(d.input)})` : ''}`;
      });
    }
    if (typeof j.detail === 'string') return [j.detail];
  } catch {
    /* not JSON */
  }
  return [text || 'Unexpected error'];
}

export function makeMember(n: number): BeamMemberInput {
  const base = {
    left_support_width_mm: 350,
    right_support_width_mm: 350,
    width_mm: 300,
    depth_mm: 500,
  };
  return {
    member_name: `B${n}`,
    quantity: 2,
    spans: [
      { ...base, span_id: 'S1', clear_span_mm: 5000, m_sagging_knm: 140, m_hogging_left_knm: 60, m_hogging_right_knm: 175, v_ed_left_kn: 130, v_ed_right_kn: 160 },
      { ...base, span_id: 'S2', clear_span_mm: 4800, m_sagging_knm: 130, m_hogging_left_knm: 175, m_hogging_right_knm: 55, v_ed_left_kn: 155, v_ed_right_kn: 125 },
    ],
  };
}
