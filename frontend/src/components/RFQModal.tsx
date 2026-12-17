import React, { useState } from 'react';
import { X, Truck, CheckCircle2, Cpu, Loader2 } from 'lucide-react';
import { submitRFQ } from '../api';
import type { OptimizationResponse, RFQResponse } from '../types';

interface Props {
  result: OptimizationResponse;
  onClose: () => void;
}

export const RFQModal: React.FC<Props> = ({ result, onClose }) => {
  const [contactName, setContactName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [siteLocation, setSiteLocation] = useState('');
  const [deliveryDate, setDeliveryDate] = useState('2027-01-20');
  const [cutAndBend, setCutAndBend] = useState(true);
  const [bvbsCnc, setBvbsCnc] = useState(true);
  const [notes, setNotes] = useState('');
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rfqResponse, setRfqResponse] = useState<RFQResponse | null>(null);

  const wm = result.waste_metrics;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!consent || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await submitRFQ({
        supplier_consent: consent,
        run_id: result.run_id,
        contact_name: contactName,
        company_name: companyName,
        contact_email: contactEmail,
        contact_phone: contactPhone,
        site_location: siteLocation,
        target_delivery_date: deliveryDate,
        require_cut_and_bend: cutAndBend,
        require_bvbs_cnc: bvbsCnc,
        notes,
      });
      setRfqResponse(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to route quote request');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Truck className="w-5 h-5 text-amber-400" />
            <div>
              <h2 className="text-base font-bold">Prepare a free quote request</h2>
              <p className="text-xs text-slate-300">
                Preview supplier matches. Supplier notifications are not connected.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tonnage Strip */}
        <div className="px-6 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
          <div>
            <span className="text-slate-500">Optimized Steel Order: </span>
            <strong className="text-slate-900 text-sm">
              {(wm.total_optimized_purchased_kg / 1000).toFixed(2)} tonnes
            </strong>
            <span className="text-emerald-700 ml-2">
              (Saves {wm.steel_saved_kg.toLocaleString()} kg scrap)
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {wm.by_diameter.map((d) => (
              <span
                key={d.diameter_mm}
                className="px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700"
              >
                H{d.diameter_mm}: {d.optimized_weight_kg.toLocaleString()} kg
              </span>
            ))}
          </div>
        </div>

        {rfqResponse ? (
          <div className="p-6 space-y-4">
            <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-bold text-emerald-900">
                  Request saved ({rfqResponse.rfq_id})
                </h3>
                <p className="text-xs text-emerald-800 mt-0.5">
                  Mandrel saved your request for {rfqResponse.total_tonnage_tonnes} tonnes.
                  No suppliers have been contacted.</p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Matched Steel Suppliers
              </div>
              {rfqResponse.routed_suppliers.map((sup) => (
                <div
                  key={sup.supplier_id}
                  className="p-3 rounded-lg border border-slate-200 flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="font-bold text-slate-900 flex items-center gap-2">
                      {sup.company_name}
                      {sup.supports_bvbs && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-mono">
                          <Cpu className="w-3 h-3" /> BVBS CNC Sync
                        </span>
                      )}
                    </div>
                    <div className="text-slate-500 mt-0.5">
                      {sup.region} · Est. Lead Time: {sup.estimated_lead_days} days
                    </div>
                  </div>
                  <span className="px-2 py-1 rounded bg-amber-50 text-amber-800 border border-amber-200 font-medium">
                    {sup.status}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
              >
                Back to Workspace
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            {error && (
              <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
                {error}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">Your Name *</label>
                <input
                  required
                  type="text"
                  placeholder="Eng. / QS Name"
                  value={contactName}
                  onChange={(e) => setContactName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Firm / Contractor *
                </label>
                <input
                  required
                  type="text"
                  placeholder="Company Name"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Work Email *</label>
                <input
                  required
                  type="email"
                  placeholder="you@company.com"
                  value={contactEmail}
                  onChange={(e) => setContactEmail(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Phone / WhatsApp</label>
                <input
                  type="text"
                  placeholder="+254 7XX XXX XXX"
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">Site Location *</label>
                <input
                  required
                  type="text"
                  placeholder="e.g. Westlands, Nairobi"
                  value={siteLocation}
                  onChange={(e) => setSiteLocation(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  Target Site Delivery Date *
                </label>
                <input
                  required
                  type="date"
                  value={deliveryDate}
                  onChange={(e) => setDeliveryDate(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="flex flex-wrap gap-5 pt-1 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={cutAndBend}
                  onChange={(e) => setCutAndBend(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span className="font-medium text-slate-800">
                  Pre-cut & pre-bent at yard (tagged by BS 8666 mark)
                </span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={bvbsCnc}
                  onChange={(e) => setBvbsCnc(e.target.checked)}
                  className="rounded border-slate-300 text-blue-600"
                />
                <span className="font-medium text-slate-800">
                  Attach direct BVBS (.abs) CNC machine feed
                </span>
              </label>
            </div>

            <div className="text-xs">
              <label className="block font-medium text-slate-700 mb-1">Delivery Notes</label>
              <textarea
                rows={2}
                placeholder="Crane access, phased floor delivery, mill certificate requirements..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <label className="flex items-start gap-2 text-xs text-slate-700">
              <input type="checkbox" required checked={consent} className="mt-0.5"
                onChange={e => setConsent(e.target.checked)} />
              <span>I agree to share my contact details, steel schedule, site and delivery notes
                with matched suppliers for this request only. Sharing is optional for all engineering tools and exports.</span>
            </label>

            <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!consent || submitting}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs shadow-sm transition disabled:opacity-50"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Saving...
                  </>
                ) : (
                  <>
                    <Truck className="w-4 h-4" /> Save quote request
                  </>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
