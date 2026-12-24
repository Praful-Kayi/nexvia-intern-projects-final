import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { requireAdmin, requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  addAdminAllowlistEntry,
  createClaimWithDetections,
  ensureInitialAdminAllowlist,
  getAdminAccessRequestByEmail,
  getClaimById,
  getOrCreateUser,
  listAdminAccessRequests,
  listAdminAllowlist,
  listAuditLogs,
  listClaims,
  listClaimsForCustomer,
  recordAdjusterDecision,
  recordClaimantNotification,
  reviewAdminAccessRequest,
  revokeAdminAllowlistEntry,
  sanitizeClaimForCustomer,
  submitAdminAccessRequest,
} from './src/db/repository.ts';
import {
  canCustomerAccessClaim,
  derivePartCosts,
  isSafeImageUrl,
  normalizeEmail,
  normalizePartKey,
  STANDARD_PARTS_CATALOG,
  validateAdminAccessRequest,
  validateAllowlistEntry,
  validateClaimantNotification,
  validateClaimDraft,
} from './src/utils/domainLogic.ts';
import type {
  ClaimDraftInput,
  ClaimStatus,
  DamageDetection,
  DamageSeverity,
  LaborTier,
  NotificationChannel,
} from './src/utils/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const VALID_STATUSES = new Set<ClaimStatus>([
  'pending_review',
  'approved',
  'overridden',
  'inspection_requested',
  'siu_escalated',
  'rejected',
]);
const VALID_SEVERITIES = new Set<DamageSeverity>(['minor', 'moderate', 'severe']);
const VALID_LABOR_TIERS = new Set<LaborTier>(['standard', 'certified', 'oem']);
const VALID_NOTIFICATION_CHANNELS = new Set<NotificationChannel>(['email', 'sms', 'both']);

function parseBase64Image(input: string): { mimeType: string; data: string } | null {
  const trimmed = input.trim();
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(trimmed);
  if (!match) return null;
  const rawMime = match[1].toLowerCase();
  const mimeType = rawMime === 'image/jpg' ? 'image/jpeg' : rawMime;
  if (!ALLOWED_IMAGE_MIME.has(mimeType)) return null;
  const data = match[2];
  // Rough decoded byte length limit: 6 MB
  if (data.length > 8_200_000) return null;
  return { mimeType, data };
}

function clamp(num: number, min: number, max: number): number {
  if (!Number.isFinite(num)) return min;
  return Math.max(min, Math.min(max, num));
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));

  const COMPANY_NAME = process.env.INSURANCE_COMPANY_NAME?.trim() || 'InsureClaim Motor Insurance';

  // Ensure initial company admin allowlist is seeded on server boot
  void ensureInitialAdminAllowlist();

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'insureclaim-vision' });
  });

  app.get('/api/auth/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = normalizeEmail(req.user!.email ?? '');
      const displayName =
        typeof req.user!.name === 'string' && req.user!.name.trim()
          ? req.user!.name.trim()
          : email.split('@')[0] || 'User';
      const role = req.userRole ?? 'customer';

      await getOrCreateUser(uid, email, displayName, role);
      const adminRequest = role === 'admin' ? null : await getAdminAccessRequestByEmail(email);

      res.json({
        user: {
          uid,
          email,
          displayName,
          role,
          isAdmin: role === 'admin',
          companyName: COMPANY_NAME,
          adminRequest,
        },
      });
    } catch (error) {
      console.error('GET /api/auth/me error:', error);
      res.status(500).json({ error: 'Unable to verify account role.' });
    }
  });

  app.get('/api/claims', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (req.userRole === 'admin') {
        const rows = await listClaims();
        res.json({ claims: rows });
        return;
      }
      const rows = await listClaimsForCustomer({
        uid: req.user!.uid,
        email: req.user!.email ?? '',
      });
      res.json({ claims: rows });
    } catch (error) {
      console.error('GET /api/claims error:', error);
      res.status(500).json({ error: 'Unable to load claims from database.' });
    }
  });

  app.get('/api/claims/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid claim ID.' });
      return;
    }
    try {
      const claim = await getClaimById(id);
      if (!claim) {
        res.status(404).json({ error: 'Claim not found.' });
        return;
      }
      if (req.userRole !== 'admin') {
        const allowed = canCustomerAccessClaim(claim, {
          uid: req.user!.uid,
          email: req.user!.email,
        });
        if (!allowed) {
          res.status(403).json({ error: 'You do not have permission to view this claim.' });
          return;
        }
        res.json({ claim: sanitizeClaimForCustomer(claim) });
        return;
      }
      res.json({ claim });
    } catch (error) {
      console.error('GET /api/claims/:id error:', error);
      res.status(500).json({ error: 'Unable to load claim details.' });
    }
  });

  app.get('/api/audit-logs', requireAdmin, async (_req, res) => {
    try {
      const logs = await listAuditLogs(80);
      res.json({ logs });
    } catch (error) {
      console.error('GET /api/audit-logs error:', error);
      res.status(500).json({ error: 'Unable to load decision audit logs.' });
    }
  });

  // Insurance company Admin Allowlist management (Admin only)
  app.get('/api/admin/allowlist', requireAdmin, async (_req, res) => {
    try {
      const entries = await listAdminAllowlist();
      res.json({ entries, companyName: COMPANY_NAME });
    } catch (error) {
      console.error('GET /api/admin/allowlist error:', error);
      res.status(500).json({ error: 'Unable to load authorized admin accounts.' });
    }
  });

  app.post('/api/admin/allowlist', requireAdmin, async (req: AuthRequest, res) => {
    const email = typeof req.body?.email === 'string' ? req.body.email : '';
    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName : '';
    const department = typeof req.body?.department === 'string' ? req.body.department : 'Motor Claims';

    const errors = validateAllowlistEntry({ email, fullName });
    if (errors.length > 0) {
      res.status(400).json({ error: errors[0] });
      return;
    }

    try {
      const entry = await addAdminAllowlistEntry({
        email,
        fullName: fullName.trim() || 'Authorized Reviewer',
        department: department.trim() || 'Motor Claims',
        grantedBy: req.user!.email ?? 'company-admin',
      });
      res.status(201).json({ entry });
    } catch (error) {
      console.error('POST /api/admin/allowlist error:', error);
      res.status(500).json({ error: 'Failed to authorize admin account.' });
    }
  });

  // Admin access request submission (any authenticated non-admin user)
  app.post('/api/admin/requests', requireAuth, async (req: AuthRequest, res) => {
    const uid = req.user!.uid;
    const email = normalizeEmail(req.user!.email ?? '');
    if (!email) {
      res.status(400).json({ error: 'A verified Google account email is required to request Admin access.' });
      return;
    }
    if (req.userRole === 'admin') {
      res.status(400).json({ error: 'Your account already has active Admin access.' });
      return;
    }

    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName : '';
    const employeeId = typeof req.body?.employeeId === 'string' ? req.body.employeeId : '';
    const department = typeof req.body?.department === 'string' ? req.body.department : 'Motor Claims';
    const requestNote = typeof req.body?.requestNote === 'string' ? req.body.requestNote : '';

    const errors = validateAdminAccessRequest({ fullName, employeeId, department, requestNote });
    if (errors.length > 0) {
      res.status(400).json({ error: errors[0] });
      return;
    }

    try {
      const request = await submitAdminAccessRequest({
        uid,
        email,
        fullName,
        employeeId,
        department,
        requestNote,
      });
      res.status(201).json({ request });
    } catch (error) {
      console.error('POST /api/admin/requests error:', error);
      res.status(500).json({ error: 'Unable to submit your Admin access request right now.' });
    }
  });

  // Admin access requests review queue (Insurance Company Admin only)
  app.get('/api/admin/requests', requireAdmin, async (_req, res) => {
    try {
      const requests = await listAdminAccessRequests();
      res.json({ requests });
    } catch (error) {
      console.error('GET /api/admin/requests error:', error);
      res.status(500).json({ error: 'Unable to load pending admin access requests.' });
    }
  });

  app.post('/api/admin/requests/:id/review', requireAdmin, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid request ID.' });
      return;
    }

    const decision = req.body?.decision;
    if (decision !== 'approved' && decision !== 'rejected') {
      res.status(400).json({ error: 'Decision must be either approved or rejected.' });
      return;
    }

    const reviewNote = typeof req.body?.reviewNote === 'string' ? req.body.reviewNote.slice(0, 500) : '';

    try {
      const result = await reviewAdminAccessRequest({
        id,
        decision,
        reviewNote,
        actorEmail: req.user!.email ?? 'company-admin',
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ request: result.request, allowlistEntry: result.allowlistEntry ?? null });
    } catch (error) {
      console.error('POST /api/admin/requests/:id/review error:', error);
      res.status(500).json({ error: 'Unable to update admin access request.' });
    }
  });

  app.delete('/api/admin/allowlist/:id', requireAdmin, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid allowlist entry ID.' });
      return;
    }
    try {
      const result = await revokeAdminAllowlistEntry({
        id,
        actorEmail: req.user!.email ?? '',
      });
      if (!result.ok) {
        res.status(result.status).json({ error: result.error });
        return;
      }
      res.json({ entry: result.entry });
    } catch (error) {
      console.error('DELETE /api/admin/allowlist/:id error:', error);
      res.status(500).json({ error: 'Failed to revoke admin access.' });
    }
  });

  // Server-side vision analysis via Gemini Interactions API
  app.post('/api/claims/analyze', requireAuth, async (req: AuthRequest, res) => {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({
        error: 'Vision analysis service is not configured on the server.',
      });
      return;
    }

    const rawImage = typeof req.body?.imageDataUrl === 'string' ? req.body.imageDataUrl : '';
    const parsed = parseBase64Image(rawImage);
    if (!parsed) {
      res.status(400).json({
        error: 'Please upload a valid JPEG, PNG, or WebP vehicle photo under 6 MB.',
      });
      return;
    }

    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        store: false,
        system_instruction:
          'You are an automotive insurance computer-vision inspection model. ' +
          'Analyze the uploaded vehicle photograph, identify each visibly damaged exterior part, ' +
          'provide tight normalized bounding box coordinates from 0 to 100 (x, y top-left corner, w width, h height), ' +
          'classify damage severity strictly as minor, moderate, or severe, estimate confidence from 0.50 to 0.99, ' +
          'and write a concise technical damage description. If the image shows no vehicle damage, return an empty detections array and explain clearly in summary.',
        input: [
          {
            type: 'image',
            mime_type: parsed.mimeType,
            data: parsed.data,
          },
          {
            type: 'text',
            text: 'Detect all visibly damaged vehicle components with bounding boxes (0-100 percent of image width/height), damage types, severity labels, and a brief inspection summary.',
          },
        ],
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              summary: { type: 'string' },
              detections: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    partName: { type: 'string' },
                    damageType: { type: 'string' },
                    severity: { type: 'string', enum: ['minor', 'moderate', 'severe'] },
                    confidence: { type: 'number' },
                    boxX: { type: 'number' },
                    boxY: { type: 'number' },
                    boxW: { type: 'number' },
                    boxH: { type: 'number' },
                    description: { type: 'string' },
                  },
                  required: [
                    'partName',
                    'damageType',
                    'severity',
                    'confidence',
                    'boxX',
                    'boxY',
                    'boxW',
                    'boxH',
                    'description',
                  ],
                },
              },
            },
            required: ['summary', 'detections'],
          },
        },
      });

      const rawText = interaction.output_text?.trim();
      if (!rawText) {
        res.status(502).json({ error: 'Vision model returned an empty response.' });
        return;
      }

      const payload = JSON.parse(rawText) as {
        summary?: string;
        detections?: Array<{
          partName?: string;
          damageType?: string;
          severity?: string;
          confidence?: number;
          boxX?: number;
          boxY?: number;
          boxW?: number;
          boxH?: number;
          description?: string;
        }>;
      };

      const normalizedDetections: DamageDetection[] = (payload.detections ?? []).slice(0, 12).map((d) => {
        const partKey = normalizePartKey(d.partName ?? 'other_panel');
        const catalogEntry = STANDARD_PARTS_CATALOG[partKey];
        const sev = VALID_SEVERITIES.has(d.severity as DamageSeverity)
          ? (d.severity as DamageSeverity)
          : 'moderate';
        const derived = derivePartCosts(partKey, sev);
        const boxX = clamp(Number(d.boxX), 0, 92);
        const boxY = clamp(Number(d.boxY), 0, 92);
        const boxW = clamp(Number(d.boxW), 6, 100 - boxX);
        const boxH = clamp(Number(d.boxH), 6, 100 - boxY);

        return {
          partKey,
          partLabel: d.partName?.trim() || catalogEntry?.label || 'Vehicle Panel',
          damageType: d.damageType?.trim() || 'Surface Damage',
          severity: sev,
          confidence: Math.round(clamp(Number(d.confidence), 0.45, 0.99) * 100) / 100,
          boxX: Math.round(boxX * 10) / 10,
          boxY: Math.round(boxY * 10) / 10,
          boxW: Math.round(boxW * 10) / 10,
          boxH: Math.round(boxH * 10) / 10,
          partsCost: derived.partsCost,
          laborHours: derived.laborHours,
          paintRequired: derived.paintRequired,
          description: d.description?.trim() || 'Visible damage requiring inspection.',
        };
      });

      res.json({
        summary: payload.summary?.trim() || 'Automated vehicle damage assessment completed.',
        detections: normalizedDetections,
      });
    } catch (error) {
      console.error('POST /api/claims/analyze error:', error);
      const message =
        error instanceof Error && error.message
          ? `Vision analysis failed: ${error.message}`
          : 'Vision analysis failed. Please try again.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/claims', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user!.uid;
      const email = normalizeEmail(req.user!.email ?? 'user@insureclaim.ai');
      const displayName =
        typeof req.user!.name === 'string' && req.user!.name.trim()
          ? req.user!.name.trim()
          : email.split('@')[0];

      await getOrCreateUser(uid, email, displayName, req.userRole ?? 'customer');

      const body = req.body as Partial<ClaimDraftInput>;
      const draft: Partial<ClaimDraftInput> = {
        ...body,
        claimantEmail:
          typeof body.claimantEmail === 'string' && body.claimantEmail.trim().length > 0
            ? body.claimantEmail.trim()
            : email,
        laborTier: VALID_LABOR_TIERS.has(body.laborTier as LaborTier)
          ? (body.laborTier as LaborTier)
          : 'standard',
      };

      if (!draft.imageUrl || !isSafeImageUrl(draft.imageUrl)) {
        res.status(400).json({ error: 'Invalid or unsupported image URL format.' });
        return;
      }

      const validationErrors = validateClaimDraft(draft);
      if (validationErrors.length > 0) {
        res.status(400).json({ error: validationErrors[0], errors: validationErrors });
        return;
      }

      const created = await createClaimWithDetections(draft as ClaimDraftInput, {
        uid,
        email,
        name: displayName,
      });

      const responseClaim = req.userRole === 'admin' ? created : sanitizeClaimForCustomer(created);
      res.status(201).json({ claim: responseClaim });
    } catch (error) {
      console.error('POST /api/claims error:', error);
      res.status(500).json({ error: 'Failed to save claim to database.' });
    }
  });

  app.post('/api/claims/:id/decision', requireAdmin, async (req: AuthRequest, res) => {
    const claimId = Number(req.params.id);
    if (!Number.isInteger(claimId) || claimId <= 0) {
      res.status(400).json({ error: 'Invalid claim ID.' });
      return;
    }

    const status = req.body?.status as ClaimStatus;
    if (!VALID_STATUSES.has(status)) {
      res.status(400).json({ error: 'Invalid decision status.' });
      return;
    }

    const laborTier = req.body?.laborTier as LaborTier | undefined;
    if (laborTier !== undefined && !VALID_LABOR_TIERS.has(laborTier)) {
      res.status(400).json({ error: 'Invalid labor rate tier.' });
      return;
    }

    const notes = typeof req.body?.notes === 'string' ? req.body.notes.slice(0, 1200) : '';
    const decisionAmount =
      req.body?.decisionAmount === null || req.body?.decisionAmount === undefined
        ? null
        : Number(req.body.decisionAmount);

    if (decisionAmount !== null && (!Number.isFinite(decisionAmount) || decisionAmount < 0 || decisionAmount > 50000000)) {
      res.status(400).json({ error: 'Adjusted claim amount must be between ₹0 and ₹5,00,00,000.' });
      return;
    }

    const rawOverrides = Array.isArray(req.body?.detectionSeverityOverrides)
      ? req.body.detectionSeverityOverrides
      : [];
    const detectionSeverityOverrides = rawOverrides
      .filter(
        (o: unknown): o is { id: number; severity: DamageSeverity } =>
          typeof o === 'object' &&
          o !== null &&
          Number.isInteger((o as { id: number }).id) &&
          VALID_SEVERITIES.has((o as { severity: DamageSeverity }).severity),
      )
      .slice(0, 30);

    try {
      const uid = req.user!.uid;
      const email = req.user!.email ?? 'adjuster@insureclaim.ai';
      const displayName =
        typeof req.user!.name === 'string' && req.user!.name.trim()
          ? req.user!.name.trim()
          : email.split('@')[0];

      await getOrCreateUser(uid, email, displayName, 'admin');

      const updated = await recordAdjusterDecision({
        claimId,
        status,
        laborTier,
        decisionAmount,
        notes,
        actorEmail: email,
        actorName: displayName,
        detectionSeverityOverrides,
      });

      if (!updated) {
        res.status(404).json({ error: 'Claim not found.' });
        return;
      }

      res.json({ claim: updated });
    } catch (error) {
      console.error('POST /api/claims/:id/decision error:', error);
      res.status(500).json({ error: 'Failed to record adjuster decision.' });
    }
  });

  app.post('/api/claims/:id/notify', requireAdmin, async (req: AuthRequest, res) => {
    const claimId = Number(req.params.id);
    if (!Number.isInteger(claimId) || claimId <= 0) {
      res.status(400).json({ error: 'Invalid claim ID.' });
      return;
    }

    const rawChannel = req.body?.channel as NotificationChannel;
    if (!VALID_NOTIFICATION_CHANNELS.has(rawChannel)) {
      res.status(400).json({ error: 'Select a valid notification channel (Email, SMS, or Both).' });
      return;
    }

    const recipientEmail = typeof req.body?.recipientEmail === 'string' ? req.body.recipientEmail : '';
    const recipientPhone = typeof req.body?.recipientPhone === 'string' ? req.body.recipientPhone : '';
    const message = typeof req.body?.message === 'string' ? req.body.message : '';

    const errors = validateClaimantNotification({
      channel: rawChannel,
      recipientEmail,
      recipientPhone,
      message,
    });
    if (errors.length > 0) {
      res.status(400).json({ error: errors[0], errors });
      return;
    }

    try {
      const existing = await getClaimById(claimId);
      if (!existing) {
        res.status(404).json({ error: 'Claim not found.' });
        return;
      }

      if (existing.status === 'pending_review') {
        res.status(400).json({
          error: 'Update the claim status before sending a status update to the claimant.',
        });
        return;
      }

      const uid = req.user!.uid;
      const email = req.user!.email ?? 'adjuster@insureclaim.ai';
      const displayName =
        typeof req.user!.name === 'string' && req.user!.name.trim()
          ? req.user!.name.trim()
          : email.split('@')[0];

      await getOrCreateUser(uid, email, displayName, 'admin');

      const result = await recordClaimantNotification({
        claimId,
        channel: rawChannel,
        recipientEmail,
        recipientPhone,
        message,
        sentBy: email,
        actorName: displayName,
      });

      if (!result) {
        res.status(404).json({ error: 'Claim not found.' });
        return;
      }

      res.json(result);
    } catch (error) {
      console.error('POST /api/claims/:id/notify error:', error);
      res.status(500).json({ error: 'Failed to send claimant status update.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`InsureClaim Vision server listening on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
