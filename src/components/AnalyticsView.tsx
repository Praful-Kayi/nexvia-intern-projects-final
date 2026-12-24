import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { formatCurrency, formatStatusLabel } from '../utils/domainLogic';
import type { AuditLogEntry } from '../utils/types';

interface AnalyticsViewProps {
  logs: AuditLogEntry[];
  loading: boolean;
}

const CONFUSION_MATRIX = [
  { actual: 'Minor', predicted: [91, 7, 2] },
  { actual: 'Moderate', predicted: [6, 86, 8] },
  { actual: 'Severe', predicted: [1, 7, 92] },
];

const PIPELINE_STAGES = [
  {
    step: '01',
    title: 'Claim Ingestion',
    detail: 'EXIF check, image validation, policy metadata',
  },
  {
    step: '02',
    title: 'Damage Vision',
    detail: 'Bounding boxes, part ID, severity + Grad-CAM',
  },
  {
    step: '03',
    title: 'Cost Estimator',
    detail: 'Parts catalog, labor tier, paint & deductible',
  },
  {
    step: '04',
    title: 'Fraud & SHAP',
    detail: 'Log-odds scoring with per-feature attributions',
  },
  {
    step: '05',
    title: 'Reviewer Decision',
    detail: 'Reviewer updates status, logs audit trail, notifies claimant',
  },
];

export function AnalyticsView({ logs, loading }: AnalyticsViewProps) {
  const [search, setSearch] = useState('');

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return logs;
    return logs.filter((entry) =>
      [entry.claimNumber, entry.actorEmail, entry.action, entry.nextStatus, entry.notes]
        .join(' ')
        .toLowerCase()
        .includes(q),
    );
  }, [logs, search]);

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-7 space-y-6">
      <div>
        <h1 className="font-display text-[26px] font-bold tracking-tight text-[#0F172A]">
          Model Evaluation & Decision Audit Log
        </h1>
        <p className="mt-1 text-[14px] text-[#475569] max-w-2xl">
          Reference validation benchmarks for the vehicle damage detector and fraud screening pipeline, paired with the live PostgreSQL adjuster decision log.
        </p>
      </div>

      {/* End-to-End Architecture Flow */}
      <section className="bg-white border border-[#E2E6EC] rounded-lg p-6">
        <h2 className="font-display text-[16px] font-semibold text-[#0F172A] mb-4">
          End-to-End Assessment Pipeline
        </h2>
        <div className="flex flex-col md:flex-row md:items-stretch gap-2 md:gap-0">
          {PIPELINE_STAGES.map((stage, idx) => (
            <div key={stage.step} className="flex-1 flex items-center">
              <div className="flex-1 h-full p-4 rounded-md bg-[#F8FAFC] border border-[#E2E6EC]">
                <span className="font-mono text-[11px] font-semibold text-[#1D4ED8] tabular-nums">
                  {stage.step}
                </span>
                <h3 className="mt-1 font-display text-[14px] font-semibold text-[#0F172A]">
                  {stage.title}
                </h3>
                <p className="mt-1 text-[12px] text-[#64748B] leading-snug">{stage.detail}</p>
              </div>
              {idx < PIPELINE_STAGES.length - 1 && (
                <span
                  aria-hidden="true"
                  className="hidden md:flex items-center justify-center w-6 shrink-0 text-[#94A3B8] text-[14px] font-mono"
                >
                  →
                </span>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Benchmarks & Confusion Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-6 bg-white border border-[#E2E6EC] rounded-lg p-6 space-y-4">
          <h2 className="font-display text-[16px] font-semibold text-[#0F172A]">
            Target Benchmark Metrics (Kaggle Damage Benchmark)
          </h2>
          <dl className="divide-y divide-[#E2E6EC] text-[13px]">
            <div className="py-3 flex items-center justify-between">
              <dt className="text-[#475569]">Part & Damage Detection (YOLOv8m-seg mAP@50)</dt>
              <dd className="font-mono font-semibold tabular-nums text-[#0F172A]">88.4%</dd>
            </div>
            <div className="py-3 flex items-center justify-between">
              <dt className="text-[#475569]">Severity Macro F1 (Minor / Moderate / Severe)</dt>
              <dd className="font-mono font-semibold tabular-nums text-[#0F172A]">89.6%</dd>
            </div>
            <div className="py-3 flex items-center justify-between">
              <dt className="text-[#475569]">Repair Cost MAE vs. Certified Adjuster Sheet</dt>
              <dd className="font-mono font-semibold tabular-nums text-[#0F172A]">₹6,850</dd>
            </div>
            <div className="py-3 flex items-center justify-between">
              <dt className="text-[#475569]">Fraud Classifier ROC-AUC (XGBoost)</dt>
              <dd className="font-mono font-semibold tabular-nums text-[#0F172A]">0.924</dd>
            </div>
            <div className="py-3 flex items-center justify-between">
              <dt className="text-[#475569]">Fraud Precision at 75% Recall</dt>
              <dd className="font-mono font-semibold tabular-nums text-[#0F172A]">81.2%</dd>
            </div>
          </dl>
        </section>

        <section className="lg:col-span-6 bg-white border border-[#E2E6EC] rounded-lg p-6 space-y-4">
          <div>
            <h2 className="font-display text-[16px] font-semibold text-[#0F172A]">
              Severity Classification Confusion Matrix (%)
            </h2>
            <p className="text-[12px] text-[#64748B] mt-0.5">
              Rows represent ground-truth adjuster severity; columns represent predicted grade.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-[13px] border-collapse">
              <thead>
                <tr className="text-[12px] font-medium text-[#64748B]">
                  <th className="py-2 pr-3 text-left">Actual \ Pred</th>
                  <th className="py-2 px-2 text-center">Minor</th>
                  <th className="py-2 px-2 text-center">Moderate</th>
                  <th className="py-2 px-2 text-center">Severe</th>
                </tr>
              </thead>
              <tbody>
                {CONFUSION_MATRIX.map((row, rIdx) => (
                  <tr key={row.actual}>
                    <th className="py-2 pr-3 text-left font-medium text-[#334155]">
                      {row.actual}
                    </th>
                    {row.predicted.map((val, cIdx) => {
                      const isDiag = rIdx === cIdx;
                      return (
                        <td
                          key={`${row.actual}-${cIdx}`}
                          className="p-1"
                        >
                          <div
                            className={`h-11 rounded flex items-center justify-center font-mono text-[13px] font-semibold tabular-nums ${
                              isDiag
                                ? 'bg-[#1D4ED8] text-white'
                                : val >= 7
                                  ? 'bg-[#DBEAFE] text-[#1E3A8A]'
                                  : 'bg-[#F8FAFC] text-[#64748B]'
                            }`}
                          >
                            {val}%
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Live PostgreSQL Decision Audit Log */}
      <section className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E6EC] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-[16px] font-semibold text-[#0F172A]">
              Decision Audit Log
            </h2>
            <p className="text-[12px] text-[#64748B]">
              Immutable record of automated assessments, adjuster approvals, overrides, and SIU escalations.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <label htmlFor="audit-search" className="sr-only">
              Search audit logs
            </label>
            <Search className="h-4 w-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="audit-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter by claim or actor..."
              className="w-full h-9 pl-9 pr-3 text-[13px] bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-8 text-[13px] text-[#64748B]">Loading audit trail...</div>
          ) : filteredLogs.length === 0 ? (
            <div className="p-8 text-[13px] text-[#64748B]">
              No matching audit log records found.
            </div>
          ) : (
            <table className="w-full text-left border-collapse min-w-[760px] text-[13px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E6EC] text-[12px] font-medium text-[#64748B]">
                  <th className="py-2.5 pl-5 pr-3">Timestamp</th>
                  <th className="py-2.5 px-3">Claim</th>
                  <th className="py-2.5 px-3">Actor</th>
                  <th className="py-2.5 px-3">Outcome</th>
                  <th className="py-2.5 px-3 text-right">Final Payout</th>
                  <th className="py-2.5 pl-3 pr-5">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {filteredLogs.map((entry) => (
                  <tr key={entry.id} className="hover:bg-[#F8FAFC]">
                    <td className="py-3 pl-5 pr-3 font-mono text-[12px] text-[#64748B] tabular-nums whitespace-nowrap">
                      {new Date(entry.createdAt).toLocaleString()}
                    </td>
                    <td className="py-3 px-3 font-mono font-medium text-[#0F172A] tabular-nums whitespace-nowrap">
                      {entry.claimNumber}
                    </td>
                    <td className="py-3 px-3 text-[#334155] whitespace-nowrap">
                      {entry.actorEmail}
                    </td>
                    <td className="py-3 px-3 font-medium text-[#0F172A] whitespace-nowrap">
                      {formatStatusLabel(entry.nextStatus)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-[#0F172A] whitespace-nowrap">
                      {formatCurrency(entry.finalTotal)}
                    </td>
                    <td className="py-3 pl-3 pr-5 text-[#475569] max-w-xs truncate">
                      {entry.notes}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
