export type UserRole = 'customer' | 'admin';
export type DamageSeverity = 'minor' | 'moderate' | 'severe';
export type LaborTier = 'standard' | 'certified' | 'oem';
export type FraudTier = 'low' | 'elevated' | 'high';
export type ClaimStatus =
  | 'pending_review'
  | 'approved'
  | 'overridden'
  | 'inspection_requested'
  | 'siu_escalated'
  | 'rejected';

export type AdminAccessRequestStatus = 'pending' | 'approved' | 'rejected';

export interface AdminAccessRequest {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  employeeId: string;
  department: string;
  requestNote: string;
  status: AdminAccessRequestStatus;
  reviewedBy: string | null;
  reviewNote: string | null;
  reviewedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuthSession {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  isAdmin: boolean;
  companyName: string;
  adminRequest?: AdminAccessRequest | null;
}

export interface AdminAllowlistEntry {
  id: number;
  email: string;
  fullName: string;
  department: string;
  grantedBy: string;
  isActive: boolean;
  createdAt: string;
}

export interface ShapContribution {
  feature: string;
  label: string;
  value: string;
  contribution: number; // log-odds contribution (+/-)
  direction: 'increases_risk' | 'decreases_risk';
}

export interface DamageDetection {
  id?: number;
  claimId?: number;
  partKey: string;
  partLabel: string;
  damageType: string;
  severity: DamageSeverity;
  confidence: number; // 0..1
  boxX: number; // 0..100 percent
  boxY: number; // 0..100 percent
  boxW: number; // 0..100 percent
  boxH: number; // 0..100 percent
  partsCost: number;
  laborHours: number;
  paintRequired: boolean;
  description: string;
}

export interface AuditLogEntry {
  id: number;
  claimId: number;
  claimNumber: string;
  actorEmail: string;
  actorName: string;
  action: string;
  previousStatus: string | null;
  nextStatus: string;
  modelTotal: number;
  finalTotal: number;
  notes: string;
  createdAt: string;
}

export type NotificationChannel = 'email' | 'sms' | 'both';

export interface ClaimantNotification {
  id: number;
  claimId: number;
  claimNumber: string;
  recipientEmail: string;
  recipientPhone: string;
  channel: NotificationChannel;
  statusSent: ClaimStatus;
  payoutAmount: number;
  message: string;
  sentBy: string;
  deliveryMode: string;
  createdAt: string;
}

export interface ClaimRecord {
  id: number;
  claimNumber: string;
  policyNumber: string;
  policyHolder: string;
  claimantEmail: string;
  claimantPhone: string;
  vehicleYear: number;
  vehicleMake: string;
  vehicleModel: string;
  vehicleValue: number;
  deductible: number;
  incidentDate: string;
  incidentHour: number;
  locationCity: string;
  distanceFromHomeKm: number;
  priorClaims12m: number;
  policyAgeDays: number;
  photoMetadataMismatch: boolean;
  imageUrl: string;
  summary: string;
  overallSeverity: DamageSeverity;
  laborTier: LaborTier;
  estimatedPartsCost: number;
  estimatedLaborCost: number;
  estimatedPaintCost: number;
  estimatedTotal: number;
  netPayout: number;
  fraudProbability: number; // 0..1
  fraudTier: FraudTier;
  shapContributions: ShapContribution[];
  status: ClaimStatus;
  decisionAmount: number | null;
  decisionNotes: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  lastNotifiedAt: string | null;
  lastNotifiedChannel: NotificationChannel | null;
  lastNotifiedStatus: ClaimStatus | null;
  isSeed: boolean;
  createdByUid?: string | null;
  createdAt: string;
  detections: DamageDetection[];
  auditEntries?: AuditLogEntry[];
  notifications?: ClaimantNotification[];
}

export interface FraudInput {
  estimatedTotal: number;
  vehicleValue: number;
  incidentHour: number;
  distanceFromHomeKm: number;
  priorClaims12m: number;
  policyAgeDays: number;
  photoMetadataMismatch: boolean;
  overallSeverity: DamageSeverity;
}

export interface FraudEvaluation {
  baseLogOdds: number;
  finalLogOdds: number;
  probability: number; // 0..1
  tier: FraudTier;
  contributions: ShapContribution[];
}

export interface RepairEstimateLine {
  partKey: string;
  partLabel: string;
  severity: DamageSeverity;
  partsCost: number;
  laborHours: number;
  laborCost: number;
  paintCost: number;
  lineTotal: number;
}

export interface RepairEstimateSummary {
  laborRatePerHour: number;
  laborTier: LaborTier;
  partsTotal: number;
  laborTotal: number;
  paintTotal: number;
  subtotal: number;
  deductible: number;
  netPayout: number;
  overallSeverity: DamageSeverity;
  lines: RepairEstimateLine[];
}

export interface QueueMetrics {
  totalClaims: number;
  pendingReview: number;
  highFraudRisk: number;
  approvedCount: number;
  totalEstimatedExposure: number;
  avgRepairEstimate: number;
  avgConfidence: number;
}

export interface ClaimDraftInput {
  policyNumber: string;
  policyHolder: string;
  claimantEmail?: string;
  claimantPhone?: string;
  vehicleYear: number;
  vehicleMake: string;
  vehicleModel: string;
  vehicleValue: number;
  deductible: number;
  incidentDate: string;
  incidentHour: number;
  locationCity: string;
  distanceFromHomeKm: number;
  priorClaims12m: number;
  policyAgeDays: number;
  photoMetadataMismatch: boolean;
  imageUrl: string;
  summary: string;
  laborTier: LaborTier;
  detections: DamageDetection[];
}
