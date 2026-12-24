import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildClaimantStatusMessage,
  calculateRepairEstimate,
  canCustomerAccessClaim,
  computeQueueMetrics,
  evaluateFraudRisk,
  formatCurrency,
  formatAdminRequestStatusLabel,
  formatFraudTierLabel,
  formatStatusLabel,
  getFraudVerdictSummary,
  getOverallSeverity,
  isAuthorizedAdminEmail,
  isSafeImageUrl,
  normalizePartKey,
  parseEnvAdminEmails,
  validateAdminAccessRequest,
  validateAllowlistEntry,
  validateClaimantNotification,
  validateClaimDraft,
} from './domainLogic';
import type { ClaimRecord, DamageDetection } from './types';

const sampleDetections: DamageDetection[] = [
  {
    partKey: 'front_bumper',
    partLabel: 'Front Bumper',
    damageType: 'Crush & Fracture',
    severity: 'severe',
    confidence: 0.94,
    boxX: 22,
    boxY: 52,
    boxW: 30,
    boxH: 27,
    partsCost: 18125,
    laborHours: 4.7,
    paintRequired: true,
    description: 'Crushed lower bumper cover.',
  },
  {
    partKey: 'front_windshield',
    partLabel: 'Front Windshield',
    damageType: 'Spiderweb Crack',
    severity: 'minor',
    confidence: 0.88,
    boxX: 30,
    boxY: 30,
    boxW: 20,
    boxH: 20,
    partsCost: 5880,
    laborHours: 1.3,
    paintRequired: false,
    description: 'Surface crack.',
  },
];

test('normalizePartKey maps natural language part labels accurately', () => {
  assert.equal(normalizePartKey('Driver-side Headlight Housing'), 'headlight_assembly');
  assert.equal(normalizePartKey('Rear liftgate hatch'), 'rear_liftgate');
  assert.equal(normalizePartKey('Cracked front windshield glass'), 'front_windshield');
  assert.equal(normalizePartKey('Rear Bumper Cover'), 'rear_bumper');
  assert.equal(normalizePartKey('Passenger rear quarter panel'), 'rear_quarter_panel');
});

test('calculateRepairEstimate scales INR totals by labor tier and applies deductible', () => {
  const standard = calculateRepairEstimate(sampleDetections, 'standard', 2000);
  const oem = calculateRepairEstimate(sampleDetections, 'oem', 2000);

  assert.equal(standard.overallSeverity, 'severe');
  assert.ok(standard.subtotal > standard.partsTotal);
  assert.equal(standard.netPayout, Math.max(0, standard.subtotal - 2000));
  assert.ok(oem.laborTotal > standard.laborTotal);
  assert.ok(oem.paintTotal > standard.paintTotal);
  assert.ok(oem.subtotal > standard.subtotal);
  assert.equal(standard.lines[1].paintCost, 0);
});

test('calculateRepairEstimate clamps net payout to zero when deductible exceeds subtotal', () => {
  const res = calculateRepairEstimate([sampleDetections[1]], 'standard', 90000);
  assert.equal(res.netPayout, 0);
});

test('evaluateFraudRisk yields exact SHAP additive log-odds and separates Genuine vs Likely Fraud', () => {
  const genuine = evaluateFraudRisk({
    estimatedTotal: 22000,
    vehicleValue: 1200000,
    incidentHour: 13,
    distanceFromHomeKm: 6,
    priorClaims12m: 0,
    policyAgeDays: 920,
    photoMetadataMismatch: false,
    overallSeverity: 'minor',
  });

  const fraud = evaluateFraudRisk({
    estimatedTotal: 520000,
    vehicleValue: 1100000,
    incidentHour: 2,
    distanceFromHomeKm: 210,
    priorClaims12m: 3,
    policyAgeDays: 18,
    photoMetadataMismatch: true,
    overallSeverity: 'severe',
  });

  assert.equal(genuine.tier, 'low');
  assert.equal(formatFraudTierLabel(genuine.tier), 'Genuine');
  assert.ok(genuine.probability < 0.2);

  assert.equal(fraud.tier, 'high');
  assert.equal(formatFraudTierLabel(fraud.tier), 'Likely Fraud');
  assert.ok(fraud.probability > 0.85);
  assert.ok(getFraudVerdictSummary(fraud.contributions, fraud.tier).includes('Prior Claims'));

  const sumShap = fraud.contributions.reduce((s, c) => s + c.contribution, 0);
  assert.ok(Math.abs(fraud.baseLogOdds + sumShap - fraud.finalLogOdds) < 0.05);
});

test('formatCurrency formats INR amounts with rupee symbol and Indian grouping', () => {
  const formatted = formatCurrency(1180000);
  assert.ok(formatted.includes('₹'));
  assert.ok(formatted.includes('11,80,000'));
});

test('formatStatusLabel maps reviewer outcomes cleanly', () => {
  assert.equal(formatStatusLabel('pending_review'), 'Awaiting Review');
  assert.equal(formatStatusLabel('approved'), 'Accepted');
  assert.equal(formatStatusLabel('rejected'), 'Rejected');
  assert.equal(formatStatusLabel('inspection_requested'), 'Inspection Requested');
});

test('buildClaimantStatusMessage formats INR outcomes clearly without pre-assuming acceptance', () => {
  const accepted = buildClaimantStatusMessage({
    policyHolder: 'Rohan Deshmukh',
    claimNumber: 'ICV-2026-8412',
    status: 'approved',
    payoutAmount: 108685,
    notes: 'Documents verified.',
  });
  assert.ok(accepted.includes('ICV-2026-8412'));
  assert.ok(accepted.includes('1,08,685'));
  assert.ok(accepted.includes('Documents verified.'));

  const inspect = buildClaimantStatusMessage({
    policyHolder: 'Meera Kulkarni',
    claimNumber: 'ICV-2026-8409',
    status: 'inspection_requested',
    payoutAmount: 55000,
  });
  assert.ok(inspect.toLowerCase().includes('physical vehicle inspection'));

  const rejected = buildClaimantStatusMessage({
    policyHolder: 'Vikram Nair',
    claimNumber: 'ICV-2026-8404',
    status: 'rejected',
    payoutAmount: 0,
  });
  assert.ok(rejected.includes('₹0'));
});

test('validateClaimantNotification checks email, phone, and message based on channel', () => {
  const emailErrors = validateClaimantNotification({
    channel: 'email',
    recipientEmail: 'invalid-email',
    recipientPhone: '',
    message: 'Your claim status has been updated.',
  });
  assert.equal(emailErrors.length, 1);

  const smsErrors = validateClaimantNotification({
    channel: 'sms',
    recipientEmail: '',
    recipientPhone: '1234',
    message: 'Your claim status has been updated.',
  });
  assert.equal(smsErrors.length, 1);

  const bothOk = validateClaimantNotification({
    channel: 'both',
    recipientEmail: 'rohan@example.in',
    recipientPhone: '+91 98201 44120',
    message: 'Your motor claim ICV-2026-8412 has been accepted.',
  });
  assert.equal(bothOk.length, 0);
});

test('getOverallSeverity returns worst severity present', () => {
  assert.equal(getOverallSeverity([]), 'minor');
  assert.equal(getOverallSeverity([{ severity: 'minor' }, { severity: 'moderate' }]), 'moderate');
  assert.equal(getOverallSeverity([{ severity: 'minor' }, { severity: 'severe' }]), 'severe');
});

test('validateClaimDraft enforces INR bounds and accepts valid Indian claim input', () => {
  const errors = validateClaimDraft({
    policyNumber: 'A',
    policyHolder: '',
    vehicleYear: 1800,
    vehicleValue: 1000,
    incidentHour: 25,
    incidentDate: 'not-a-date',
    detections: [],
  });
  assert.ok(errors.length >= 6);

  const valid = validateClaimDraft({
    policyNumber: 'POL-2026-4410',
    policyHolder: 'Asha Menon',
    vehicleMake: 'Honda',
    vehicleModel: 'Civic',
    vehicleYear: 2023,
    vehicleValue: 1250000,
    deductible: 2500,
    incidentDate: '2026-12-18',
    incidentHour: 15,
    locationCity: 'Pune, MH',
    distanceFromHomeKm: 11,
    priorClaims12m: 0,
    policyAgeDays: 380,
    photoMetadataMismatch: false,
    imageUrl: '/src/assets/images/test.jpg',
    summary: 'Front bumper collision',
    laborTier: 'standard',
    detections: sampleDetections,
  });
  assert.equal(valid.length, 0);
});

test('computeQueueMetrics excludes rejected claims from net exposure', () => {
  const mockClaims: ClaimRecord[] = [
    {
      id: 1,
      claimNumber: 'CLM-1',
      policyNumber: 'POL-1',
      policyHolder: 'Test One',
      claimantEmail: 'test1@example.in',
      claimantPhone: '+91 98200 11111',
      vehicleYear: 2022,
      vehicleMake: 'Honda',
      vehicleModel: 'Civic',
      vehicleValue: 1100000,
      deductible: 2000,
      incidentDate: '2026-12-01',
      incidentHour: 14,
      locationCity: 'Mumbai, MH',
      distanceFromHomeKm: 5,
      priorClaims12m: 0,
      policyAgeDays: 500,
      photoMetadataMismatch: false,
      imageUrl: '/src/assets/images/a.jpg',
      summary: 'Test',
      overallSeverity: 'severe',
      laborTier: 'standard',
      estimatedPartsCost: 30000,
      estimatedLaborCost: 12000,
      estimatedPaintCost: 6000,
      estimatedTotal: 48000,
      netPayout: 46000,
      fraudProbability: 0.1,
      fraudTier: 'low',
      shapContributions: [],
      status: 'pending_review',
      decisionAmount: null,
      decisionNotes: null,
      decidedBy: null,
      decidedAt: null,
      lastNotifiedAt: null,
      lastNotifiedChannel: null,
      lastNotifiedStatus: null,
      isSeed: true,
      createdAt: '2026-12-01T10:00:00Z',
      detections: [{ ...sampleDetections[0], confidence: 0.9 }],
    },
    {
      id: 2,
      claimNumber: 'CLM-2',
      policyNumber: 'POL-2',
      policyHolder: 'Test Two',
      claimantEmail: 'test2@example.in',
      claimantPhone: '+91 98200 22222',
      vehicleYear: 2023,
      vehicleMake: 'Toyota',
      vehicleModel: 'RAV4',
      vehicleValue: 1850000,
      deductible: 3000,
      incidentDate: '2026-12-02',
      incidentHour: 2,
      locationCity: 'Pune, MH',
      distanceFromHomeKm: 200,
      priorClaims12m: 3,
      policyAgeDays: 14,
      photoMetadataMismatch: true,
      imageUrl: '/src/assets/images/b.jpg',
      summary: 'Test 2',
      overallSeverity: 'moderate',
      laborTier: 'certified',
      estimatedPartsCost: 40000,
      estimatedLaborCost: 15000,
      estimatedPaintCost: 8000,
      estimatedTotal: 63000,
      netPayout: 60000,
      fraudProbability: 0.85,
      fraudTier: 'high',
      shapContributions: [],
      status: 'rejected',
      decisionAmount: 0,
      decisionNotes: 'Rejected due to fraud indicators',
      decidedBy: 'adjuster@insure.test',
      decidedAt: '2026-12-02T12:00:00Z',
      lastNotifiedAt: null,
      lastNotifiedChannel: null,
      lastNotifiedStatus: null,
      isSeed: true,
      createdAt: '2026-12-02T10:00:00Z',
      detections: [{ ...sampleDetections[1], confidence: 0.8 }],
    },
  ];

  const metrics = computeQueueMetrics(mockClaims);
  assert.equal(metrics.totalClaims, 2);
  assert.equal(metrics.pendingReview, 1);
  assert.equal(metrics.highFraudRisk, 1);
  assert.equal(metrics.approvedCount, 0);
  assert.equal(metrics.totalEstimatedExposure, 46000);
  assert.equal(metrics.avgRepairEstimate, 55500);
  assert.equal(metrics.avgConfidence, 85);
});

test('isSafeImageUrl allows safe assets and blocks javascript/svg data urls', () => {
  assert.equal(isSafeImageUrl('/src/assets/images/car.jpg'), true);
  assert.equal(isSafeImageUrl('data:image/jpeg;base64,/9j/4AAQ'), true);
  assert.equal(isSafeImageUrl('https://example.com/photo.jpg'), true);
  assert.equal(isSafeImageUrl('javascript:alert(1)'), false);
  assert.equal(isSafeImageUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
});

test('isAuthorizedAdminEmail grants admin strictly to company allowlisted or env emails', () => {
  const envList = parseEnvAdminEmails('OPS@Insure.in , reviewer@insure.in ');
  assert.equal(isAuthorizedAdminEmail('ADMIN@insure.in', ['admin@insure.in'], envList), true);
  assert.equal(isAuthorizedAdminEmail('ops@insure.in', [], envList), true);
  assert.equal(isAuthorizedAdminEmail('random.customer@gmail.com', ['admin@insure.in'], envList), false);
  assert.equal(isAuthorizedAdminEmail(undefined, ['admin@insure.in'], envList), false);
});

test('canCustomerAccessClaim restricts customers strictly to their own claims', () => {
  const claim = {
    createdByUid: 'uid-alice',
    claimantEmail: 'alice@example.in',
  };
  assert.equal(canCustomerAccessClaim(claim, { uid: 'uid-alice', email: 'other@example.in' }), true);
  assert.equal(canCustomerAccessClaim(claim, { uid: 'uid-other', email: 'ALICE@example.in' }), true);
  assert.equal(canCustomerAccessClaim(claim, { uid: 'uid-bob', email: 'bob@example.in' }), false);
});

test('validateAllowlistEntry checks company email syntax cleanly', () => {
  assert.equal(validateAllowlistEntry({ email: 'bad-email' }).length, 1);
  assert.equal(validateAllowlistEntry({ email: 'reviewer@company.in', fullName: 'Asha' }).length, 0);
});

test('validateAdminAccessRequest enforces name and field limits cleanly', () => {
  assert.ok(validateAdminAccessRequest({ fullName: 'A' }).length >= 1);
  assert.equal(
    validateAdminAccessRequest({
      fullName: 'Ramesh Iyer',
      employeeId: 'INS-4421',
      department: 'Motor Claims',
      requestNote: 'Senior surveyor reviewing Pune region claims.',
    }).length,
    0,
  );
  assert.ok(validateAdminAccessRequest({ fullName: 'Valid Name', requestNote: 'x'.repeat(501) }).length === 1);
  assert.equal(formatAdminRequestStatusLabel('pending'), 'Pending Approval');
  assert.equal(formatAdminRequestStatusLabel('approved'), 'Accepted by Company');
  assert.equal(formatAdminRequestStatusLabel('rejected'), 'Declined');
});
