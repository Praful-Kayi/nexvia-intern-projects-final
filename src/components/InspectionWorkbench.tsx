import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  FileText,
  RotateCcw,
  Send,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { DamageCanvas } from './DamageCanvas';
import {
  buildClaimantStatusMessage,
  calculateRepairEstimate,
  evaluateFraudRisk,
  formatCurrency,
  formatFraudTierLabel,
  formatPercent,
  formatSeverityLabel,
  formatStatusLabel,
  getFraudVerdictSummary,
  LABOR_RATES,
  validateClaimantNotification,
} from '../utils/domainLogic';
import type {
  ClaimRecord,
  ClaimStatus,
  DamageSeverity,
  LaborTier,
  NotificationChannel,
} from '../utils/types';

interface InspectionWorkbenchProps {
  claim: ClaimRecord;
  onBack: () => void;
  onSubmitDecision: (payload: {
    claimId: number;
    status: ClaimStatus;
    laborTier: LaborTier;
    decisionAmount: number | null;
    notes: string;
    detectionSeverityOverrides: Array<{ id: number; severity: DamageSeverity }>;
  }) => Promise<boolean>;
  onSendNotification: (payload: {
    claimId: number;
    channel: NotificationChannel;
    recipientEmail: string;
    recipientPhone: string;
    message: string;
  }) => Promise<boolean>;
}

type InspectorTab = 'review' | 'breakdown' | 'fraud';
type ReviewerChoice = 'accept' | 'inspection' | 'reject';

function mapStatusToChoice(status: ClaimStatus): ReviewerChoice | null {
  if (status === 'approved' || status === 'overridden') return 'accept';
  if (status === 'inspection_requested' || status === 'siu_escalated') return 'inspection';
  if (status === 'rejected') return 'reject';
  return null;
}

export function InspectionWorkbench({
  claim,
  onBack,
  onSubmitDecision,
  onSendNotification,
}: InspectionWorkbenchProps) {
  const [activeTab, setActiveTab] = useState<InspectorTab>('review');
  const [selectedDetIdx, setSelectedDetIdx] = useState<number | null>(null);
  const [laborTier, setLaborTier] = useState<LaborTier>(claim.laborTier);
  const [severityEdits, setSeverityEdits] = useState<Record<number, DamageSeverity>>({});
  const [adjustedAmount, setAdjustedAmount] = useState<number>(
    claim.decisionAmount ?? claim.netPayout,
  );
  const [selectedChoice, setSelectedChoice] = useState<ReviewerChoice | null>(() =>
    mapStatusToChoice(claim.status),
  );
  const [notes, setNotes] = useState<string>(claim.decisionNotes ?? '');
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  const [notifyChannel, setNotifyChannel] = useState<NotificationChannel>('email');
  const [recipientEmail, setRecipientEmail] = useState<string>(claim.claimantEmail ?? '');
  const [recipientPhone, setRecipientPhone] = useState<string>(claim.claimantPhone ?? '');
  const [notifyMessage, setNotifyMessage] = useState<string>('');
  const [sendingNotify, setSendingNotify] = useState(false);
  const [notifyError, setNotifyError] = useState<string | null>(null);
  const [notifySuccess, setNotifySuccess] = useState<string | null>(null);
  const [copiedMsg, setCopiedMsg] = useState(false);

  useEffect(() => {
    setLaborTier(claim.laborTier);
    setSeverityEdits({});
    setAdjustedAmount(claim.decisionAmount ?? claim.netPayout);
    setSelectedChoice(mapStatusToChoice(claim.status));
    setNotes(claim.decisionNotes ?? '');
    setSelectedDetIdx(null);
    setActionError(null);
    setActionSuccess(null);
    setRecipientEmail(claim.claimantEmail ?? '');
    setRecipientPhone(claim.claimantPhone ?? '');
    setNotifyMessage('');
    setNotifyError(null);
    setNotifySuccess(null);
    setCopiedMsg(false);
  }, [
    claim.id,
    claim.laborTier,
    claim.decisionAmount,
    claim.netPayout,
    claim.decisionNotes,
    claim.status,
    claim.claimantEmail,
    claim.claimantPhone,
  ]);

  const effectiveDetections = useMemo(
    () =>
      claim.detections.map((d, idx) => ({
        ...d,
        severity: severityEdits[idx] ?? d.severity,
      })),
    [claim.detections, severityEdits],
  );

  const liveEstimate = useMemo(
    () => calculateRepairEstimate(effectiveDetections, laborTier, claim.deductible),
    [effectiveDetections, laborTier, claim.deductible],
  );

  // Use adjusted amount + deductible when computing live fraud ratio so adjustments reflect immediately
  const liveFraud = useMemo(
    () =>
      evaluateFraudRisk({
        estimatedTotal: Math.max(0, adjustedAmount + claim.deductible),
        vehicleValue: claim.vehicleValue,
        incidentHour: claim.incidentHour,
        distanceFromHomeKm: claim.distanceFromHomeKm,
        priorClaims12m: claim.priorClaims12m,
        policyAgeDays: claim.policyAgeDays,
        photoMetadataMismatch: claim.photoMetadataMismatch,
        overallSeverity: liveEstimate.overallSeverity,
      }),
    [adjustedAmount, claim, liveEstimate.overallSeverity],
  );

  const sliderMax = useMemo(
    () => Math.max(100000, Math.round(liveEstimate.netPayout * 1.6)),
    [liveEstimate.netPayout],
  );

  const amountDelta = adjustedAmount - liveEstimate.netPayout;
  const isAmountAdjusted = Math.abs(amountDelta) > 0;

  const verdictSummary = useMemo(
    () => getFraudVerdictSummary(liveFraud.contributions, liveFraud.tier),
    [liveFraud.contributions, liveFraud.tier],
  );

  const shapChartData = useMemo(
    () =>
      liveFraud.contributions.map((item) => {
        const shortName =
          item.feature === 'repair_to_value_ratio'
            ? 'Repair / Value'
            : item.feature === 'prior_claims_12m'
              ? 'Prior Claims (12m)'
              : item.feature === 'policy_age_days'
                ? 'Policy Age'
                : item.feature === 'incident_hour'
                  ? 'Incident Hour'
                  : item.feature === 'distance_from_home_km'
                    ? 'Home Distance'
                    : item.feature === 'photo_metadata_mismatch'
                      ? 'Photo Metadata'
                      : 'Damage Severity';
        return {
          name: shortName,
          value: item.contribution,
          rawValue: item.value,
          direction: item.direction,
        };
      }),
    [liveFraud.contributions],
  );

  const shapDomain = useMemo<[number, number]>(() => {
    const vals = shapChartData.map((d) => d.value);
    const min = Math.min(-0.2, ...vals);
    const max = Math.max(0.4, ...vals);
    return [Math.floor((min - 0.1) * 10) / 10, Math.ceil((max + 0.15) * 10) / 10];
  }, [shapChartData]);

  const handleDecision = async () => {
    setActionError(null);
    setActionSuccess(null);

    if (!selectedChoice) {
      setActionError('Select a decision status (Accept Claim, Request Inspection, or Reject Claim) before updating.');
      return;
    }

    if (!Number.isFinite(adjustedAmount) || adjustedAmount < 0 || adjustedAmount > 50000000) {
      setActionError('Enter a valid claim amount between ₹0 and ₹5,00,00,000.');
      return;
    }

    if (
      (selectedChoice === 'inspection' || selectedChoice === 'reject') &&
      notes.trim().length < 4
    ) {
      setActionError(
        selectedChoice === 'inspection'
          ? 'Add a brief inspection note (at least 4 characters) for the field surveyor.'
          : 'Add a brief rejection reason (at least 4 characters) for the audit log.',
      );
      return;
    }

    const nextStatus: ClaimStatus =
      selectedChoice === 'reject'
        ? 'rejected'
        : selectedChoice === 'inspection'
          ? 'inspection_requested'
          : isAmountAdjusted
            ? 'overridden'
            : 'approved';

    const finalAmount = selectedChoice === 'reject' ? 0 : Math.round(adjustedAmount);

    const detectionSeverityOverrides = effectiveDetections
      .filter(
        (d, idx) =>
          d.id && severityEdits[idx] && severityEdits[idx] !== claim.detections[idx].severity,
      )
      .map((d) => ({ id: d.id!, severity: d.severity }));

    setSubmitting(true);
    try {
      const ok = await onSubmitDecision({
        claimId: claim.id,
        status: nextStatus,
        laborTier,
        decisionAmount: finalAmount,
        notes:
          notes.trim() ||
          `Status updated to ${formatStatusLabel(nextStatus)} at ${formatCurrency(finalAmount)}.`,
        detectionSeverityOverrides,
      });
      if (ok) {
        setActionSuccess(
          `Status updated to ${formatStatusLabel(nextStatus)}. You can now send the status update to the claimant below.`,
        );
        setSeverityEdits({});
        if (!notifyMessage.trim()) {
          setNotifyMessage(
            buildClaimantStatusMessage({
              policyHolder: claim.policyHolder,
              claimNumber: claim.claimNumber,
              status: nextStatus,
              payoutAmount: finalAmount,
              notes: notes.trim(),
            }),
          );
        }
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Unable to save decision.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDraftMessage = () => {
    setNotifyError(null);
    const payout =
      claim.status === 'rejected' ? 0 : (claim.decisionAmount ?? adjustedAmount);
    setNotifyMessage(
      buildClaimantStatusMessage({
        policyHolder: claim.policyHolder,
        claimNumber: claim.claimNumber,
        status: claim.status,
        payoutAmount: payout,
        notes: claim.decisionNotes ?? notes,
      }),
    );
  };

  const handleCopyMessage = async () => {
    if (!notifyMessage.trim()) return;
    try {
      await navigator.clipboard.writeText(notifyMessage);
      setCopiedMsg(true);
      setTimeout(() => setCopiedMsg(false), 1800);
    } catch {
      setNotifyError('Clipboard access is unavailable in this browser context.');
    }
  };

  const handleSendStatus = async () => {
    setNotifyError(null);
    setNotifySuccess(null);

    if (claim.status === 'pending_review') {
      setNotifyError('Update the claim status above before notifying the claimant.');
      return;
    }

    const errors = validateClaimantNotification({
      channel: notifyChannel,
      recipientEmail,
      recipientPhone,
      message: notifyMessage,
    });
    if (errors.length > 0) {
      setNotifyError(errors[0]);
      return;
    }

    setSendingNotify(true);
    try {
      const ok = await onSendNotification({
        claimId: claim.id,
        channel: notifyChannel,
        recipientEmail,
        recipientPhone,
        message: notifyMessage,
      });
      if (ok) {
        setNotifySuccess(
          `Status update (${formatStatusLabel(claim.status)}) logged as sent via ${
            notifyChannel === 'both' ? 'Email & SMS' : notifyChannel.toUpperCase()
          }.`,
        );
      }
    } catch (err) {
      setNotifyError(err instanceof Error ? err.message : 'Unable to send status update.');
    } finally {
      setSendingNotify(false);
    }
  };

  const fraudColor =
    liveFraud.tier === 'high'
      ? 'text-[#B91C1C]'
      : liveFraud.tier === 'elevated'
        ? 'text-[#B45309]'
        : 'text-[#15803D]';
  const fraudBannerBg =
    liveFraud.tier === 'high'
      ? 'bg-[#FEF2F2] border-[#FECACA]'
      : liveFraud.tier === 'elevated'
        ? 'bg-[#FFFBEB] border-[#FDE68A]'
        : 'bg-[#F0FDF4] border-[#BBF7D0]';
  const statusColor =
    claim.status === 'approved' || claim.status === 'overridden'
      ? 'text-[#15803D]'
      : claim.status === 'inspection_requested'
        ? 'text-[#B45309]'
        : claim.status === 'siu_escalated' || claim.status === 'rejected'
          ? 'text-[#B91C1C]'
          : 'text-[#1D4ED8]';

  return (
    <div className="max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
      {/* Header row */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#475569] hover:text-[#0F172A] mb-1"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Back to Claims Queue</span>
          </button>
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="font-display text-[24px] font-bold tracking-tight text-[#0F172A]">
              {claim.vehicleYear} {claim.vehicleMake} {claim.vehicleModel}
            </h1>
            <span className="font-mono text-[14px] text-[#475569] tabular-nums">
              {claim.claimNumber}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-[#64748B]">
            <span>{claim.policyHolder}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">{claim.policyNumber}</span>
            <span aria-hidden="true">·</span>
            <span>{claim.locationCity}</span>
            <span aria-hidden="true">·</span>
            <span>{claim.incidentDate}</span>
            <span aria-hidden="true">·</span>
            <span className={`font-semibold ${statusColor}`}>
              {formatStatusLabel(claim.status)}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-6 shrink-0 bg-white border border-[#E2E6EC] rounded-lg px-5 py-3">
          <div>
            <p className="text-[11px] font-medium text-[#64748B]">Payable Amount (INR)</p>
            <p className="font-mono text-[20px] font-semibold tabular-nums text-[#0F172A]">
              {formatCurrency(adjustedAmount)}
            </p>
          </div>
          <div className="h-8 w-px bg-[#E2E6EC]" aria-hidden="true" />
          <div>
            <p className="text-[11px] font-medium text-[#64748B]">Fraud Check</p>
            <p className={`text-[15px] font-semibold tabular-nums ${fraudColor}`}>
              {formatFraudTierLabel(liveFraud.tier)} · {formatPercent(liveFraud.probability, 0)}
            </p>
          </div>
        </div>
      </div>

      {/* Main split workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Vision Canvas + Detected Zones list */}
        <div className="xl:col-span-7 space-y-5">
          <section className="bg-white border border-[#E2E6EC] rounded-lg p-5">
            <DamageCanvas
              imageUrl={claim.imageUrl}
              vehicleAlt={`${claim.vehicleYear} ${claim.vehicleMake} ${claim.vehicleModel} inspection photo`}
              detections={effectiveDetections}
              selectedIndex={selectedDetIdx}
              onSelectDetection={setSelectedDetIdx}
            />
            <p className="mt-4 pt-4 border-t border-[#E2E6EC] text-[13px] text-[#334155] leading-relaxed">
              {claim.summary}
            </p>
          </section>

          <section className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#E2E6EC] flex items-center justify-between">
              <h2 className="font-display text-[15px] font-semibold text-[#0F172A]">
                Detected Damage Regions ({effectiveDetections.length})
              </h2>
              {Object.keys(severityEdits).length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSeverityEdits({});
                    const resetEst = calculateRepairEstimate(
                      claim.detections,
                      laborTier,
                      claim.deductible,
                    );
                    setAdjustedAmount(resetEst.netPayout);
                  }}
                  className="inline-flex items-center gap-1 text-[12px] font-medium text-[#1D4ED8] hover:underline"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset edits
                </button>
              )}
            </div>
            <div className="divide-y divide-[#E2E6EC]">
              {effectiveDetections.map((det, idx) => {
                const isSelected = selectedDetIdx === idx;
                return (
                  <div
                    key={`${det.partKey}-${idx}`}
                    onClick={() => setSelectedDetIdx(idx)}
                    className={`px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer transition-colors ${
                      isSelected ? 'bg-[#EFF6FF]/60' : 'hover:bg-[#F8FAFC]'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-[14px] font-semibold text-[#0F172A]">
                        {det.partLabel}
                        <span className="font-normal text-[#64748B]"> · {det.damageType}</span>
                      </p>
                      <p className="text-[12px] text-[#475569]">{det.description}</p>
                      <p className="text-[11px] font-mono text-[#64748B] tabular-nums">
                        Box ({det.boxX}%, {det.boxY}%, {det.boxW}×{det.boxH}%) · Confidence{' '}
                        {formatPercent(det.confidence, 0)}
                      </p>
                    </div>
                    <div
                      className="flex items-center gap-2 shrink-0"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <label htmlFor={`det-sev-${idx}`} className="sr-only">
                        Severity for {det.partLabel}
                      </label>
                      <select
                        id={`det-sev-${idx}`}
                        value={det.severity}
                        onChange={(e) => {
                          const nextSev = e.target.value as DamageSeverity;
                          const nextEdits = { ...severityEdits, [idx]: nextSev };
                          setSeverityEdits(nextEdits);
                          const nextDets = claim.detections.map((item, itemIdx) => ({
                            ...item,
                            severity: nextEdits[itemIdx] ?? item.severity,
                          }));
                          const nextEst = calculateRepairEstimate(
                            nextDets,
                            laborTier,
                            claim.deductible,
                          );
                          setAdjustedAmount(nextEst.netPayout);
                        }}
                        className="h-9 px-2.5 text-[12px] font-medium bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                      >
                        <option value="minor">Minor</option>
                        <option value="moderate">Moderate</option>
                        <option value="severe">Severe</option>
                      </select>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* Right: Clear Fraud Verdict + Adjustable Claim Amount + Review Decision */}
        <div className="xl:col-span-5 bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
          <div
            role="tablist"
            aria-label="Inspection details tabs"
            className="grid grid-cols-3 border-b border-[#E2E6EC] bg-[#F8FAFC]"
          >
            {(
              [
                { id: 'review', label: 'Review & Decide' },
                { id: 'breakdown', label: 'Cost Breakdown' },
                { id: 'fraud', label: 'Fraud & SHAP' },
              ] as Array<{ id: InspectorTab; label: string }>
            ).map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`py-3 text-[13px] font-medium border-b-2 transition-colors whitespace-nowrap min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#1D4ED8] ${
                    active
                      ? 'border-[#1D4ED8] text-[#1D4ED8] bg-white'
                      : 'border-transparent text-[#64748B] hover:text-[#0F172A]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="p-5">
            {activeTab === 'review' && (
              <div className="space-y-5">
                {/* Screening Signal Banner (informational only, never pre-decides) */}
                <div className={`rounded-md border p-3.5 ${fraudBannerBg}`}>
                  <div className="flex items-start gap-2.5">
                    {liveFraud.tier === 'low' ? (
                      <ShieldCheck className="h-5 w-5 text-[#15803D] shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle
                        className={`h-5 w-5 shrink-0 mt-0.5 ${
                          liveFraud.tier === 'high' ? 'text-[#B91C1C]' : 'text-[#B45309]'
                        }`}
                      />
                    )}
                    <div className="min-w-0">
                      <p className={`text-[14px] font-semibold ${fraudColor}`}>
                        Screening Signal: {formatFraudTierLabel(liveFraud.tier)} —{' '}
                        <span className="font-mono tabular-nums">
                          {formatPercent(liveFraud.probability, 1)}
                        </span>
                      </p>
                      <p className="mt-0.5 text-[12px] text-[#334155] leading-snug">
                        {verdictSummary}
                      </p>
                      <p className="mt-1 text-[11.5px] font-medium text-[#475569]">
                        Screening signal only — the reviewer decides the claim outcome.
                      </p>
                    </div>
                  </div>
                </div>

                {/* Step 1: Adjust Amount & Choose Status */}
                <div className="space-y-4 pb-5 border-b border-[#E2E6EC]">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="text-[13px] font-semibold text-[#0F172A]">
                      1. Review & Update Claim Status
                    </h2>
                    <span className="text-[12px] text-[#64748B] font-mono tabular-nums">
                      Est. {formatCurrency(liveEstimate.netPayout)}
                    </span>
                  </div>

                  {/* Adjustable Claim Amount (INR) */}
                  <div className="space-y-2.5">
                    <label
                      htmlFor="adjustable-claim-amount"
                      className="block text-[12.5px] font-medium text-[#334155]"
                    >
                      Claim Amount (₹)
                    </label>
                    <div className="flex items-center gap-2">
                      <div className="relative flex-1">
                        <span
                          aria-hidden="true"
                          className="absolute left-3 top-1/2 -translate-y-1/2 font-mono text-[14px] text-[#64748B]"
                        >
                          ₹
                        </span>
                        <input
                          id="adjustable-claim-amount"
                          type="number"
                          min={0}
                          max={50000000}
                          step={500}
                          value={adjustedAmount}
                          onChange={(e) => {
                            const val = Math.max(0, Math.round(Number(e.target.value) || 0));
                            setAdjustedAmount(val);
                          }}
                          className="w-full h-10 pl-7 pr-3 font-mono font-semibold tabular-nums text-[15px] bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setAdjustedAmount(Math.max(0, Math.round(liveEstimate.netPayout * 0.9)))
                        }
                        className="h-10 px-2.5 text-[12px] font-mono font-medium text-[#334155] border border-[#CBD5E1] rounded-md hover:bg-[#F8FAFC] shrink-0"
                      >
                        −10%
                      </button>
                      <button
                        type="button"
                        onClick={() => setAdjustedAmount(liveEstimate.netPayout)}
                        className="h-10 px-2.5 text-[12px] font-medium text-[#334155] border border-[#CBD5E1] rounded-md hover:bg-[#F8FAFC] shrink-0 whitespace-nowrap"
                      >
                        Reset
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setAdjustedAmount(Math.round(liveEstimate.netPayout * 1.1))
                        }
                        className="h-10 px-2.5 text-[12px] font-mono font-medium text-[#334155] border border-[#CBD5E1] rounded-md hover:bg-[#F8FAFC] shrink-0"
                      >
                        +10%
                      </button>
                    </div>

                    <input
                      aria-label="Adjust claim payout slider"
                      type="range"
                      min={0}
                      max={sliderMax}
                      step={500}
                      value={Math.min(sliderMax, adjustedAmount)}
                      onChange={(e) => setAdjustedAmount(Number(e.target.value))}
                      className="w-full accent-[#1D4ED8]"
                    />

                    <div className="flex items-center justify-between text-[12px]">
                      <span className="text-[#64748B] font-mono tabular-nums">
                        Claim / Value:{' '}
                        {((Math.max(0, adjustedAmount + claim.deductible) / Math.max(1, claim.vehicleValue)) * 100).toFixed(1)}%
                      </span>
                      <span
                        className={`font-mono font-medium tabular-nums ${
                          !isAmountAdjusted
                            ? 'text-[#64748B]'
                            : amountDelta > 0
                              ? 'text-[#B45309]'
                              : 'text-[#15803D]'
                        }`}
                      >
                        {!isAmountAdjusted
                          ? 'Matches estimate'
                          : `${amountDelta > 0 ? '+' : '−'}${formatCurrency(Math.abs(amountDelta))} vs est.`}
                      </span>
                    </div>
                  </div>

                  {/* Reviewer-chosen decision (no option pre-selected for unreviewed claims) */}
                  <fieldset className="space-y-2">
                    <legend className="text-[12.5px] font-medium text-[#334155]">
                      Choose Claim Decision
                    </legend>
                    <div className="grid grid-cols-1 gap-2">
                      {(
                        [
                          {
                            id: 'accept' as ReviewerChoice,
                            label: isAmountAdjusted ? 'Accept at Adjusted Amount' : 'Accept Claim',
                            icon: CheckCircle2,
                            activeClass: 'border-[#15803D] bg-[#F0FDF4] text-[#15803D]',
                          },
                          {
                            id: 'inspection' as ReviewerChoice,
                            label: 'Request Physical Inspection',
                            icon: ClipboardCheck,
                            activeClass: 'border-[#D97706] bg-[#FFFBEB] text-[#B45309]',
                          },
                          {
                            id: 'reject' as ReviewerChoice,
                            label: 'Reject Claim',
                            icon: XCircle,
                            activeClass: 'border-[#DC2626] bg-[#FEF2F2] text-[#B91C1C]',
                          },
                        ] as const
                      ).map((opt) => {
                        const Icon = opt.icon;
                        const active = selectedChoice === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => {
                              setSelectedChoice(opt.id);
                              setActionError(null);
                            }}
                            className={`flex items-center justify-between px-3.5 py-2.5 rounded-md border text-[13px] font-medium transition-colors min-h-[42px] text-left ${
                              active
                                ? opt.activeClass
                                : 'border-[#CBD5E1] bg-white text-[#334155] hover:bg-[#F8FAFC]'
                            }`}
                          >
                            <span className="flex items-center gap-2">
                              <Icon className="h-4 w-4 shrink-0" />
                              <span>{opt.label}</span>
                            </span>
                            <span className="text-[11.5px] font-mono">
                              {active ? 'Selected' : 'Select'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>

                  <div>
                    <label
                      htmlFor="decision-notes"
                      className="block text-[12.5px] font-medium text-[#334155] mb-1.5"
                    >
                      Reviewer Notes
                    </label>
                    <textarea
                      id="decision-notes"
                      rows={3}
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="Write your assessment findings, payout rationale, or inspection instructions..."
                      className="w-full p-3 text-[13px] bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                    />
                  </div>

                  {actionError && (
                    <p
                      role="alert"
                      className="text-[12px] text-[#B91C1C] bg-[#FEF2F2] rounded-md px-3 py-2"
                    >
                      {actionError}
                    </p>
                  )}
                  {actionSuccess && (
                    <p
                      role="status"
                      className="text-[12px] text-[#15803D] bg-[#F0FDF4] rounded-md px-3 py-2"
                    >
                      {actionSuccess}
                    </p>
                  )}

                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleDecision}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-[13px] font-semibold text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] disabled:opacity-50 transition-colors min-h-[42px]"
                  >
                    <span>{submitting ? 'Updating Status...' : 'Update Status'}</span>
                  </button>
                </div>

                {/* Step 2: Send Status Update to Claimant */}
                <div className="space-y-3.5 pb-5 border-b border-[#E2E6EC]">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="text-[13px] font-semibold text-[#0F172A]">
                      2. Send Status to Claimant
                    </h2>
                    <span className={`text-[12px] font-medium ${statusColor}`}>
                      {formatStatusLabel(claim.status)}
                    </span>
                  </div>

                  {claim.status === 'pending_review' && (
                    <p className="text-[12px] text-[#475569] bg-[#F8FAFC] border border-[#E2E6EC] rounded-md px-3 py-2">
                      Update the claim status in Step 1 before sending an update to {claim.policyHolder}.
                    </p>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[13px]">
                    <div>
                      <label htmlFor="notify-email" className="block text-[12px] font-medium text-[#334155] mb-1">
                        Claimant Email
                      </label>
                      <input
                        id="notify-email"
                        type="email"
                        value={recipientEmail}
                        onChange={(e) => setRecipientEmail(e.target.value)}
                        placeholder="claimant@example.in"
                        className="w-full h-9 px-2.5 bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                      />
                    </div>
                    <div>
                      <label htmlFor="notify-phone" className="block text-[12px] font-medium text-[#334155] mb-1">
                        Claimant Phone
                      </label>
                      <input
                        id="notify-phone"
                        type="tel"
                        value={recipientPhone}
                        onChange={(e) => setRecipientPhone(e.target.value)}
                        placeholder="+91 98XXXXXXXX"
                        className="w-full h-9 px-2.5 font-mono bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-[#334155]">Channel</span>
                    <div className="inline-flex rounded-md border border-[#CBD5E1] overflow-hidden text-[12px]">
                      {(
                        [
                          { id: 'email' as NotificationChannel, label: 'Email' },
                          { id: 'sms' as NotificationChannel, label: 'SMS' },
                          { id: 'both' as NotificationChannel, label: 'Both' },
                        ] as const
                      ).map((ch) => (
                        <button
                          key={ch.id}
                          type="button"
                          onClick={() => setNotifyChannel(ch.id)}
                          className={`px-3 py-1.5 font-medium transition-colors ${
                            notifyChannel === ch.id
                              ? 'bg-[#1D4ED8] text-white'
                              : 'bg-white text-[#475569] hover:bg-[#F8FAFC]'
                          }`}
                        >
                          {ch.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label
                        htmlFor="notify-message"
                        className="text-[12px] font-medium text-[#334155]"
                      >
                        Message to Claimant
                      </label>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleDraftMessage}
                          className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#1D4ED8] hover:underline"
                        >
                          <FileText className="h-3 w-3" />
                          <span>Draft from status</span>
                        </button>
                        <button
                          type="button"
                          disabled={!notifyMessage.trim()}
                          onClick={handleCopyMessage}
                          className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#475569] hover:text-[#0F172A] disabled:opacity-40"
                        >
                          <Copy className="h-3 w-3" />
                          <span>{copiedMsg ? 'Copied' : 'Copy'}</span>
                        </button>
                      </div>
                    </div>
                    <textarea
                      id="notify-message"
                      rows={3}
                      value={notifyMessage}
                      onChange={(e) => setNotifyMessage(e.target.value)}
                      placeholder="Write the status message you want to send to the claimant..."
                      className="w-full p-2.5 text-[13px] bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                    />
                  </div>

                  {notifyError && (
                    <p
                      role="alert"
                      className="text-[12px] text-[#B91C1C] bg-[#FEF2F2] rounded-md px-3 py-2"
                    >
                      {notifyError}
                    </p>
                  )}
                  {notifySuccess && (
                    <p
                      role="status"
                      className="text-[12px] text-[#15803D] bg-[#F0FDF4] rounded-md px-3 py-2"
                    >
                      {notifySuccess}
                    </p>
                  )}

                  <button
                    type="button"
                    disabled={sendingNotify || claim.status === 'pending_review'}
                    onClick={handleSendStatus}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-[13px] font-medium text-white bg-[#0F172A] rounded-md hover:bg-[#1E293B] disabled:opacity-45 disabled:cursor-not-allowed transition-colors min-h-[42px]"
                  >
                    <Send className="h-4 w-4 shrink-0" />
                    <span>
                      {sendingNotify ? 'Sending Update...' : 'Send Status to Claimant'}
                    </span>
                  </button>
                  <p className="text-[11px] text-[#64748B]">
                    Recorded in PostgreSQL claim history; connect an email/SMS gateway for live carrier dispatch.
                  </p>
                </div>

                {/* Sent Notifications History */}
                <div className="space-y-2.5 pb-4 border-b border-[#E2E6EC]">
                  <h3 className="text-[13px] font-semibold text-[#0F172A]">
                    Claimant Updates Sent ({claim.notifications?.length ?? 0})
                  </h3>
                  {claim.notifications && claim.notifications.length > 0 ? (
                    <ol className="space-y-2">
                      {claim.notifications.slice(0, 3).map((n) => (
                        <li
                          key={n.id}
                          className="pb-2 border-b border-[#F1F5F9] last:border-b-0 last:pb-0 text-[12px] space-y-0.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#0F172A]">
                              {formatStatusLabel(n.statusSent)} ·{' '}
                              {n.channel === 'both' ? 'Email & SMS' : n.channel.toUpperCase()}
                            </span>
                            <span className="font-mono text-[#64748B] tabular-nums">
                              {new Date(n.createdAt).toLocaleDateString('en-IN')}
                            </span>
                          </div>
                          <p className="text-[#475569]">{n.message}</p>
                          <p className="text-[#64748B] font-mono">
                            To: {n.channel === 'email' ? n.recipientEmail : n.channel === 'sms' ? n.recipientPhone : `${n.recipientEmail}, ${n.recipientPhone}`}
                          </p>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="text-[12px] text-[#64748B]">
                      No status updates sent to the claimant yet.
                    </p>
                  )}
                </div>

                {/* Audit History */}
                <div>
                  <h3 className="text-[13px] font-semibold text-[#0F172A] mb-2.5">
                    Decision Audit History
                  </h3>
                  {claim.auditEntries && claim.auditEntries.length > 0 ? (
                    <ol className="space-y-2.5">
                      {claim.auditEntries.slice(0, 4).map((entry) => (
                        <li
                          key={entry.id}
                          className="pb-2.5 border-b border-[#F1F5F9] last:border-b-0 last:pb-0 text-[12px] space-y-0.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[#0F172A]">
                              {formatStatusLabel(entry.nextStatus)}
                            </span>
                            <span className="font-mono text-[#64748B] tabular-nums">
                              {new Date(entry.createdAt).toLocaleDateString('en-IN')}
                            </span>
                          </div>
                          <p className="text-[#475569]">{entry.notes}</p>
                          <p className="text-[#64748B] font-mono tabular-nums">
                            {entry.actorEmail} · Final {formatCurrency(entry.finalTotal)}
                          </p>
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="text-[12px] text-[#64748B]">No audit entries recorded yet.</p>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'breakdown' && (
              <div className="space-y-5">
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="labor-tier" className="text-[13px] font-medium text-[#334155]">
                    Garage Labor Rate Tier
                  </label>
                  <select
                    id="labor-tier"
                    value={laborTier}
                    onChange={(e) => {
                      const nextTier = e.target.value as LaborTier;
                      setLaborTier(nextTier);
                      const nextEst = calculateRepairEstimate(
                        effectiveDetections,
                        nextTier,
                        claim.deductible,
                      );
                      setAdjustedAmount(nextEst.netPayout);
                    }}
                    className="h-9 px-3 text-[13px] bg-white border border-[#CBD5E1] rounded-md text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                  >
                    {(Object.keys(LABOR_RATES) as LaborTier[]).map((tier) => (
                      <option key={tier} value={tier}>
                        {LABOR_RATES[tier].label} (₹{LABOR_RATES[tier].ratePerHour}/hr)
                      </option>
                    ))}
                  </select>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-[13px] border-collapse">
                    <thead>
                      <tr className="border-b border-[#E2E6EC] text-[12px] font-medium text-[#64748B]">
                        <th className="py-2 text-left">Component</th>
                        <th className="py-2 text-right">Parts</th>
                        <th className="py-2 text-right">Labor</th>
                        <th className="py-2 text-right">Paint</th>
                        <th className="py-2 text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F1F5F9]">
                      {liveEstimate.lines.map((line, idx) => (
                        <tr key={`${line.partKey}-${idx}`}>
                          <td className="py-2.5 pr-2">
                            <p className="font-medium text-[#0F172A]">{line.partLabel}</p>
                            <p className="text-[11px] text-[#64748B] font-mono tabular-nums">
                              {formatSeverityLabel(line.severity)} · {line.laborHours}h
                            </p>
                          </td>
                          <td className="py-2.5 text-right font-mono tabular-nums text-[#334155]">
                            {formatCurrency(line.partsCost)}
                          </td>
                          <td className="py-2.5 text-right font-mono tabular-nums text-[#334155]">
                            {formatCurrency(line.laborCost)}
                          </td>
                          <td className="py-2.5 text-right font-mono tabular-nums text-[#334155]">
                            {line.paintCost > 0 ? formatCurrency(line.paintCost) : '—'}
                          </td>
                          <td className="py-2.5 text-right font-mono font-medium tabular-nums text-[#0F172A]">
                            {formatCurrency(line.lineTotal)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <dl className="pt-4 border-t border-[#E2E6EC] space-y-2 text-[13px]">
                  <div className="flex justify-between">
                    <dt className="text-[#475569]">Parts Subtotal</dt>
                    <dd className="font-mono tabular-nums text-[#0F172A]">
                      {formatCurrency(liveEstimate.partsTotal)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#475569]">
                      Labor Subtotal (₹{liveEstimate.laborRatePerHour}/hr)
                    </dt>
                    <dd className="font-mono tabular-nums text-[#0F172A]">
                      {formatCurrency(liveEstimate.laborTotal)}
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#475569]">Paint & Refinish</dt>
                    <dd className="font-mono tabular-nums text-[#0F172A]">
                      {formatCurrency(liveEstimate.paintTotal)}
                    </dd>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-[#E2E6EC]">
                    <dt className="font-medium text-[#0F172A]">Gross Repair Estimate</dt>
                    <dd className="font-mono font-semibold tabular-nums text-[#0F172A]">
                      {formatCurrency(liveEstimate.subtotal)}
                    </dd>
                  </div>
                  <div className="flex justify-between text-[#64748B]">
                    <dt>Compulsory Deductible</dt>
                    <dd className="font-mono tabular-nums">
                      −{formatCurrency(liveEstimate.deductible)}
                    </dd>
                  </div>
                  <div className="flex justify-between pt-2 border-t border-[#E2E6EC] text-[15px]">
                    <dt className="font-semibold text-[#0F172A]">Model Net Payout</dt>
                    <dd className="font-mono font-bold tabular-nums text-[#1D4ED8]">
                      {formatCurrency(liveEstimate.netPayout)}
                    </dd>
                  </div>
                </dl>

                <button
                  type="button"
                  onClick={() => setActiveTab('review')}
                  className="w-full py-2.5 text-[13px] font-medium text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] transition-colors min-h-[42px]"
                >
                  Adjust Amount & Decide
                </button>
              </div>
            )}

            {activeTab === 'fraud' && (
              <div className="space-y-5">
                <div className="flex items-baseline justify-between gap-2 pb-4 border-b border-[#E2E6EC]">
                  <div>
                    <p className="text-[12px] font-medium text-[#64748B]">Fraud Risk Score</p>
                    <p className={`mt-1 font-mono text-[28px] font-bold tabular-nums ${fraudColor}`}>
                      {formatPercent(liveFraud.probability, 1)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className={`text-[14px] font-semibold ${fraudColor}`}>
                      {formatFraudTierLabel(liveFraud.tier)}
                    </p>
                    <p className="text-[12px] text-[#64748B] font-mono tabular-nums">
                      log-odds {liveFraud.finalLogOdds > 0 ? '+' : ''}
                      {liveFraud.finalLogOdds.toFixed(2)}
                    </p>
                  </div>
                </div>

                <div>
                  <h3 className="text-[13px] font-semibold text-[#0F172A] mb-1">
                    SHAP Feature Attribution
                  </h3>
                  <p className="text-[12px] text-[#64748B] mb-3">
                    Red bars push the claim toward fraud; green bars indicate genuine claim signals.
                  </p>

                  <div className="h-[260px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={shapChartData}
                        layout="vertical"
                        margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E6EC" horizontal={false} />
                        <XAxis
                          type="number"
                          domain={shapDomain}
                          tick={{ fontSize: 11, fill: '#64748B' }}
                          axisLine={{ stroke: '#CBD5E1' }}
                        />
                        <YAxis
                          type="category"
                          dataKey="name"
                          width={122}
                          tick={{ fontSize: 11, fill: '#334155' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <ReferenceLine x={0} stroke="#0F172A" strokeWidth={1} />
                        <Tooltip
                          formatter={(value) => {
                            const num = Number(value);
                            return [`${num > 0 ? '+' : ''}${num.toFixed(2)} log-odds`, 'SHAP'];
                          }}
                          contentStyle={{
                            borderRadius: 6,
                            border: '1px solid #E2E6EC',
                            fontSize: 12,
                          }}
                        />
                        <Bar dataKey="value" radius={[0, 3, 3, 0]}>
                          {shapChartData.map((entry, idx) => (
                            <Cell
                              key={`cell-${idx}`}
                              fill={entry.value >= 0 ? '#DC2626' : '#15803D'}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <dl className="divide-y divide-[#F1F5F9] border-t border-[#E2E6EC] text-[12px]">
                  {liveFraud.contributions.map((item) => (
                    <div
                      key={item.feature}
                      className="py-2 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <dt className="font-medium text-[#0F172A] truncate">{item.label}</dt>
                        <dd className="text-[#64748B]">{item.value}</dd>
                      </div>
                      <span
                        className={`font-mono font-semibold tabular-nums shrink-0 ${
                          item.contribution >= 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                        }`}
                      >
                        {item.contribution >= 0 ? '+' : ''}
                        {item.contribution.toFixed(2)}
                      </span>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
