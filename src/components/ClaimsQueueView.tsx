import { useMemo, useState } from 'react';
import { ArrowRight, Car, Search } from 'lucide-react';
import {
  computeQueueMetrics,
  formatCurrency,
  formatFraudTierLabel,
  formatPercent,
  formatSeverityLabel,
  formatStatusLabel,
  getFraudVerdictSummary,
  isSafeImageUrl,
} from '../utils/domainLogic';
import type { ClaimRecord } from '../utils/types';

interface ClaimsQueueViewProps {
  claims: ClaimRecord[];
  loading: boolean;
  error: string | null;
  onSelectClaim: (claim: ClaimRecord) => void;
  onNewClaim: () => void;
  onRetry: () => void;
}

type QueueFilter =
  | 'all'
  | 'pending_review'
  | 'likely_fraud'
  | 'genuine'
  | 'inspection_requested'
  | 'approved'
  | 'rejected';

const FILTER_TABS: Array<{ id: QueueFilter; label: string }> = [
  { id: 'all', label: 'All Claims' },
  { id: 'pending_review', label: 'Awaiting Review' },
  { id: 'likely_fraud', label: 'Likely Fraud' },
  { id: 'genuine', label: 'Genuine' },
  { id: 'inspection_requested', label: 'Inspection' },
  { id: 'approved', label: 'Accepted' },
  { id: 'rejected', label: 'Rejected' },
];

export function ClaimsQueueView({
  claims,
  loading,
  error,
  onSelectClaim,
  onNewClaim,
  onRetry,
}: ClaimsQueueViewProps) {
  const [filter, setFilter] = useState<QueueFilter>('all');
  const [search, setSearch] = useState('');

  const metrics = useMemo(() => computeQueueMetrics(claims), [claims]);

  const filteredClaims = useMemo(() => {
    const q = search.trim().toLowerCase();
    return claims.filter((claim) => {
      if (filter === 'pending_review' && claim.status !== 'pending_review') return false;
      if (filter === 'likely_fraud' && claim.fraudTier !== 'high') return false;
      if (filter === 'genuine' && claim.fraudTier !== 'low') return false;
      if (
        filter === 'inspection_requested' &&
        claim.status !== 'inspection_requested' &&
        claim.status !== 'siu_escalated'
      ) {
        return false;
      }
      if (filter === 'approved' && claim.status !== 'approved' && claim.status !== 'overridden') {
        return false;
      }
      if (filter === 'rejected' && claim.status !== 'rejected') return false;

      if (!q) return true;
      const haystack = [
        claim.claimNumber,
        claim.policyNumber,
        claim.policyHolder,
        claim.vehicleMake,
        claim.vehicleModel,
        claim.locationCity,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [claims, filter, search]);

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-7 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[26px] sm:text-[28px] font-bold tracking-tight text-[#0F172A]">
            Motor Claims Assessment Queue
          </h1>
          <p className="mt-1 text-[14px] text-[#475569] max-w-2xl">
            Every claim starts awaiting review with screening signals only. Decide the outcome, update the status and INR amount, and send the update directly to the claimant.
          </p>
        </div>
      </div>

      {/* 4-column full-width KPI strip separated with hairline borders */}
      <section
        aria-label="Queue metrics"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 bg-white border border-[#E2E6EC] rounded-lg overflow-hidden divide-y sm:divide-y-0 sm:divide-x divide-[#E2E6EC]"
      >
        <div className="p-5">
          <p className="text-[12px] font-medium text-[#64748B]">Awaiting Review</p>
          <p className="mt-2 font-mono text-[26px] font-semibold tabular-nums text-[#0F172A]">
            {loading ? '—' : metrics.pendingReview}
          </p>
          <p className="mt-1 text-[12px] text-[#64748B] tabular-nums">
            of {metrics.totalClaims} total claim{metrics.totalClaims === 1 ? '' : 's'}
          </p>
        </div>

        <div className="p-5">
          <p className="text-[12px] font-medium text-[#64748B]">Likely Fraud Claims</p>
          <p className="mt-2 font-mono text-[26px] font-semibold tabular-nums text-[#B91C1C]">
            {loading ? '—' : metrics.highFraudRisk}
          </p>
          <p className="mt-1 text-[12px] text-[#64748B]">
            Flagged at 65% risk or higher
          </p>
        </div>

        <div className="p-5">
          <p className="text-[12px] font-medium text-[#64748B]">Total Net Exposure (INR)</p>
          <p className="mt-2 font-mono text-[26px] font-semibold tabular-nums text-[#0F172A]">
            {loading ? '—' : formatCurrency(metrics.totalEstimatedExposure)}
          </p>
          <p className="mt-1 text-[12px] text-[#64748B] tabular-nums">
            Avg. repair {formatCurrency(metrics.avgRepairEstimate)}
          </p>
        </div>

        <div className="p-5">
          <p className="text-[12px] font-medium text-[#64748B]">Mean Detection Confidence</p>
          <p className="mt-2 font-mono text-[26px] font-semibold tabular-nums text-[#0F172A]">
            {loading ? '—' : `${metrics.avgConfidence.toFixed(1)}%`}
          </p>
          <p className="mt-1 text-[12px] text-[#64748B] tabular-nums">
            {metrics.approvedCount} claim{metrics.approvedCount === 1 ? '' : 's'} accepted
          </p>
        </div>
      </section>

      {/* Filter toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filter claims by fraud check and decision status"
          className="flex flex-wrap items-center gap-1 p-1 bg-[#EFF2F6] rounded-md"
        >
          {FILTER_TABS.map((tab) => {
            const active = filter === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={active}
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 text-[13px] font-medium rounded transition-colors whitespace-nowrap shrink-0 min-h-[34px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] ${
                  active
                    ? 'bg-white text-[#0F172A] shadow-sm'
                    : 'text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full md:w-72">
          <label htmlFor="queue-search" className="sr-only">
            Search claims by number, holder, vehicle, or city
          </label>
          <Search className="h-4 w-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            id="queue-search"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search claim, policy, or vehicle..."
            className="w-full h-10 pl-9 pr-3 text-[13px] bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8] focus:border-[#1D4ED8]"
          />
        </div>
      </div>

      {/* Claims table */}
      <section className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
        {error ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-[15px] font-medium text-[#0F172A]">Unable to load claims</p>
            <p className="text-[13px] text-[#64748B]">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="px-4 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF]"
            >
              Try Again
            </button>
          </div>
        ) : loading ? (
          <div className="divide-y divide-[#E2E6EC]">
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="px-5 py-4 flex items-center gap-4 animate-pulse">
                <div className="h-12 w-16 rounded bg-[#E2E6EC] shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-44 rounded bg-[#E2E6EC]" />
                  <div className="h-3 w-64 rounded bg-[#F1F5F9]" />
                </div>
                <div className="h-3.5 w-20 rounded bg-[#E2E6EC]" />
                <div className="h-3.5 w-20 rounded bg-[#E2E6EC]" />
              </div>
            ))}
          </div>
        ) : filteredClaims.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-[15px] font-semibold text-[#0F172A]">No matching claims</p>
            <p className="text-[13px] text-[#64748B]">
              {search || filter !== 'all'
                ? 'Adjust your search query or status filter to view more records.'
                : 'Submit a vehicle damage photo to start your first automated assessment.'}
            </p>
            {search || filter !== 'all' ? (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setFilter('all');
                }}
                className="px-4 py-2 text-[13px] font-medium text-[#334155] border border-[#CBD5E1] rounded-md hover:bg-[#F8FAFC]"
              >
                Clear Filters
              </button>
            ) : (
              <button
                type="button"
                onClick={onNewClaim}
                className="px-4 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF]"
              >
                Submit First Claim
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse min-w-[900px]">
              <thead>
                <tr className="border-b border-[#E2E6EC] bg-[#F8FAFC] text-[12px] font-medium text-[#64748B]">
                  <th className="py-3 pl-5 pr-3">Claim & Vehicle</th>
                  <th className="py-3 px-3">Policy Holder</th>
                  <th className="py-3 px-3">Severity</th>
                  <th className="py-3 px-3 text-right">Claim Amount (INR)</th>
                  <th className="py-3 px-3">Fraud Check</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 pl-3 pr-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E6EC] text-[13px]">
                {filteredClaims.map((claim) => {
                  const sevColor =
                    claim.overallSeverity === 'severe'
                      ? 'text-[#B91C1C]'
                      : claim.overallSeverity === 'moderate'
                        ? 'text-[#B45309]'
                        : 'text-[#15803D]';
                  const fraudColor =
                    claim.fraudTier === 'high'
                      ? 'text-[#B91C1C]'
                      : claim.fraudTier === 'elevated'
                        ? 'text-[#B45309]'
                        : 'text-[#15803D]';
                  const statusColor =
                    claim.status === 'approved' || claim.status === 'overridden'
                      ? 'text-[#15803D]'
                      : claim.status === 'inspection_requested'
                        ? 'text-[#B45309]'
                        : claim.status === 'siu_escalated' || claim.status === 'rejected'
                          ? 'text-[#B91C1C]'
                          : 'text-[#1D4ED8]';
                  const verdictSummary = getFraudVerdictSummary(
                    claim.shapContributions,
                    claim.fraudTier,
                  );

                  return (
                    <tr
                      key={claim.id}
                      className="hover:bg-[#F8FAFC] transition-colors group"
                    >
                      <td className="py-3.5 pl-5 pr-3">
                        <div className="flex items-center gap-3">
                          <div className="w-16 h-12 rounded bg-[#EFF2F6] overflow-hidden shrink-0 flex items-center justify-center border border-[#E2E6EC]">
                            {isSafeImageUrl(claim.imageUrl) ? (
                              <img
                                src={claim.imageUrl}
                                alt={`${claim.vehicleYear} ${claim.vehicleMake} ${claim.vehicleModel} damage photo`}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Car className="h-5 w-5 text-[#64748B]" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="font-mono text-[13px] font-medium text-[#0F172A] tabular-nums">
                              {claim.claimNumber}
                            </p>
                            <p className="text-[12px] text-[#64748B] truncate">
                              {claim.vehicleYear} {claim.vehicleMake} {claim.vehicleModel}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <p className="font-medium text-[#0F172A]">{claim.policyHolder}</p>
                        <p className="text-[12px] text-[#64748B]">
                          {claim.locationCity} · {claim.incidentDate}
                        </p>
                      </td>
                      <td className="py-3.5 px-3">
                        <span className={`font-medium ${sevColor}`}>
                          {formatSeverityLabel(claim.overallSeverity)}
                        </span>
                        <p className="text-[12px] text-[#64748B] tabular-nums">
                          {claim.detections.length} zone{claim.detections.length === 1 ? '' : 's'}
                        </p>
                      </td>
                      <td className="py-3.5 px-3 text-right">
                        <p className="font-mono font-medium tabular-nums text-[#0F172A]">
                          {claim.status === 'rejected'
                            ? formatCurrency(0)
                            : formatCurrency(claim.decisionAmount ?? claim.netPayout)}
                        </p>
                        <p className="text-[12px] text-[#64748B] font-mono tabular-nums">
                          est. {formatCurrency(claim.estimatedTotal)}
                        </p>
                      </td>
                      <td className="py-3.5 px-3 max-w-[230px]">
                        <p className={`font-semibold ${fraudColor}`}>
                          {formatFraudTierLabel(claim.fraudTier)}{' '}
                          <span className="font-mono font-medium tabular-nums">
                            ({formatPercent(claim.fraudProbability, 0)})
                          </span>
                        </p>
                        <p className="text-[11.5px] text-[#64748B] truncate" title={verdictSummary}>
                          {verdictSummary}
                        </p>
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <span className={`font-medium ${statusColor}`}>
                          {formatStatusLabel(claim.status)}
                        </span>
                        <p className="text-[11.5px] text-[#64748B]">
                          {claim.lastNotifiedAt
                            ? `Sent (${claim.lastNotifiedChannel === 'both' ? 'Email & SMS' : claim.lastNotifiedChannel?.toUpperCase()})`
                            : 'Claimant not notified'}
                        </p>
                      </td>
                      <td className="py-3.5 pl-3 pr-5 text-right">
                        <button
                          type="button"
                          onClick={() => onSelectClaim(claim)}
                          aria-label={`Review claim ${claim.claimNumber}`}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[13px] font-medium text-[#1D4ED8] hover:bg-[#EFF6FF] rounded-md transition-colors whitespace-nowrap min-h-[36px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8]"
                        >
                          <span>Review</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
