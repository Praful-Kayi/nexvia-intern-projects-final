import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name').notNull().default('Claims Adjuster'),
  role: text('role').notNull().default('adjuster'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const claims = pgTable('claims', {
  id: serial('id').primaryKey(),
  claimNumber: text('claim_number').notNull().unique(),
  policyNumber: text('policy_number').notNull(),
  policyHolder: text('policy_holder').notNull(),
  claimantEmail: text('claimant_email').notNull().default(''),
  claimantPhone: text('claimant_phone').notNull().default(''),
  vehicleYear: integer('vehicle_year').notNull(),
  vehicleMake: text('vehicle_make').notNull(),
  vehicleModel: text('vehicle_model').notNull(),
  vehicleValue: integer('vehicle_value').notNull(),
  deductible: integer('deductible').notNull().default(500),
  incidentDate: text('incident_date').notNull(),
  incidentHour: integer('incident_hour').notNull().default(14),
  locationCity: text('location_city').notNull(),
  distanceFromHomeKm: doublePrecision('distance_from_home_km').notNull().default(12),
  priorClaims12m: integer('prior_claims_12m').notNull().default(0),
  policyAgeDays: integer('policy_age_days').notNull().default(400),
  photoMetadataMismatch: boolean('photo_metadata_mismatch').notNull().default(false),
  imageUrl: text('image_url').notNull(),
  summary: text('summary').notNull(),
  overallSeverity: text('overall_severity').notNull(), // minor | moderate | severe
  laborTier: text('labor_tier').notNull().default('standard'), // standard | certified | oem
  estimatedPartsCost: integer('estimated_parts_cost').notNull(),
  estimatedLaborCost: integer('estimated_labor_cost').notNull(),
  estimatedPaintCost: integer('estimated_paint_cost').notNull(),
  estimatedTotal: integer('estimated_total').notNull(),
  netPayout: integer('net_payout').notNull(),
  fraudProbability: doublePrecision('fraud_probability').notNull(), // 0..1
  fraudTier: text('fraud_tier').notNull(), // low | elevated | high
  shapContributions: jsonb('shap_contributions').$type<
    Array<{
      feature: string;
      label: string;
      value: string;
      contribution: number;
      direction: 'increases_risk' | 'decreases_risk';
    }>
  >().notNull(),
  status: text('status').notNull().default('pending_review'), // pending_review | approved | overridden | inspection_requested | siu_escalated | rejected
  decisionAmount: integer('decision_amount'),
  decisionNotes: text('decision_notes'),
  decidedBy: text('decided_by'),
  decidedAt: timestamp('decided_at'),
  lastNotifiedAt: timestamp('last_notified_at'),
  lastNotifiedChannel: text('last_notified_channel'),
  lastNotifiedStatus: text('last_notified_status'),
  isSeed: boolean('is_seed').notNull().default(false),
  createdByUid: text('created_by_uid'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const damageDetections = pgTable('damage_detections', {
  id: serial('id').primaryKey(),
  claimId: integer('claim_id')
    .references(() => claims.id, { onDelete: 'cascade' })
    .notNull(),
  partKey: text('part_key').notNull(),
  partLabel: text('part_label').notNull(),
  damageType: text('damage_type').notNull(),
  severity: text('severity').notNull(), // minor | moderate | severe
  confidence: doublePrecision('confidence').notNull(),
  boxX: doublePrecision('box_x').notNull(),
  boxY: doublePrecision('box_y').notNull(),
  boxW: doublePrecision('box_w').notNull(),
  boxH: doublePrecision('box_h').notNull(),
  partsCost: integer('parts_cost').notNull(),
  laborHours: doublePrecision('labor_hours').notNull(),
  paintRequired: boolean('paint_required').notNull().default(true),
  description: text('description').notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  claimId: integer('claim_id')
    .references(() => claims.id, { onDelete: 'cascade' })
    .notNull(),
  claimNumber: text('claim_number').notNull(),
  actorEmail: text('actor_email').notNull(),
  actorName: text('actor_name').notNull(),
  action: text('action').notNull(),
  previousStatus: text('previous_status'),
  nextStatus: text('next_status').notNull(),
  modelTotal: integer('model_total').notNull(),
  finalTotal: integer('final_total').notNull(),
  notes: text('notes').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const claimantNotifications = pgTable('claimant_notifications', {
  id: serial('id').primaryKey(),
  claimId: integer('claim_id')
    .references(() => claims.id, { onDelete: 'cascade' })
    .notNull(),
  claimNumber: text('claim_number').notNull(),
  recipientEmail: text('recipient_email').notNull().default(''),
  recipientPhone: text('recipient_phone').notNull().default(''),
  channel: text('channel').notNull().default('email'), // email | sms | both
  statusSent: text('status_sent').notNull(),
  payoutAmount: integer('payout_amount').notNull().default(0),
  message: text('message').notNull(),
  sentBy: text('sent_by').notNull(),
  deliveryMode: text('delivery_mode').notNull().default('recorded_dispatch'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const claimsRelations = relations(claims, ({ many }) => ({
  detections: many(damageDetections),
  auditEntries: many(auditLogs),
  notifications: many(claimantNotifications),
}));

export const damageDetectionsRelations = relations(damageDetections, ({ one }) => ({
  claim: one(claims, {
    fields: [damageDetections.claimId],
    references: [claims.id],
  }),
}));

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  claim: one(claims, {
    fields: [auditLogs.claimId],
    references: [claims.id],
  }),
}));

export const claimantNotificationsRelations = relations(claimantNotifications, ({ one }) => ({
  claim: one(claims, {
    fields: [claimantNotifications.claimId],
    references: [claims.id],
  }),
}));

export const adminAllowlist = pgTable('admin_allowlist', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  fullName: text('full_name').notNull().default('Insurance Reviewer'),
  department: text('department').notNull().default('Motor Claims'),
  grantedBy: text('granted_by').notNull().default('system_bootstrap'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const adminAccessRequests = pgTable('admin_access_requests', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull(),
  email: text('email').notNull().unique(),
  fullName: text('full_name').notNull(),
  employeeId: text('employee_id').notNull().default(''),
  department: text('department').notNull().default('Motor Claims'),
  requestNote: text('request_note').notNull().default(''),
  status: text('status').notNull().default('pending'), // pending | approved | rejected
  reviewedBy: text('reviewed_by'),
  reviewNote: text('review_note'),
  reviewedAt: timestamp('reviewed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
