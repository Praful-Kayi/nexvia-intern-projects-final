import { Car, FilePlus2, Mail } from 'lucide-react';
import {
  formatCurrency,
  formatSeverityLabel,
  formatStatusLabel,
  isSafeImageUrl,
} from '../utils/domainLogic';
import type { ClaimRecord } from '../utils/types';

interface CustomerPortalViewProps {
  claims: ClaimRecord[];
  userEmail: string;
  loading: boolean;
  error: string | null;
  onSubmitNewClaim: () => void;
  onRetry: () => void;
}

export function CustomerPortalView({
  claims,
  userEmail,
  loading,
  error,
  onSubmitNewClaim,
  onRetry,
}: CustomerPortalViewProps) {
  return (
    <div className="max-w-[1120px] mx-auto px-4 sm:px-6 lg:px-8 py-7 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[26px] sm:text-[28px] font-bold tracking-tight text-[#0F172A]">
            My Motor Claims
          </h1>
          <p className="mt-1 text-[14px] text-[#475569]">
            Showing claims linked to <span className="font-mono text-[#0F172A]">{userEmail}</span>. Reviewer decisions and status updates appear below as soon as they are sent.
          </p>
        </div>
        <button
          type="button"
          onClick={onSubmitNewClaim}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-[13px] font-medium text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] whitespace-nowrap min-h-[40px] self-start sm:self-auto"
        >
          <FilePlus2 className="h-4 w-4 shrink-0" />
          <span>Submit New Claim</span>
        </button>
      </div>

      {error ? (
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-10 text-center space-y-3">
          <p className="text-[15px] font-semibold text-[#0F172A]">Unable to load your claims</p>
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
        <div className="bg-white border border-[#E2E6EC] rounded-lg p-10 text-[13px] text-[#64748B]">
          Loading your claims...
        </div>
      ) : claims.length === 0 ? (
        <section className="bg-white border border-[#E2E6EC] rounded-lg p-12 text-center space-y-3">
          <Car className="h-9 w-9 text-[#94A3B8] mx-auto" />
          <h2 className="font-display text-[17px] font-semibold text-[#0F172A]">
            No claims submitted yet
          </h2>
          <p className="text-[13.5px] text-[#64748B] max-w-md mx-auto">
            Upload a photo of your damaged vehicle to submit a motor claim for review. Only you and the insurance company reviewer can view your claim.
          </p>
          <div className="pt-2">
            <button
              type="button"
              onClick={onSubmitNewClaim}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-[13px] font-medium text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] min-h-[42px]"
            >
              <FilePlus2 className="h-4 w-4" />
              <span>Submit Your First Claim</span>
            </button>
          </div>
        </section>
      ) : (
        <div className="space-y-5">
          {claims.map((claim) => {
            const statusColor =
              claim.status === 'approved' || claim.status === 'overridden'
                ? 'text-[#15803D]'
                : claim.status === 'inspection_requested'
                  ? 'text-[#B45309]'
                  : claim.status === 'rejected'
                    ? 'text-[#B91C1C]'
                    : 'text-[#1D4ED8]';
            const displayAmount =
              claim.status === 'rejected' ? 0 : (claim.decisionAmount ?? claim.netPayout);

            return (
              <article
                key={claim.id}
                className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden"
              >
                <div className="p-5 flex flex-col md:flex-row gap-5">
                  <div className="w-full md:w-44 h-32 rounded-md overflow-hidden bg-[#EFF2F6] border border-[#E2E6EC] shrink-0 flex items-center justify-center">
                    {isSafeImageUrl(claim.imageUrl) ? (
                      <img
                        src={claim.imageUrl}
                        alt={`${claim.vehicleYear} ${claim.vehicleMake} ${claim.vehicleModel}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Car className="h-7 w-7 text-[#64748B]" />
                    )}
                  </div>

                  <div className="flex-1 min-w-0 space-y-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-mono text-[13px] font-semibold text-[#0F172A] tabular-nums">
                          {claim.claimNumber}
                        </p>
                        <h2 className="font-display text-[17px] font-bold text-[#0F172A]">
                          {claim.vehicleYear} {claim.vehicleMake} {claim.vehicleModel}
                        </h2>
                        <p className="text-[12.5px] text-[#64748B]">
                          {claim.locationCity} · {claim.incidentDate} ·{' '}
                          {formatSeverityLabel(claim.overallSeverity)} damage ({claim.detections.length} zone{claim.detections.length === 1 ? '' : 's'})
                        </p>
                      </div>

                      <div className="text-left md:text-right shrink-0">
                        <p className={`text-[14px] font-semibold ${statusColor}`}>
                          {formatStatusLabel(claim.status)}
                        </p>
                        <p className="font-mono text-[18px] font-bold tabular-nums text-[#0F172A]">
                          {formatCurrency(displayAmount)}
                        </p>
                        <p className="text-[11.5px] text-[#64748B]">
                          {claim.status === 'pending_review'
                            ? 'Estimated net payout'
                            : claim.status === 'rejected'
                              ? 'Approved payout'
                              : 'Updated claim payout'}
                        </p>
                      </div>
                    </div>

                    <p className="text-[13px] text-[#475569] leading-relaxed">{claim.summary}</p>
                  </div>
                </div>

                {/* Status updates received from the insurance company */}
                <div className="px-5 py-4 bg-[#F8FAFC] border-t border-[#E2E6EC] space-y-2.5">
                  <div className="flex items-center gap-2 text-[12.5px] font-semibold text-[#0F172A]">
                    <Mail className="h-4 w-4 text-[#1D4ED8]" />
                    <span>Updates from Insurance Company ({claim.notifications?.length ?? 0})</span>
                  </div>
                  {claim.notifications && claim.notifications.length > 0 ? (
                    <ol className="space-y-2">
                      {claim.notifications.map((note) => (
                        <li
                          key={note.id}
                          className="pb-2 border-b border-[#E2E6EC] last:border-b-0 last:pb-0 text-[12.5px]"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-semibold text-[#0F172A]">
                              {formatStatusLabel(note.statusSent)}
                            </span>
                            <span className="font-mono text-[11.5px] text-[#64748B] tabular-nums">
                              {new Date(note.createdAt).toLocaleString('en-IN')}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[#334155] leading-relaxed">{note.message}</p>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="text-[12.5px] text-[#64748B]">
                      Your claim is currently {formatStatusLabel(claim.status).toLowerCase()}. No status message has been sent yet.
                    </p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
