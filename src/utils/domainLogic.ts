import type {
  ClaimDraftInput,
  ClaimRecord,
  ClaimStatus,
  DamageDetection,
  DamageSeverity,
  FraudEvaluation,
  FraudInput,
  FraudTier,
  LaborTier,
  NotificationChannel,
  QueueMetrics,
  RepairEstimateSummary,
  ShapContribution,
} from './types.ts';

export const LABOR_RATES: Record<LaborTier, { label: string; ratePerHour: number; paintPerPanel: number }> = {
  standard: { label: 'Standard Garage', ratePerHour: 950, paintPerPanel: 4500 },
  certified: { label: 'Authorized Body Shop', ratePerHour: 1450, paintPerPanel: 6200 },
  oem: { label: 'OEM Service Center', ratePerHour: 2100, paintPerPanel: 8400 },
};

export interface PartCatalogEntry {
  label: string;
  basePartCost: number;
  baseLaborHours: number;
  paintRequired: boolean;
}

export const STANDARD_PARTS_CATALOG: Record<string, PartCatalogEntry> = {
  front_bumper: { label: 'Front Bumper', basePartCost: 14500, baseLaborHours: 3.5, paintRequired: true },
  rear_bumper: { label: 'Rear Bumper', basePartCost: 13200, baseLaborHours: 3.2, paintRequired: true },
  front_left_fender: { label: 'Front Left Fender', basePartCost: 11800, baseLaborHours: 4.0, paintRequired: true },
  front_right_fender: { label: 'Front Right Fender', basePartCost: 11800, baseLaborHours: 4.0, paintRequired: true },
  rear_quarter_panel: { label: 'Rear Quarter Panel', basePartCost: 24500, baseLaborHours: 6.5, paintRequired: true },
  hood_panel: { label: 'Hood Panel', basePartCost: 19500, baseLaborHours: 3.8, paintRequired: true },
  headlight_assembly: { label: 'Headlight Assembly', basePartCost: 17500, baseLaborHours: 1.8, paintRequired: false },
  left_taillight: { label: 'Left Taillight', basePartCost: 9800, baseLaborHours: 1.3, paintRequired: false },
  right_taillight: { label: 'Right Taillight', basePartCost: 9800, baseLaborHours: 1.3, paintRequired: false },
  front_right_door: { label: 'Front Right Door', basePartCost: 21000, baseLaborHours: 4.5, paintRequired: true },
  rear_right_door: { label: 'Rear Right Door', basePartCost: 19500, baseLaborHours: 4.2, paintRequired: true },
  front_left_door: { label: 'Front Left Door', basePartCost: 21000, baseLaborHours: 4.5, paintRequired: true },
  rear_left_door: { label: 'Rear Left Door', basePartCost: 19500, baseLaborHours: 4.2, paintRequired: true },
  lower_door_trim: { label: 'Lower Door Trim', basePartCost: 5400, baseLaborHours: 1.6, paintRequired: true },
  wheel_arch_trim: { label: 'Wheel Arch Trim', basePartCost: 4800, baseLaborHours: 1.4, paintRequired: false },
  front_windshield: { label: 'Front Windshield', basePartCost: 16800, baseLaborHours: 2.5, paintRequired: false },
  rear_liftgate: { label: 'Rear Liftgate', basePartCost: 31500, baseLaborHours: 5.5, paintRequired: true },
  side_mirror: { label: 'Side Mirror Assembly', basePartCost: 7200, baseLaborHours: 1.2, paintRequired: true },
  grille: { label: 'Front Grille', basePartCost: 8400, baseLaborHours: 1.5, paintRequired: false },
  other_panel: { label: 'Exterior Body Panel', basePartCost: 11500, baseLaborHours: 3.0, paintRequired: true },
};

const SEVERITY_PART_MULTIPLIER: Record<DamageSeverity, number> = {
  minor: 0.35,
  moderate: 0.78,
  severe: 1.25,
};

const SEVERITY_LABOR_MULTIPLIER: Record<DamageSeverity, number> = {
  minor: 0.5,
  moderate: 0.9,
  severe: 1.35,
};

const SEVERITY_RANK: Record<DamageSeverity, number> = {
  minor: 1,
  moderate: 2,
  severe: 3,
};

export function normalizePartKey(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  if (cleaned in STANDARD_PARTS_CATALOG) return cleaned;
  if (cleaned.includes('windshield') || cleaned.includes('glass')) return 'front_windshield';
  if (cleaned.includes('headlight') || cleaned.includes('headlamp')) return 'headlight_assembly';
  if (cleaned.includes('taillight') || cleaned.includes('tail_lamp')) return 'left_taillight';
  if (cleaned.includes('liftgate') || cleaned.includes('tailgate') || cleaned.includes('hatch') || cleaned.includes('trunk')) return 'rear_liftgate';
  if (cleaned.includes('rear') && cleaned.includes('bumper')) return 'rear_bumper';
  if (cleaned.includes('bumper')) return 'front_bumper';
  if (cleaned.includes('quarter')) return 'rear_quarter_panel';
  if (cleaned.includes('fender') && cleaned.includes('right')) return 'front_right_fender';
  if (cleaned.includes('fender')) return 'front_left_fender';
  if (cleaned.includes('hood') || cleaned.includes('bonnet')) return 'hood_panel';
  if (cleaned.includes('arch')) return 'wheel_arch_trim';
  if (cleaned.includes('trim') || cleaned.includes('rocker') || cleaned.includes('sill')) return 'lower_door_trim';
  if (cleaned.includes('rear') && cleaned.includes('door')) return 'rear_right_door';
  if (cleaned.includes('door')) return 'front_right_door';
  if (cleaned.includes('mirror')) return 'side_mirror';
  if (cleaned.includes('grille')) return 'grille';
  return 'other_panel';
}

export function derivePartCosts(partKey: string, severity: DamageSeverity): {
  partsCost: number;
  laborHours: number;
  paintRequired: boolean;
} {
  const entry = STANDARD_PARTS_CATALOG[partKey] ?? STANDARD_PARTS_CATALOG['other_panel'];
  const partsCost = Math.round(entry.basePartCost * SEVERITY_PART_MULTIPLIER[severity]);
  const laborHours = Math.round(entry.baseLaborHours * SEVERITY_LABOR_MULTIPLIER[severity] * 10) / 10;
  return {
    partsCost,
    laborHours,
    paintRequired: entry.paintRequired,
  };
}

export function getOverallSeverity(detections: Array<{ severity: DamageSeverity }>): DamageSeverity {
  if (detections.length === 0) return 'minor';
  let maxRank = 1;
  for (const d of detections) {
    const rank = SEVERITY_RANK[d.severity] ?? 1;
    if (rank > maxRank) maxRank = rank;
  }
  if (maxRank >= 3) return 'severe';
  if (maxRank === 2) return 'moderate';
  return 'minor';
}

export function calculateRepairEstimate(
  detections: DamageDetection[],
  laborTier: LaborTier,
  deductible: number,
): RepairEstimateSummary {
  const tierSpec = LABOR_RATES[laborTier];
  const safeDeductible = Math.max(0, Math.round(deductible));

  const lines = detections.map((det) => {
    const derived = derivePartCosts(det.partKey, det.severity);
    const partsCost = derived.partsCost;
    const laborHours = derived.laborHours;
    const laborCost = Math.round(laborHours * tierSpec.ratePerHour);
    const paintCost = derived.paintRequired
      ? Math.round(tierSpec.paintPerPanel * (det.severity === 'minor' ? 0.55 : det.severity === 'moderate' ? 0.85 : 1.0))
      : 0;
    const lineTotal = partsCost + laborCost + paintCost;
    return {
      partKey: det.partKey,
      partLabel: det.partLabel,
      severity: det.severity,
      partsCost,
      laborHours,
      laborCost,
      paintCost,
      lineTotal,
    };
  });

  const partsTotal = lines.reduce((sum, l) => sum + l.partsCost, 0);
  const laborTotal = lines.reduce((sum, l) => sum + l.laborCost, 0);
  const paintTotal = lines.reduce((sum, l) => sum + l.paintCost, 0);
  const subtotal = partsTotal + laborTotal + paintTotal;
  const netPayout = Math.max(0, subtotal - safeDeductible);

  return {
    laborRatePerHour: tierSpec.ratePerHour,
    laborTier,
    partsTotal,
    laborTotal,
    paintTotal,
    subtotal,
    deductible: safeDeductible,
    netPayout,
    overallSeverity: getOverallSeverity(detections),
    lines,
  };
}

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-x));
}

export function getFraudTier(probability: number): FraudTier {
  if (probability >= 0.65) return 'high';
  if (probability >= 0.35) return 'elevated';
  return 'low';
}

/**
 * Deterministic additive log-odds fraud screening model mirroring an XGBoost
 * binary classifier with exact SHAP feature attributions that sum to the
 * predicted log-odds margin.
 */
export function evaluateFraudRisk(input: FraudInput): FraudEvaluation {
  const baseLogOdds = -1.75; // ~14.8% baseline prior in escalated motor claims pool
  const value = Math.max(1000, input.vehicleValue);
  const ratio = input.estimatedTotal / value;

  const rawFeatures: Array<{ feature: string; label: string; value: string; contribution: number }> = [];

  // 1. Repair-to-value ratio
  let ratioContrib = -0.35;
  if (ratio >= 0.42) ratioContrib = 1.05;
  else if (ratio >= 0.28) ratioContrib = 0.65;
  else if (ratio >= 0.16) ratioContrib = 0.15;
  rawFeatures.push({
    feature: 'repair_to_value_ratio',
    label: 'Repair-to-Value Ratio',
    value: `${(ratio * 100).toFixed(1)}%`,
    contribution: ratioContrib,
  });

  // 2. Prior claims frequency (12 months)
  let freqContrib = -0.45;
  if (input.priorClaims12m >= 3) freqContrib = 1.35;
  else if (input.priorClaims12m === 2) freqContrib = 0.85;
  else if (input.priorClaims12m === 1) freqContrib = 0.2;
  rawFeatures.push({
    feature: 'prior_claims_12m',
    label: 'Prior Claims (12m)',
    value: `${input.priorClaims12m} claim${input.priorClaims12m === 1 ? '' : 's'}`,
    contribution: freqContrib,
  });

  // 3. Policy seasoning (early claim spike)
  let ageContrib = -0.4;
  if (input.policyAgeDays < 30) ageContrib = 1.25;
  else if (input.policyAgeDays < 90) ageContrib = 0.72;
  else if (input.policyAgeDays < 180) ageContrib = 0.18;
  rawFeatures.push({
    feature: 'policy_age_days',
    label: 'Policy Age at Loss',
    value: `${input.policyAgeDays} days`,
    contribution: ageContrib,
  });

  // 4. Incident timestamp anomaly (late-night window 23:00–04:59)
  const isLateNight = input.incidentHour >= 23 || input.incidentHour <= 4;
  const isEvening = input.incidentHour >= 20 && input.incidentHour <= 22;
  const hourContrib = isLateNight ? 0.62 : isEvening ? 0.18 : -0.25;
  const paddedHour = `${String(input.incidentHour).padStart(2, '0')}:00`;
  rawFeatures.push({
    feature: 'incident_hour',
    label: 'Incident Time Window',
    value: isLateNight ? `${paddedHour} (Late Night)` : `${paddedHour} (Standard)`,
    contribution: hourContrib,
  });

  // 5. Location distance anomaly
  let distContrib = -0.22;
  if (input.distanceFromHomeKm >= 150) distContrib = 0.68;
  else if (input.distanceFromHomeKm >= 60) distContrib = 0.34;
  else if (input.distanceFromHomeKm >= 25) distContrib = 0.08;
  rawFeatures.push({
    feature: 'distance_from_home_km',
    label: 'Distance from Garaging ZIP',
    value: `${Math.round(input.distanceFromHomeKm)} km`,
    contribution: distContrib,
  });

  // 6. Photo EXIF / capture metadata consistency
  rawFeatures.push({
    feature: 'photo_metadata_mismatch',
    label: 'Photo Metadata Integrity',
    value: input.photoMetadataMismatch ? 'EXIF / GPS Mismatch' : 'Verified Match',
    contribution: input.photoMetadataMismatch ? 0.92 : -0.3,
  });

  // 7. Severity alignment signal
  const sevContrib =
    input.overallSeverity === 'severe' ? 0.2 : input.overallSeverity === 'moderate' ? 0.05 : -0.18;
  rawFeatures.push({
    feature: 'damage_severity_index',
    label: 'Damage Severity Profile',
    value: input.overallSeverity.charAt(0).toUpperCase() + input.overallSeverity.slice(1),
    contribution: sevContrib,
  });

  const contributions: ShapContribution[] = rawFeatures
    .map((f) => ({
      ...f,
      contribution: Math.round(f.contribution * 100) / 100,
      direction: (f.contribution >= 0 ? 'increases_risk' : 'decreases_risk') as
        | 'increases_risk'
        | 'decreases_risk',
    }))
    .sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution));

  const finalLogOdds =
    Math.round(
      (baseLogOdds + contributions.reduce((acc, item) => acc + item.contribution, 0)) * 100,
    ) / 100;
  const probability = Math.round(sigmoid(finalLogOdds) * 1000) / 1000;

  return {
    baseLogOdds,
    finalLogOdds,
    probability,
    tier: getFraudTier(probability),
    contributions,
  };
}

export function validateClaimDraft(draft: Partial<ClaimDraftInput>): string[] {
  const errors: string[] = [];
  if (!draft.policyNumber || draft.policyNumber.trim().length < 4) {
    errors.push('Policy number must be at least 4 characters.');
  }
  if (!draft.policyHolder || draft.policyHolder.trim().length < 2) {
    errors.push('Policy holder name is required.');
  }
  if (!draft.vehicleMake || draft.vehicleMake.trim().length < 2) {
    errors.push('Vehicle make is required.');
  }
  if (!draft.vehicleModel || draft.vehicleModel.trim().length < 1) {
    errors.push('Vehicle model is required.');
  }
  const year = Number(draft.vehicleYear);
  if (!Number.isFinite(year) || year < 1990 || year > 2028) {
    errors.push('Vehicle year must be between 1990 and 2028.');
  }
  const value = Number(draft.vehicleValue);
  if (!Number.isFinite(value) || value < 50000 || value > 50000000) {
    errors.push('Vehicle value must be between ₹50,000 and ₹5,00,00,000.');
  }
  const deductible = Number(draft.deductible);
  if (!Number.isFinite(deductible) || deductible < 0 || deductible > 500000) {
    errors.push('Deductible must be between ₹0 and ₹5,00,000.');
  }
  const hour = Number(draft.incidentHour);
  if (!Number.isFinite(hour) || hour < 0 || hour > 23) {
    errors.push('Incident hour must be between 0 and 23.');
  }
  if (!draft.locationCity || draft.locationCity.trim().length < 2) {
    errors.push('Incident city/location is required.');
  }
  if (!draft.incidentDate || !/^\d{4}-\d{2}-\d{2}$/.test(draft.incidentDate)) {
    errors.push('Incident date must use YYYY-MM-DD format.');
  }
  if (!draft.imageUrl || draft.imageUrl.trim().length === 0) {
    errors.push('A vehicle damage photo is required.');
  }
  if (!Array.isArray(draft.detections) || draft.detections.length === 0) {
    errors.push('Run damage analysis to detect at least one damaged panel before saving.');
  }
  if (draft.claimantEmail && draft.claimantEmail.trim().length > 0) {
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.claimantEmail.trim());
    if (!emailOk) {
      errors.push('Claimant email address format is invalid.');
    }
  }
  return errors;
}

export function computeQueueMetrics(claims: ClaimRecord[]): QueueMetrics {
  const totalClaims = claims.length;
  const pendingReview = claims.filter((c) => c.status === 'pending_review').length;
  const highFraudRisk = claims.filter((c) => c.fraudTier === 'high').length;
  const approvedCount = claims.filter(
    (c) => c.status === 'approved' || c.status === 'overridden',
  ).length;
  const totalEstimatedExposure = claims.reduce(
    (sum, c) =>
      sum + (c.status === 'rejected' ? 0 : (c.decisionAmount ?? c.netPayout)),
    0,
  );
  const avgRepairEstimate =
    totalClaims > 0
      ? Math.round(claims.reduce((sum, c) => sum + c.estimatedTotal, 0) / totalClaims)
      : 0;

  let confSum = 0;
  let confCount = 0;
  for (const claim of claims) {
    for (const det of claim.detections) {
      confSum += det.confidence;
      confCount += 1;
    }
  }
  const avgConfidence = confCount > 0 ? Math.round((confSum / confCount) * 1000) / 10 : 0;

  return {
    totalClaims,
    pendingReview,
    highFraudRisk,
    approvedCount,
    totalEstimatedExposure,
    avgRepairEstimate,
    avgConfidence,
  };
}

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatPercent(ratio: number, digits = 0): string {
  return `${(ratio * 100).toFixed(digits)}%`;
}

export function formatStatusLabel(status: string): string {
  switch (status) {
    case 'pending_review':
      return 'Awaiting Review';
    case 'approved':
      return 'Accepted';
    case 'overridden':
      return 'Adjusted & Accepted';
    case 'inspection_requested':
      return 'Inspection Requested';
    case 'siu_escalated':
      return 'SIU Escalated';
    case 'rejected':
      return 'Rejected';
    default:
      return status;
  }
}

export function formatSeverityLabel(severity: DamageSeverity): string {
  switch (severity) {
    case 'minor':
      return 'Minor';
    case 'moderate':
      return 'Moderate';
    case 'severe':
      return 'Severe';
  }
}

export function formatFraudTierLabel(tier: FraudTier): string {
  switch (tier) {
    case 'low':
      return 'Genuine';
    case 'elevated':
      return 'Needs Scrutiny';
    case 'high':
      return 'Likely Fraud';
  }
}

export function getFraudVerdictSummary(contributions: ShapContribution[], tier: FraudTier): string {
  if (tier === 'low') {
    const cleanSignals = contributions
      .filter((c) => c.contribution < 0)
      .slice(0, 2)
      .map((c) => `${c.label}: ${c.value}`);
    return cleanSignals.length > 0
      ? cleanSignals.join(' · ')
      : 'No suspicious claim patterns detected';
  }
  const redFlags = contributions
    .filter((c) => c.contribution > 0)
    .slice(0, 2)
    .map((c) => `${c.label}: ${c.value}`);
  return redFlags.length > 0
    ? redFlags.join(' · ')
    : 'Elevated risk profile detected';
}

export function buildClaimantStatusMessage(params: {
  policyHolder: string;
  claimNumber: string;
  status: ClaimStatus;
  payoutAmount: number;
  notes?: string;
}): string {
  const formattedAmt = formatCurrency(params.payoutAmount);
  const noteText = params.notes?.trim() ? ` Note from reviewer: ${params.notes.trim()}` : '';

  switch (params.status) {
    case 'approved':
      return `Dear ${params.policyHolder}, your motor claim ${params.claimNumber} has been accepted with an approved payout of ${formattedAmt}.${noteText}`;
    case 'overridden':
      return `Dear ${params.policyHolder}, after review your motor claim ${params.claimNumber} has been accepted at an adjusted payout of ${formattedAmt}.${noteText}`;
    case 'inspection_requested':
      return `Dear ${params.policyHolder}, our reviewer has requested a physical vehicle inspection for motor claim ${params.claimNumber} before final settlement.${noteText}`;
    case 'rejected':
      return `Dear ${params.policyHolder}, after review we are unable to approve motor claim ${params.claimNumber} at this time (payout: ${formatCurrency(0)}).${noteText}`;
    case 'siu_escalated':
      return `Dear ${params.policyHolder}, your motor claim ${params.claimNumber} has been placed under additional verification review.${noteText}`;
    default:
      return `Dear ${params.policyHolder}, your motor claim ${params.claimNumber} is currently awaiting reviewer assessment.${noteText}`;
  }
}

export function validateClaimantNotification(params: {
  channel: NotificationChannel;
  recipientEmail: string;
  recipientPhone: string;
  message: string;
}): string[] {
  const errors: string[] = [];
  const email = params.recipientEmail.trim();
  const phone = params.recipientPhone.trim();
  const message = params.message.trim();

  if (params.channel === 'email' || params.channel === 'both') {
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.push('Enter a valid claimant email address.');
    }
  }

  if (params.channel === 'sms' || params.channel === 'both') {
    const digits = phone.replace(/\D/g, '');
    if (digits.length < 10 || digits.length > 15) {
      errors.push('Enter a valid claimant phone number (10–15 digits).');
    }
  }

  if (message.length < 8) {
    errors.push('Write a clear status message (at least 8 characters) to send to the claimant.');
  } else if (message.length > 1500) {
    errors.push('Status message must be 1,500 characters or fewer.');
  }

  return errors;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function parseEnvAdminEmails(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((item) => normalizeEmail(item))
    .filter((item) => item.length > 0);
}

export function isAuthorizedAdminEmail(
  email: string | undefined,
  allowlistEmails: string[],
  envAdminEmails: string[] = [],
): boolean {
  if (!email) return false;
  const target = normalizeEmail(email);
  if (!target) return false;
  const normalizedSet = new Set([
    ...allowlistEmails.map((e) => normalizeEmail(e)),
    ...envAdminEmails.map((e) => normalizeEmail(e)),
  ]);
  return normalizedSet.has(target);
}

export function canCustomerAccessClaim(
  claim: { createdByUid?: string | null; claimantEmail?: string | null },
  user: { uid: string; email?: string | null },
): boolean {
  if (claim.createdByUid && claim.createdByUid === user.uid) return true;
  if (claim.claimantEmail && user.email) {
    return normalizeEmail(claim.claimantEmail) === normalizeEmail(user.email);
  }
  return false;
}

export function validateAllowlistEntry(params: {
  email: string;
  fullName?: string;
}): string[] {
  const errors: string[] = [];
  const email = normalizeEmail(params.email);
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.push('Enter a valid insurance company email address.');
  }
  if (params.fullName !== undefined && params.fullName.trim().length > 100) {
    errors.push('Full name must be 100 characters or fewer.');
  }
  return errors;
}

export function validateAdminAccessRequest(params: {
  fullName: string;
  employeeId?: string;
  department?: string;
  requestNote?: string;
}): string[] {
  const errors: string[] = [];
  const name = params.fullName.trim();
  if (name.length < 2) {
    errors.push('Enter your full name (at least 2 characters).');
  } else if (name.length > 100) {
    errors.push('Full name must be 100 characters or fewer.');
  }
  if (params.employeeId !== undefined && params.employeeId.trim().length > 60) {
    errors.push('Employee ID must be 60 characters or fewer.');
  }
  if (params.department !== undefined && params.department.trim().length > 80) {
    errors.push('Department must be 80 characters or fewer.');
  }
  if (params.requestNote !== undefined && params.requestNote.trim().length > 500) {
    errors.push('Reason / note must be 500 characters or fewer.');
  }
  return errors;
}

export function formatAdminRequestStatusLabel(status: string): string {
  switch (status) {
    case 'pending':
      return 'Pending Approval';
    case 'approved':
      return 'Accepted by Company';
    case 'rejected':
      return 'Declined';
    default:
      return status;
  }
}

export function isSafeImageUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('/src/assets/')) return true;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(url)) return true;
  if (/^https:\/\//i.test(url)) return true;
  return false;
}
