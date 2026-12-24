import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from './index.ts';
import { adminAccessRequests, adminAllowlist, auditLogs, claimantNotifications, claims, damageDetections, users } from './schema.ts';
import { buildSeedClaims } from './seedData.ts';
import {
  calculateRepairEstimate,
  canCustomerAccessClaim,
  evaluateFraudRisk,
  formatStatusLabel,
  isAuthorizedAdminEmail,
  normalizeEmail,
  parseEnvAdminEmails,
} from '../utils/domainLogic.ts';
import type {
  AdminAccessRequest,
  AdminAccessRequestStatus,
  AdminAllowlistEntry,
  AuditLogEntry,
  ClaimantNotification,
  ClaimDraftInput,
  ClaimRecord,
  ClaimStatus,
  DamageDetection,
  DamageSeverity,
  FraudTier,
  LaborTier,
  NotificationChannel,
  UserRole,
} from '../utils/types.ts';

const INITIAL_COMPANY_ADMIN_EMAIL = 'prafulmkayi@gmail.com';
let adminSeedPromise: Promise<void> | null = null;

let seedPromise: Promise<void> | null = null;

function mapAuditRow(row: typeof auditLogs.$inferSelect): AuditLogEntry {
  return {
    id: row.id,
    claimId: row.claimId,
    claimNumber: row.claimNumber,
    actorEmail: row.actorEmail,
    actorName: row.actorName,
    action: row.action,
    previousStatus: row.previousStatus,
    nextStatus: row.nextStatus,
    modelTotal: row.modelTotal,
    finalTotal: row.finalTotal,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapDetectionRow(row: typeof damageDetections.$inferSelect): DamageDetection {
  return {
    id: row.id,
    claimId: row.claimId,
    partKey: row.partKey,
    partLabel: row.partLabel,
    damageType: row.damageType,
    severity: row.severity as DamageSeverity,
    confidence: row.confidence,
    boxX: row.boxX,
    boxY: row.boxY,
    boxW: row.boxW,
    boxH: row.boxH,
    partsCost: row.partsCost,
    laborHours: row.laborHours,
    paintRequired: row.paintRequired,
    description: row.description,
  };
}

function mapNotificationRow(row: typeof claimantNotifications.$inferSelect): ClaimantNotification {
  return {
    id: row.id,
    claimId: row.claimId,
    claimNumber: row.claimNumber,
    recipientEmail: row.recipientEmail,
    recipientPhone: row.recipientPhone,
    channel: row.channel as NotificationChannel,
    statusSent: row.statusSent as ClaimStatus,
    payoutAmount: row.payoutAmount,
    message: row.message,
    sentBy: row.sentBy,
    deliveryMode: row.deliveryMode,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapClaimRow(
  row: typeof claims.$inferSelect,
  detections: DamageDetection[],
  auditEntries: AuditLogEntry[],
  notifications: ClaimantNotification[],
): ClaimRecord {
  return {
    id: row.id,
    claimNumber: row.claimNumber,
    policyNumber: row.policyNumber,
    policyHolder: row.policyHolder,
    claimantEmail: row.claimantEmail,
    claimantPhone: row.claimantPhone,
    vehicleYear: row.vehicleYear,
    vehicleMake: row.vehicleMake,
    vehicleModel: row.vehicleModel,
    vehicleValue: row.vehicleValue,
    deductible: row.deductible,
    incidentDate: row.incidentDate,
    incidentHour: row.incidentHour,
    locationCity: row.locationCity,
    distanceFromHomeKm: row.distanceFromHomeKm,
    priorClaims12m: row.priorClaims12m,
    policyAgeDays: row.policyAgeDays,
    photoMetadataMismatch: row.photoMetadataMismatch,
    imageUrl: row.imageUrl,
    summary: row.summary,
    overallSeverity: row.overallSeverity as DamageSeverity,
    laborTier: row.laborTier as LaborTier,
    estimatedPartsCost: row.estimatedPartsCost,
    estimatedLaborCost: row.estimatedLaborCost,
    estimatedPaintCost: row.estimatedPaintCost,
    estimatedTotal: row.estimatedTotal,
    netPayout: row.netPayout,
    fraudProbability: row.fraudProbability,
    fraudTier: row.fraudTier as FraudTier,
    shapContributions: row.shapContributions,
    status: row.status as ClaimStatus,
    decisionAmount: row.decisionAmount,
    decisionNotes: row.decisionNotes,
    decidedBy: row.decidedBy,
    decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
    lastNotifiedAt: row.lastNotifiedAt ? row.lastNotifiedAt.toISOString() : null,
    lastNotifiedChannel: row.lastNotifiedChannel
      ? (row.lastNotifiedChannel as NotificationChannel)
      : null,
    lastNotifiedStatus: row.lastNotifiedStatus
      ? (row.lastNotifiedStatus as ClaimStatus)
      : null,
    isSeed: row.isSeed,
    createdByUid: row.createdByUid,
    createdAt: row.createdAt.toISOString(),
    detections,
    auditEntries,
    notifications,
  };
}

function mapAllowlistRow(row: typeof adminAllowlist.$inferSelect): AdminAllowlistEntry {
  return {
    id: row.id,
    email: row.email,
    fullName: row.fullName,
    department: row.department,
    grantedBy: row.grantedBy,
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
  };
}

function mapAccessRequestRow(row: typeof adminAccessRequests.$inferSelect): AdminAccessRequest {
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    fullName: row.fullName,
    employeeId: row.employeeId,
    department: row.department,
    requestNote: row.requestNote,
    status: row.status as AdminAccessRequestStatus,
    reviewedBy: row.reviewedBy,
    reviewNote: row.reviewNote,
    reviewedAt: row.reviewedAt ? row.reviewedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function ensureInitialAdminAllowlist(): Promise<void> {
  if (adminSeedPromise) return adminSeedPromise;
  adminSeedPromise = (async () => {
    try {
      const existing = await db.select({ id: adminAllowlist.id }).from(adminAllowlist).limit(1);
      if (existing.length > 0) return;

      const envEmails = parseEnvAdminEmails(process.env.ADMIN_ALLOWED_EMAILS);
      const bootstrapEmails = Array.from(new Set([INITIAL_COMPANY_ADMIN_EMAIL, ...envEmails]));

      for (const email of bootstrapEmails) {
        await db
          .insert(adminAllowlist)
          .values({
            email: normalizeEmail(email),
            fullName: email === INITIAL_COMPANY_ADMIN_EMAIL ? 'Company Claims Admin' : 'Authorized Reviewer',
            department: 'Motor Claims',
            grantedBy: 'insurance_company_bootstrap',
            isActive: true,
          })
          .onConflictDoNothing();
      }
    } catch (error) {
      adminSeedPromise = null;
      console.error('Admin allowlist bootstrap failed:', error);
    }
  })();
  return adminSeedPromise;
}

export async function resolveUserRole(email: string | undefined): Promise<UserRole> {
  if (!email) return 'customer';
  await ensureInitialAdminAllowlist();
  const activeRows = await db
    .select({ email: adminAllowlist.email })
    .from(adminAllowlist)
    .where(eq(adminAllowlist.isActive, true));
  const dbEmails = activeRows.map((r) => r.email);
  const envEmails = parseEnvAdminEmails(process.env.ADMIN_ALLOWED_EMAILS);
  return isAuthorizedAdminEmail(email, dbEmails, envEmails) ? 'admin' : 'customer';
}

export async function listAdminAllowlist(): Promise<AdminAllowlistEntry[]> {
  try {
    await ensureInitialAdminAllowlist();
    const rows = await db
      .select()
      .from(adminAllowlist)
      .orderBy(desc(adminAllowlist.isActive), desc(adminAllowlist.createdAt));
    return rows.map(mapAllowlistRow);
  } catch (error) {
    console.error('Database listAdminAllowlist failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function addAdminAllowlistEntry(params: {
  email: string;
  fullName: string;
  department: string;
  grantedBy: string;
}): Promise<AdminAllowlistEntry> {
  try {
    const email = normalizeEmail(params.email);
    const fullName = params.fullName.trim() || 'Authorized Reviewer';
    const department = params.department.trim() || 'Motor Claims';
    const [row] = await db
      .insert(adminAllowlist)
      .values({
        email,
        fullName,
        department,
        grantedBy: normalizeEmail(params.grantedBy),
        isActive: true,
      })
      .onConflictDoUpdate({
        target: adminAllowlist.email,
        set: {
          fullName,
          department,
          grantedBy: normalizeEmail(params.grantedBy),
          isActive: true,
        },
      })
      .returning();

    await db.update(users).set({ role: 'admin' }).where(eq(users.email, email));
    await db
      .update(adminAccessRequests)
      .set({
        status: 'approved',
        reviewedBy: normalizeEmail(params.grantedBy),
        reviewNote: 'Directly authorized by insurance company admin.',
        reviewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(and(eq(adminAccessRequests.email, email), eq(adminAccessRequests.status, 'pending')));

    return mapAllowlistRow(row);
  } catch (error) {
    console.error('Database addAdminAllowlistEntry failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getAdminAccessRequestByEmail(
  email: string | undefined,
): Promise<AdminAccessRequest | null> {
  if (!email) return null;
  try {
    const safeEmail = normalizeEmail(email);
    const [row] = await db
      .select()
      .from(adminAccessRequests)
      .where(eq(adminAccessRequests.email, safeEmail))
      .limit(1);
    return row ? mapAccessRequestRow(row) : null;
  } catch (error) {
    console.error('Database getAdminAccessRequestByEmail failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function listAdminAccessRequests(): Promise<AdminAccessRequest[]> {
  try {
    const rows = await db
      .select()
      .from(adminAccessRequests)
      .orderBy(desc(adminAccessRequests.updatedAt), desc(adminAccessRequests.id));
    const statusOrder: Record<string, number> = { pending: 0, approved: 1, rejected: 2 };
    rows.sort((a, b) => (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9));
    return rows.map(mapAccessRequestRow);
  } catch (error) {
    console.error('Database listAdminAccessRequests failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function submitAdminAccessRequest(params: {
  uid: string;
  email: string;
  fullName: string;
  employeeId: string;
  department: string;
  requestNote: string;
}): Promise<AdminAccessRequest> {
  try {
    const email = normalizeEmail(params.email);
    const now = new Date();
    const [row] = await db
      .insert(adminAccessRequests)
      .values({
        uid: params.uid,
        email,
        fullName: params.fullName.trim(),
        employeeId: params.employeeId.trim(),
        department: params.department.trim() || 'Motor Claims',
        requestNote: params.requestNote.trim(),
        status: 'pending',
        reviewedBy: null,
        reviewNote: null,
        reviewedAt: null,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: adminAccessRequests.email,
        set: {
          uid: params.uid,
          fullName: params.fullName.trim(),
          employeeId: params.employeeId.trim(),
          department: params.department.trim() || 'Motor Claims',
          requestNote: params.requestNote.trim(),
          status: 'pending',
          reviewedBy: null,
          reviewNote: null,
          reviewedAt: null,
          updatedAt: now,
        },
      })
      .returning();
    return mapAccessRequestRow(row);
  } catch (error) {
    console.error('Database submitAdminAccessRequest failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function reviewAdminAccessRequest(params: {
  id: number;
  decision: 'approved' | 'rejected';
  reviewNote: string;
  actorEmail: string;
}): Promise<
  | { ok: true; request: AdminAccessRequest; allowlistEntry?: AdminAllowlistEntry }
  | { ok: false; status: number; error: string }
> {
  try {
    const [existing] = await db
      .select()
      .from(adminAccessRequests)
      .where(eq(adminAccessRequests.id, params.id))
      .limit(1);

    if (!existing) {
      return { ok: false, status: 404, error: 'Admin access request not found.' };
    }

    const now = new Date();
    const safeActor = normalizeEmail(params.actorEmail);
    const safeNote = params.reviewNote.trim();

    const [updated] = await db
      .update(adminAccessRequests)
      .set({
        status: params.decision,
        reviewedBy: safeActor,
        reviewNote: safeNote || (params.decision === 'approved' ? 'Accepted by insurance company.' : 'Declined by insurance company.'),
        reviewedAt: now,
        updatedAt: now,
      })
      .where(eq(adminAccessRequests.id, params.id))
      .returning();

    if (params.decision === 'approved') {
      const entry = await addAdminAllowlistEntry({
        email: existing.email,
        fullName: existing.fullName,
        department: existing.department,
        grantedBy: safeActor,
      });
      return { ok: true, request: mapAccessRequestRow(updated), allowlistEntry: entry };
    }

    return { ok: true, request: mapAccessRequestRow(updated) };
  } catch (error) {
    console.error('Database reviewAdminAccessRequest failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function revokeAdminAllowlistEntry(params: {
  id: number;
  actorEmail: string;
}): Promise<{ ok: true; entry: AdminAllowlistEntry } | { ok: false; status: number; error: string }> {
  try {
    const [target] = await db
      .select()
      .from(adminAllowlist)
      .where(eq(adminAllowlist.id, params.id))
      .limit(1);

    if (!target) {
      return { ok: false, status: 404, error: 'Admin entry not found.' };
    }

    if (normalizeEmail(target.email) === normalizeEmail(params.actorEmail)) {
      return { ok: false, status: 400, error: 'You cannot revoke your own admin access.' };
    }

    const activeRows = await db
      .select({ id: adminAllowlist.id })
      .from(adminAllowlist)
      .where(eq(adminAllowlist.isActive, true));

    if (target.isActive && activeRows.length <= 1) {
      return { ok: false, status: 400, error: 'At least one active insurance company admin must remain.' };
    }

    const [updated] = await db
      .update(adminAllowlist)
      .set({ isActive: false })
      .where(and(eq(adminAllowlist.id, params.id)))
      .returning();

    await db.update(users).set({ role: 'customer' }).where(eq(users.email, target.email));
    return { ok: true, entry: mapAllowlistRow(updated) };
  } catch (error) {
    console.error('Database revokeAdminAllowlistEntry failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export function sanitizeClaimForCustomer(claim: ClaimRecord): ClaimRecord {
  return {
    ...claim,
    fraudProbability: 0,
    fraudTier: 'low',
    shapContributions: [],
    auditEntries: [],
  };
}

export async function listClaimsForCustomer(user: { uid: string; email: string }): Promise<ClaimRecord[]> {
  const all = await listClaims();
  return all
    .filter((claim) => canCustomerAccessClaim(claim, user))
    .map(sanitizeClaimForCustomer);
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string,
  role: UserRole = 'customer',
) {
  try {
    const safeName = displayName?.trim() || email.split('@')[0] || (role === 'admin' ? 'Company Admin' : 'Customer');
    const safeEmail = normalizeEmail(email);
    const result = await db
      .insert(users)
      .values({ uid, email: safeEmail, displayName: safeName, role })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email: safeEmail, displayName: safeName, role },
      })
      .returning();
    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function ensureSeedClaims(): Promise<void> {
  if (seedPromise) return seedPromise;
  seedPromise = (async () => {
    try {
      const seeds = buildSeedClaims();
      const LEGACY_PRESCRIBED_NOTES = new Set([
        'Photos align with parking lot incident report. Standard garage repair accepted.',
        'Physical spot inspection requested due to late-night loss, recent inception, and EXIF timestamp discrepancy.',
        'Physical spot inspection requested due to late-night loss, recent inception, and EXIF mismatch.',
        'Standard repair approved after automated photo verification.',
      ]);

      const existing = await db
        .select({
          id: claims.id,
          claimNumber: claims.claimNumber,
          vehicleValue: claims.vehicleValue,
          claimantEmail: claims.claimantEmail,
          decisionNotes: claims.decisionNotes,
          isSeed: claims.isSeed,
        })
        .from(claims);

      // Upgrade any legacy seed rows cleanly in place without deleting real user decisions
      if (existing.length > 0) {
        const seedByNum = new Map(seeds.map((s) => [s.claimNumber, s]));
        for (const row of existing) {
          const seed = seedByNum.get(row.claimNumber);
          if (!row.isSeed || !seed) continue;

          if (!row.claimantEmail || row.claimantEmail.trim().length === 0) {
            await db
              .update(claims)
              .set({
                claimantEmail: seed.claimantEmail,
                claimantPhone: seed.claimantPhone,
              })
              .where(eq(claims.id, row.id));
          }

          if (row.decisionNotes && LEGACY_PRESCRIBED_NOTES.has(row.decisionNotes.trim())) {
            await db
              .update(claims)
              .set({
                status: 'pending_review',
                decisionAmount: null,
                decisionNotes: null,
                decidedBy: null,
                decidedAt: null,
              })
              .where(eq(claims.id, row.id));

            const logs = await db.select().from(auditLogs).where(eq(auditLogs.claimId, row.id));
            for (const log of logs) {
              if (
                log.action !== 'model_assessment_created' &&
                LEGACY_PRESCRIBED_NOTES.has((log.notes ?? '').trim())
              ) {
                await db.delete(auditLogs).where(eq(auditLogs.id, log.id));
              }
            }
          }

          if (row.vehicleValue < 100000) {
            await db
              .update(claims)
              .set({
                vehicleValue: seed.vehicleValue,
                deductible: seed.deductible,
                estimatedPartsCost: seed.estimatedPartsCost,
                estimatedLaborCost: seed.estimatedLaborCost,
                estimatedPaintCost: seed.estimatedPaintCost,
                estimatedTotal: seed.estimatedTotal,
                netPayout: seed.netPayout,
                fraudProbability: seed.fraudProbability,
                fraudTier: seed.fraudTier,
                shapContributions: seed.shapContributions,
                status: 'pending_review',
                decisionAmount: null,
                decisionNotes: null,
                decidedBy: null,
                decidedAt: null,
              })
              .where(eq(claims.id, row.id));

            const existingDets = await db
              .select()
              .from(damageDetections)
              .where(eq(damageDetections.claimId, row.id));
            for (const detRow of existingDets) {
              const match = seed.detections.find((d) => d.partKey === detRow.partKey);
              if (!match) continue;
              await db
                .update(damageDetections)
                .set({
                  partsCost: match.partsCost,
                  laborHours: match.laborHours,
                  paintRequired: match.paintRequired,
                })
                .where(eq(damageDetections.id, detRow.id));
            }
          }

          // Update old descriptive text that sounded prescriptive on seed fender detection
          if (row.claimNumber === 'ICV-2026-8412') {
            const fenderMatch = seed.detections.find((d) => d.partKey === 'front_left_fender');
            if (fenderMatch) {
              const detRows = await db
                .select()
                .from(damageDetections)
                .where(eq(damageDetections.claimId, row.id));
              for (const dr of detRows) {
                if (
                  dr.partKey === 'front_left_fender' &&
                  dr.description.toLowerCase().includes('recommended')
                ) {
                  await db
                    .update(damageDetections)
                    .set({ description: fenderMatch.description })
                    .where(eq(damageDetections.id, dr.id));
                }
              }
            }
          }

          // Ensure legacy seed audit_logs match INR amounts too
          const logs = await db.select().from(auditLogs).where(eq(auditLogs.claimId, row.id));
          for (const log of logs) {
            if (log.finalTotal > 0 && log.finalTotal < 15000) {
              const isInitial = log.action === 'model_assessment_created';
              await db
                .update(auditLogs)
                .set({
                  modelTotal: seed.netPayout,
                  finalTotal: seed.netPayout,
                  nextStatus: isInitial ? 'pending_review' : log.nextStatus,
                  notes: isInitial
                    ? `Detected ${seed.detections.length} damaged component(s); fraud risk scored ${(seed.fraudProbability * 100).toFixed(1)}%.`
                    : log.notes,
                })
                .where(eq(auditLogs.id, log.id));
            }
          }
        }
        return;
      }
      for (const seed of seeds) {
        const [inserted] = await db
          .insert(claims)
          .values({
            claimNumber: seed.claimNumber,
            policyNumber: seed.policyNumber,
            policyHolder: seed.policyHolder,
            claimantEmail: seed.claimantEmail,
            claimantPhone: seed.claimantPhone,
            vehicleYear: seed.vehicleYear,
            vehicleMake: seed.vehicleMake,
            vehicleModel: seed.vehicleModel,
            vehicleValue: seed.vehicleValue,
            deductible: seed.deductible,
            incidentDate: seed.incidentDate,
            incidentHour: seed.incidentHour,
            locationCity: seed.locationCity,
            distanceFromHomeKm: seed.distanceFromHomeKm,
            priorClaims12m: seed.priorClaims12m,
            policyAgeDays: seed.policyAgeDays,
            photoMetadataMismatch: seed.photoMetadataMismatch,
            imageUrl: seed.imageUrl,
            summary: seed.summary,
            overallSeverity: seed.overallSeverity,
            laborTier: seed.laborTier,
            estimatedPartsCost: seed.estimatedPartsCost,
            estimatedLaborCost: seed.estimatedLaborCost,
            estimatedPaintCost: seed.estimatedPaintCost,
            estimatedTotal: seed.estimatedTotal,
            netPayout: seed.netPayout,
            fraudProbability: seed.fraudProbability,
            fraudTier: seed.fraudTier,
            shapContributions: seed.shapContributions,
            status: 'pending_review',
            decisionAmount: null,
            decisionNotes: null,
            decidedBy: null,
            decidedAt: null,
            isSeed: true,
          })
          .onConflictDoNothing()
          .returning();

        if (!inserted) continue;

        if (seed.detections.length > 0) {
          await db.insert(damageDetections).values(
            seed.detections.map((d) => ({
              claimId: inserted.id,
              partKey: d.partKey,
              partLabel: d.partLabel,
              damageType: d.damageType,
              severity: d.severity,
              confidence: d.confidence,
              boxX: d.boxX,
              boxY: d.boxY,
              boxW: d.boxW,
              boxH: d.boxH,
              partsCost: d.partsCost,
              laborHours: d.laborHours,
              paintRequired: d.paintRequired,
              description: d.description,
            })),
          );
        }

        await db.insert(auditLogs).values({
          claimId: inserted.id,
          claimNumber: inserted.claimNumber,
          actorEmail: 'vision-pipeline@insureclaim.ai',
          actorName: 'Automated Vision Pipeline',
          action: 'model_assessment_created',
          previousStatus: null,
          nextStatus: 'pending_review',
          modelTotal: inserted.netPayout,
          finalTotal: inserted.netPayout,
          notes: `Detected ${seed.detections.length} damaged component(s); fraud risk scored ${(inserted.fraudProbability * 100).toFixed(1)}%.`,
        });

        if (seed.status !== 'pending_review' && seed.decidedBy) {
          await db.insert(auditLogs).values({
            claimId: inserted.id,
            claimNumber: inserted.claimNumber,
            actorEmail: seed.decidedBy,
            actorName: 'Senior Claims Adjuster',
            action:
              seed.status === 'siu_escalated' ? 'escalated_to_siu' : 'estimate_approved',
            previousStatus: 'pending_review',
            nextStatus: seed.status,
            modelTotal: inserted.netPayout,
            finalTotal: inserted.decisionAmount ?? inserted.netPayout,
            notes: seed.decisionNotes ?? 'Decision recorded.',
          });
        }
      }
    } catch (error) {
      seedPromise = null;
      console.error('Database seeding failed:', error);
      throw new Error('Failed to initialize claims workspace.', { cause: error });
    }
  })();

  return seedPromise;
}

export async function listClaims(): Promise<ClaimRecord[]> {
  try {
    await ensureSeedClaims();
    const claimRows = await db.select().from(claims).orderBy(desc(claims.createdAt), desc(claims.id));
    if (claimRows.length === 0) return [];

    const ids = claimRows.map((c) => c.id);
    const [detRows, logRows, notifRows] = await Promise.all([
      db.select().from(damageDetections).where(inArray(damageDetections.claimId, ids)),
      db
        .select()
        .from(auditLogs)
        .where(inArray(auditLogs.claimId, ids))
        .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id)),
      db
        .select()
        .from(claimantNotifications)
        .where(inArray(claimantNotifications.claimId, ids))
        .orderBy(desc(claimantNotifications.createdAt), desc(claimantNotifications.id)),
    ]);

    const detMap = new Map<number, DamageDetection[]>();
    for (const d of detRows) {
      const list = detMap.get(d.claimId) ?? [];
      list.push(mapDetectionRow(d));
      detMap.set(d.claimId, list);
    }

    const logMap = new Map<number, AuditLogEntry[]>();
    for (const l of logRows) {
      const list = logMap.get(l.claimId) ?? [];
      list.push(mapAuditRow(l));
      logMap.set(l.claimId, list);
    }

    const notifMap = new Map<number, ClaimantNotification[]>();
    for (const n of notifRows) {
      const list = notifMap.get(n.claimId) ?? [];
      list.push(mapNotificationRow(n));
      notifMap.set(n.claimId, list);
    }

    return claimRows.map((row) =>
      mapClaimRow(
        row,
        detMap.get(row.id) ?? [],
        logMap.get(row.id) ?? [],
        notifMap.get(row.id) ?? [],
      ),
    );
  } catch (error) {
    console.error('Database listClaims failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function getClaimById(id: number): Promise<ClaimRecord | null> {
  try {
    const [row] = await db.select().from(claims).where(eq(claims.id, id)).limit(1);
    if (!row) return null;

    const [detRows, logRows, notifRows] = await Promise.all([
      db.select().from(damageDetections).where(eq(damageDetections.claimId, id)),
      db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.claimId, id))
        .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id)),
      db
        .select()
        .from(claimantNotifications)
        .where(eq(claimantNotifications.claimId, id))
        .orderBy(desc(claimantNotifications.createdAt), desc(claimantNotifications.id)),
    ]);

    return mapClaimRow(
      row,
      detRows.map(mapDetectionRow),
      logRows.map(mapAuditRow),
      notifRows.map(mapNotificationRow),
    );
  } catch (error) {
    console.error('Database getClaimById failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function createClaimWithDetections(
  draft: ClaimDraftInput,
  actor: { uid: string; email: string; name: string },
): Promise<ClaimRecord> {
  try {
    const estimate = calculateRepairEstimate(
      draft.detections,
      draft.laborTier,
      draft.deductible,
    );
    const fraud = evaluateFraudRisk({
      estimatedTotal: estimate.subtotal,
      vehicleValue: draft.vehicleValue,
      incidentHour: draft.incidentHour,
      distanceFromHomeKm: draft.distanceFromHomeKm,
      priorClaims12m: draft.priorClaims12m,
      policyAgeDays: draft.policyAgeDays,
      photoMetadataMismatch: draft.photoMetadataMismatch,
      overallSeverity: estimate.overallSeverity,
    });

    const randomSuffix = Math.floor(1000 + Math.random() * 8999);
    const claimNumber = `ICV-2026-${randomSuffix}`;

    const [inserted] = await db
      .insert(claims)
      .values({
        claimNumber,
        policyNumber: draft.policyNumber.trim(),
        policyHolder: draft.policyHolder.trim(),
        claimantEmail: (draft.claimantEmail ?? '').trim() || normalizeEmail(actor.email),
        claimantPhone: (draft.claimantPhone ?? '').trim(),
        vehicleYear: Math.round(draft.vehicleYear),
        vehicleMake: draft.vehicleMake.trim(),
        vehicleModel: draft.vehicleModel.trim(),
        vehicleValue: Math.round(draft.vehicleValue),
        deductible: Math.round(draft.deductible),
        incidentDate: draft.incidentDate,
        incidentHour: Math.round(draft.incidentHour),
        locationCity: draft.locationCity.trim(),
        distanceFromHomeKm: draft.distanceFromHomeKm,
        priorClaims12m: Math.round(draft.priorClaims12m),
        policyAgeDays: Math.round(draft.policyAgeDays),
        photoMetadataMismatch: draft.photoMetadataMismatch,
        imageUrl: draft.imageUrl,
        summary: draft.summary.trim() || 'Automated vehicle damage inspection completed.',
        overallSeverity: estimate.overallSeverity,
        laborTier: draft.laborTier,
        estimatedPartsCost: estimate.partsTotal,
        estimatedLaborCost: estimate.laborTotal,
        estimatedPaintCost: estimate.paintTotal,
        estimatedTotal: estimate.subtotal,
        netPayout: estimate.netPayout,
        fraudProbability: fraud.probability,
        fraudTier: fraud.tier,
        shapContributions: fraud.contributions,
        status: 'pending_review',
        isSeed: false,
        createdByUid: actor.uid,
      })
      .returning();

    const detValues = draft.detections.map((d, idx) => {
      const line = estimate.lines[idx];
      return {
        claimId: inserted.id,
        partKey: d.partKey,
        partLabel: d.partLabel,
        damageType: d.damageType,
        severity: d.severity,
        confidence: d.confidence,
        boxX: d.boxX,
        boxY: d.boxY,
        boxW: d.boxW,
        boxH: d.boxH,
        partsCost: line?.partsCost ?? d.partsCost,
        laborHours: line?.laborHours ?? d.laborHours,
        paintRequired: (line?.paintCost ?? 0) > 0,
        description: d.description,
      };
    });

    await db.insert(damageDetections).values(detValues);

    await db.insert(auditLogs).values({
      claimId: inserted.id,
      claimNumber: inserted.claimNumber,
      actorEmail: actor.email,
      actorName: actor.name,
      action: 'claim_ingested_and_scored',
      previousStatus: null,
      nextStatus: 'pending_review',
      modelTotal: inserted.netPayout,
      finalTotal: inserted.netPayout,
      notes: `Analyzed ${detValues.length} detected zone(s). Fraud score: ${(fraud.probability * 100).toFixed(1)}% (${fraud.tier}).`,
    });

    const full = await getClaimById(inserted.id);
    if (!full) throw new Error('Claim could not be retrieved after creation.');
    return full;
  } catch (error) {
    console.error('Database createClaimWithDetections failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function recordAdjusterDecision(params: {
  claimId: number;
  status: ClaimStatus;
  laborTier?: LaborTier;
  decisionAmount?: number | null;
  notes: string;
  actorEmail: string;
  actorName: string;
  detectionSeverityOverrides?: Array<{ id: number; severity: DamageSeverity }>;
}): Promise<ClaimRecord | null> {
  try {
    const existing = await getClaimById(params.claimId);
    if (!existing) return null;

    let updatedDetections = existing.detections;
    if (params.detectionSeverityOverrides && params.detectionSeverityOverrides.length > 0) {
      const overrideMap = new Map(
        params.detectionSeverityOverrides.map((o) => [o.id, o.severity]),
      );
      updatedDetections = existing.detections.map((d) =>
        d.id && overrideMap.has(d.id) ? { ...d, severity: overrideMap.get(d.id)! } : d,
      );
    }

    const nextLaborTier = params.laborTier ?? existing.laborTier;
    const estimate = calculateRepairEstimate(
      updatedDetections,
      nextLaborTier,
      existing.deductible,
    );
    const fraud = evaluateFraudRisk({
      estimatedTotal: estimate.subtotal,
      vehicleValue: existing.vehicleValue,
      incidentHour: existing.incidentHour,
      distanceFromHomeKm: existing.distanceFromHomeKm,
      priorClaims12m: existing.priorClaims12m,
      policyAgeDays: existing.policyAgeDays,
      photoMetadataMismatch: existing.photoMetadataMismatch,
      overallSeverity: estimate.overallSeverity,
    });

    for (let i = 0; i < updatedDetections.length; i += 1) {
      const det = updatedDetections[i];
      const line = estimate.lines[i];
      if (!det.id || !line) continue;
      await db
        .update(damageDetections)
        .set({
          severity: det.severity,
          partsCost: line.partsCost,
          laborHours: line.laborHours,
          paintRequired: line.paintCost > 0,
        })
        .where(eq(damageDetections.id, det.id));
    }

    const finalAmount =
      params.status === 'rejected'
        ? 0
        : typeof params.decisionAmount === 'number' && Number.isFinite(params.decisionAmount)
          ? Math.max(0, Math.round(params.decisionAmount))
          : estimate.netPayout;

    await db
      .update(claims)
      .set({
        laborTier: nextLaborTier,
        overallSeverity: estimate.overallSeverity,
        estimatedPartsCost: estimate.partsTotal,
        estimatedLaborCost: estimate.laborTotal,
        estimatedPaintCost: estimate.paintTotal,
        estimatedTotal: estimate.subtotal,
        netPayout: estimate.netPayout,
        fraudProbability: fraud.probability,
        fraudTier: fraud.tier,
        shapContributions: fraud.contributions,
        status: params.status,
        decisionAmount: params.status === 'pending_review' ? null : finalAmount,
        decisionNotes: params.notes.trim(),
        decidedBy: params.actorEmail,
        decidedAt: new Date(),
      })
      .where(eq(claims.id, params.claimId));

    const actionMap: Record<ClaimStatus, string> = {
      approved: 'claim_accepted',
      overridden: 'amount_adjusted_and_accepted',
      inspection_requested: 'inspection_requested',
      siu_escalated: 'escalated_to_siu',
      rejected: 'claim_rejected',
      pending_review: 'returned_to_queue',
    };

    await db.insert(auditLogs).values({
      claimId: params.claimId,
      claimNumber: existing.claimNumber,
      actorEmail: params.actorEmail,
      actorName: params.actorName,
      action: actionMap[params.status],
      previousStatus: existing.status,
      nextStatus: params.status,
      modelTotal: estimate.netPayout,
      finalTotal: finalAmount,
      notes: params.notes.trim() || `Status updated to ${params.status}.`,
    });

    return await getClaimById(params.claimId);
  } catch (error) {
    console.error('Database recordAdjusterDecision failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function recordClaimantNotification(params: {
  claimId: number;
  channel: NotificationChannel;
  recipientEmail: string;
  recipientPhone: string;
  message: string;
  sentBy: string;
  actorName: string;
}): Promise<{ claim: ClaimRecord; notification: ClaimantNotification } | null> {
  try {
    const existing = await getClaimById(params.claimId);
    if (!existing) return null;

    const now = new Date();
    const payoutAmount =
      existing.status === 'rejected' ? 0 : (existing.decisionAmount ?? existing.netPayout);
    const safeEmail = params.recipientEmail.trim();
    const safePhone = params.recipientPhone.trim();
    const safeMessage = params.message.trim();

    const [inserted] = await db
      .insert(claimantNotifications)
      .values({
        claimId: existing.id,
        claimNumber: existing.claimNumber,
        recipientEmail: safeEmail,
        recipientPhone: safePhone,
        channel: params.channel,
        statusSent: existing.status,
        payoutAmount,
        message: safeMessage,
        sentBy: params.sentBy,
        deliveryMode: 'recorded_dispatch',
        createdAt: now,
      })
      .returning();

    await db
      .update(claims)
      .set({
        claimantEmail: safeEmail || existing.claimantEmail,
        claimantPhone: safePhone || existing.claimantPhone,
        lastNotifiedAt: now,
        lastNotifiedChannel: params.channel,
        lastNotifiedStatus: existing.status,
      })
      .where(eq(claims.id, existing.id));

    const recipientSummary =
      params.channel === 'both'
        ? `${safeEmail} & ${safePhone}`
        : params.channel === 'email'
          ? safeEmail
          : safePhone;

    await db.insert(auditLogs).values({
      claimId: existing.id,
      claimNumber: existing.claimNumber,
      actorEmail: params.sentBy,
      actorName: params.actorName,
      action: 'claimant_status_sent',
      previousStatus: existing.status,
      nextStatus: existing.status,
      modelTotal: existing.netPayout,
      finalTotal: payoutAmount,
      notes: `Sent "${formatStatusLabel(existing.status)}" update via ${params.channel.toUpperCase()} to ${recipientSummary}.`,
    });

    const refreshed = await getClaimById(existing.id);
    if (!refreshed) return null;
    return {
      claim: refreshed,
      notification: mapNotificationRow(inserted),
    };
  } catch (error) {
    console.error('Database recordClaimantNotification failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function listAuditLogs(limit = 60): Promise<AuditLogEntry[]> {
  try {
    await ensureSeedClaims();
    const rows = await db
      .select()
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt), desc(auditLogs.id))
      .limit(limit);
    return rows.map(mapAuditRow);
  } catch (error) {
    console.error('Database listAuditLogs failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}
