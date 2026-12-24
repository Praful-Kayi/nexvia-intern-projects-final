# InsureClaim Vision

**Motor Claims Damage Assessment, Fraud Screening, INR Cost Estimation, and Human-in-the-Loop Reviewer Platform**

InsureClaim Vision is a full-stack motor insurance claims platform that analyzes uploaded vehicle damage photographs, detects affected exterior panels with bounding boxes and severity grades, estimates repair costs in **Indian Rupees (INR / ₹)**, evaluates fraud risk with additive **SHAP-style feature explanations**, and gives authorized insurance company reviewers full control to decide claim outcomes and notify claimants.

It enforces strict **role-based access control (RBAC)** with separate **Customer** and **Admin** portals, where Admin logins must be explicitly **requested and accepted by the insurance company** before Admin access is granted.

---

## Table of Contents

- [Problem Statement & Solution](#problem-statement--solution)
- [Key Features](#key-features)
- [System Architecture](#system-architecture)
- [Tech Stack](#tech-stack)
- [Role-Based Access & Admin Approval Workflow](#role-based-access--admin-approval-workflow)
- [Repair Cost Estimation (INR) & Fraud Screening Model](#repair-cost-estimation-inr--fraud-screening-model)
- [Database Schema](#database-schema)
- [REST API Reference](#rest-api-reference)
- [Project Structure](#project-structure)
- [Sample Seed Data](#sample-seed-data)
- [Environment Variables](#environment-variables)
- [Local Setup & Scripts](#local-setup--scripts)
- [Testing & Verification](#testing--verification)
- [Security Controls](#security-controls)
- [Project Milestone Mapping](#project-milestone-mapping)
- [License](#license)

---

## Problem Statement & Solution

**The Problem:** Manual motor claim inspection is slow, inconsistent across adjusters, and vulnerable to inflated or fraudulent claims—costing insurers money while delaying honest policyholders.

**The Solution:** InsureClaim Vision combines:
1. **Automated Damage Detection** — Detects damaged exterior vehicle panels, bounding boxes, damage types, confidence scores, and severity levels (`Minor`, `Moderate`, `Severe`).
2. **Transparent INR Costing** — Maps detected parts and severities against a standardized Indian repair catalog across three garage labor tiers (`Standard Garage`, `Authorized Body Shop`, `OEM Service Center`) and deducts policy deductible.
3. **Explainable Fraud Screening** — Computes a risk probability (`Genuine`, `Needs Scrutiny`, `Likely Fraud`) using 7 additive log-odds features inspired by gradient-boosted trees with SHAP explanations.
4. **Neutral Human-in-the-Loop Decisions** — No claim outcome is pre-prescribed; all seed claims start as `Awaiting Review`. Reviewers independently inspect evidence, adjust the INR payout, choose **Accept**, **Reject**, or **Request Physical Inspection**, update status, and send status messages to the claimant.
5. **Company-Controlled Admin Access** — Customers and Admins sign in separately. Unapproved accounts attempting Admin sign-in submit an approval request and remain locked to Customer access until accepted by an authorized insurance company Admin.

---

## Key Features

### 1. Customer Portal
- Sign in with Google via the **Customer Portal**.
- Submit new motor claims with uploaded vehicle damage photos (JPEG, PNG, WebP up to 5 MB) or quick sample images.
- View estimated repair cost in INR (`₹`) and damage summary.
- Track **only your own claims** (`createdByUid` or matching `claimantEmail`).
- Read reviewer status updates and messages sent by the insurance company.
- Internal fraud scores, SHAP breakdowns, and audit logs are stripped server-side before returning claim data to customers.

### 2. Company Admin Portal
- **Claims Queue**: Search, filter by status (`Awaiting Review`, `Accepted`, `Adjusted & Accepted`, `Inspection Requested`, `Rejected`) or fraud verdict (`Likely Fraud`, `Needs Scrutiny`, `Genuine`), and review KPI metrics (exposure excludes rejected claims).
- **Inspection Workbench**:
  - Interactive vehicle damage canvas with toggleable **bounding boxes**, **severity labels**, and **Grad-CAM-style attention overlay**.
  - Editable part severity overrides and labor tier selector (`Standard Garage`, `Authorized Body Shop`, `OEM Service Center`).
  - Additive **SHAP Fraud Signal Chart** (built with Recharts) explaining which features increase or decrease fraud risk.
  - **Adjustable INR Claim Payout** (`₹` numeric input, quick `±10%` / `Reset` controls, slider, and live repair-to-value ratio).
  - **Explicit Two-Step Workflow**:
    1. **Step 1 — Decide & Update Status**: Select `Accept`, `Reject`, or `Request Physical Inspection`, record reviewer notes, and click **Update Status**.
    2. **Step 2 — Notify Claimant**: Compose or customize the status message, pick delivery channel (`Email`, `SMS`, or `Both`), and click **Send Status to Claimant** (persisted in `claimant_notifications` and shown inside the customer's portal).
- **Models & Audit Log**: View pipeline overview and chronological audit trail of every assessment, payout override, status update, and claimant notification.
- **Admin Access Management**:
  - Review **Admin Login Approval Requests** (`Pending Approval`, `Accepted by Company`, `Declined`) with optional reviewer notes and **Accept / Reject** actions.
  - Directly **Pre-Authorize New Admin Emails**.
  - **Revoke** existing active Admins (blocks self-revocation and protects the last active Admin).
  - Switch into **Preview Customer Portal** mode to inspect the customer experience.

---

## System Architecture

```mermaid
flowchart TB
  subgraph Client["React + Vite + Tailwind CSS v4 (SPA)"]
    SignIn["PortalSignInView\n(Customer / Admin / Request Approval)"]
    CustUI["CustomerPortalView\n(My Claims & Updates)"]
    AdminUI["Admin Workspace\n(Queue, Inspection, Intake, Audit, Admin Access)"]
  end

  subgraph Server["Express + TypeScript Server (server.ts)"]
    AuthMW["Auth & RBAC Middleware\n(requireAuth / requireAdmin)"]
    Domain["Pure Domain Logic\n(INR Costing, Fraud SHAP, Validation)"]
    Vision["Gemini Vision Pipeline\n(@google/genai Interactions API)"]
    API["REST API (/api/*)"]
  end

  subgraph Data["Cloud & Persistence Layer"]
    FB["Firebase Authentication\n(Google Sign-In + Admin Token Verify)"]
    PG["PostgreSQL / Cloud SQL (asia-south1)\nDrizzle ORM"]
  end

  SignIn --> FB
  CustUI --> API
  AdminUI --> API
  API --> AuthMW
  AuthMW --> FB
  AuthMW --> PG
  API --> Domain
  API --> Vision
  API --> PG
```

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide React, Recharts |
| **Backend** | Node.js, Express 4, TypeScript (`tsx`) |
| **Database** | PostgreSQL (Cloud SQL `asia-south1`), Drizzle ORM, `pg`, Drizzle Kit |
| **Authentication** | Firebase Authentication (Client SDK) + Firebase Admin SDK (Server Token Verification) |
| **Computer Vision** | Server-side Gemini Vision via `@google/genai` Interactions API |
| **Testing** | Node.js built-in test runner (`node:test`) with `assert/strict` |

---

## Role-Based Access & Admin Approval Workflow

InsureClaim Vision never trusts a role sent by the browser. Every protected route verifies the Firebase ID token server-side and resolves the caller's role from PostgreSQL (`admin_allowlist`) plus optional `ADMIN_ALLOWED_EMAILS` environment configuration.

### How Admin Approval Works

1. **Initial Bootstrap**: On server boot, the primary insurance company Admin email is seeded into `admin_allowlist`.
2. **Unapproved Account Signs In as Admin**:
   - The server denies Admin access and returns `adminRequest` status from `GET /api/auth/me`.
   - The user sees **Insurance Company Approval Required** along with a form to submit their **Full Name**, **Employee ID** (optional), **Department**, and **Role / Reason**.
   - While pending, the screen shows **Pending Insurance Company Approval** with a **Check Approval Status** button. They remain restricted to Customer permissions only.
3. **Insurance Company Reviews Request**:
   - An active Admin opens **Admin Access** (sidebar displays the pending request count badge).
   - Clicking **Accept** marks the request `approved`, records reviewer email/note/timestamp, inserts/activates the applicant in `admin_allowlist`, and updates `users.role` to `'admin'`.
   - Clicking **Reject** marks the request `rejected` with an optional note; the applicant stays restricted to Customer permissions (and can submit an updated request if needed).
4. **Access Activated**: Once accepted, the applicant clicks **Check Approval Status** (or signs in again via **Admin Portal**) and immediately receives Admin access.
5. **Revocation Safety**:
   - Revoking an Admin immediately removes their active status (`is_active = false`) and reverts their role to `customer`.
   - An Admin cannot revoke their own active session, and the last remaining active Admin cannot be revoked.

---

## Repair Cost Estimation (INR) & Fraud Screening Model

### Labor Rate Tiers (`src/utils/domainLogic.ts`)

| Tier | Label | Labor Rate (INR/hr) | Paint Cost per Panel (INR) |
| --- | --- | ---: | ---: |
| `standard` | Standard Garage | ₹950 | ₹4,500 |
| `certified` | Authorized Body Shop | ₹1,450 | ₹6,200 |
| `oem` | OEM Service Center | ₹2,100 | ₹8,400 |

### Severity Multipliers

| Severity | Parts Multiplier | Labor Hours Multiplier | Paint Factor |
| --- | ---: | ---: | ---: |
| `minor` | `0.35×` | `0.50×` | `0.55×` |
| `moderate` | `0.78×` | `0.90×` | `0.85×` |
| `severe` | `1.25×` | `1.35×` | `1.00×` |

The standardized parts catalog covers **20 vehicle components** (front/rear bumpers, fenders, quarter panel, hood, doors, trim, wheel arch, windshield, headlights, taillights, liftgate, side mirror, grille, and fallback exterior panel). Net payout is clamped with `max(0, subtotal - deductible)`.

### Additive Log-Odds Fraud Screening (`SHAP`-Style Contributions)

Baseline prior log-odds: **`-1.75`** (~14.8% baseline prior in escalated claims pool).

| Feature | Signal Evaluated |
| --- | --- |
| `repair_to_value_ratio` | Claim subtotal divided by insured vehicle value (`>= 42%`, `>= 28%`, `>= 16%`) |
| `prior_claims_12m` | Claim frequency in the past 12 months (`0`, `1`, `2`, `3+`) |
| `policy_age_days` | Policy seasoning at incident date (`< 30d`, `< 90d`, `< 180d`) |
| `incident_hour` | Time-of-loss anomaly (`23:00–04:59` late night, `20:00–22:59` evening) |
| `distance_from_home_km` | Distance from garaging location (`>= 150 km`, `>= 60 km`, `>= 25 km`) |
| `photo_metadata_mismatch` | EXIF / GPS timestamp conflict flag |
| `damage_severity_index` | Overall worst detected severity alignment |

Each feature contributes exact log-odds summed into `finalLogOdds`, converted via sigmoid to probability (`0..1`):
- **Genuine (`low`)**: `< 35%`
- **Needs Scrutiny (`elevated`)**: `35% – 64.9%`
- **Likely Fraud (`high`)**: `>= 65%`

---

## Database Schema

Defined with Drizzle ORM in `src/db/schema.ts` and deployed to PostgreSQL:

| Table | Purpose |
| --- | --- |
| `users` | Authenticated user records (`uid`, `email`, `display_name`, `role`, `created_at`) |
| `claims` | Core motor claim records, INR estimates, fraud score & JSONB `shap_contributions`, reviewer decision, notification snapshot, and `created_by_uid` |
| `damage_detections` | Per-zone bounding boxes (`box_x/y/w/h`), part key/label, damage type, severity, confidence, parts/labor/paint estimates (FK -> `claims.id`, cascade delete) |
| `audit_logs` | Immutable timeline of automated scoring, reviewer status updates, payout adjustments, and claimant notifications (FK -> `claims.id`, cascade delete) |
| `claimant_notifications` | Dispatched status updates sent to claimants (`channel`, `status_sent`, `payout_amount`, `message`, `sent_by`, `created_at`) |
| `admin_allowlist` | Insurance company-approved Admin emails (`email` unique, `full_name`, `department`, `granted_by`, `is_active`, `created_at`) |
| `admin_access_requests` | Pending, approved, and declined Admin login requests (`uid`, `email` unique, `full_name`, `employee_id`, `department`, `request_note`, `status`, `reviewed_by`, `review_note`, `reviewed_at`, `created_at`, `updated_at`) |

---

## REST API Reference

| Method | Endpoint | Auth Level | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Service health check |
| `GET` | `/api/auth/me` | Authenticated | Returns verified user session, server-derived role, company name, and own `adminRequest` status |
| `GET` | `/api/claims` | Authenticated | Admins receive all claims; Customers receive only their own claims with fraud/SHAP/audit data stripped |
| `GET` | `/api/claims/:id` | Authenticated | Returns claim details (Customers receive `403` for claims they do not own) |
| `POST` | `/api/claims/analyze` | Authenticated | Runs server-side vision damage detection on an uploaded JPEG/PNG/WebP base64 image (< 6 MB) |
| `POST` | `/api/claims` | Authenticated | Validates and saves a new claim, its detections, and initial audit log entry |
| `POST` | `/api/claims/:id/decision` | **Admin only** | Records reviewer decision (`approved`, `overridden`, `inspection_requested`, `siu_escalated`, `rejected`, `pending_review`), adjusted INR payout, severity overrides, and audit entry |
| `POST` | `/api/claims/:id/notify` | **Admin only** | Records and dispatches a claimant status update via `email`, `sms`, or `both` |
| `GET` | `/api/audit-logs` | **Admin only** | Lists latest decision & notification audit logs (up to 80) |
| `GET` | `/api/admin/allowlist` | **Admin only** | Lists all active and revoked company Admin emails |
| `POST` | `/api/admin/allowlist` | **Admin only** | Pre-authorizes a new Admin email and auto-approves any matching pending request |
| `DELETE` | `/api/admin/allowlist/:id` | **Admin only** | Revokes an Admin email (prevents self-revoke and removing last active Admin) |
| `POST` | `/api/admin/requests` | Authenticated | Submits/updates an Admin login approval request for the caller's verified email |
| `GET` | `/api/admin/requests` | **Admin only** | Lists all Admin access requests (pending first) |
| `POST` | `/api/admin/requests/:id/review` | **Admin only** | Accepts (`approved`) or declines (`rejected`) an Admin access request; accepting activates the email in `admin_allowlist` |

---

## Project Structure

```text
.
├── .env.example                     # Sample environment variable template (no secrets)
├── index.html                       # Vite HTML entry point & SEO meta tags
├── metadata.json                    # App metadata & capabilities
├── package.json                     # Dependencies & npm scripts
├── server.ts                        # Express backend, API routes, Vite dev middleware
├── tsconfig.json                    # TypeScript configuration
├── vite.config.ts                   # Vite + React + Tailwind v4 configuration
└── src/
    ├── App.tsx                      # Root app shell, portal gating, session & state management
    ├── index.css                    # Global Tailwind v4 import & design tokens
    ├── main.tsx                     # React entry point
    ├── assets/images/               # Generated vehicle damage sample claim photos (5 images)
    ├── components/
    │   ├── AdminAccessView.tsx      # Pending approval queue + allowlist management UI
    │   ├── AnalyticsView.tsx        # Model pipeline overview & audit log table
    │   ├── AuthPromptModal.tsx      # Reusable auth prompt modal
    │   ├── ClaimsQueueView.tsx      # Filterable Admin claims queue with INR metrics & fraud verdicts
    │   ├── CustomerPortalView.tsx   # Customer-scoped "My Claims" & status updates view
    │   ├── DamageCanvas.tsx         # Interactive bounding boxes & attention heatmap overlay
    │   ├── InspectionWorkbench.tsx  # Two-step reviewer decision, INR adjuster & claimant notifier
    │   ├── NewClaimView.tsx         # Photo upload, damage analysis & claim intake form
    │   ├── PortalSignInView.tsx     # Customer vs. Admin sign-in & approval request flow
    │   ├── Sidebar.tsx              # Role-aware navigation sidebar with queue & request counts
    │   └── TopBar.tsx               # Sticky header with breadcrumb & primary CTA
    ├── db/
    │   ├── drizzle.config.ts        # Drizzle Kit PostgreSQL configuration
    │   ├── index.ts                 # PostgreSQL connection pool & Drizzle instance
    │   ├── repository.ts            # Parameterized DB queries, RBAC, allowlist & seeding logic
    │   ├── schema.ts                # Drizzle PostgreSQL table definitions & relations
    │   └── seedData.ts              # 5 neutral Indian motor claim seeds (Awaiting Review)
    ├── lib/
    │   ├── firebase.ts              # Firebase client auth helper (`signInWithGoogle`, `authFetch`)
    │   └── firebase-admin.ts        # Firebase Admin SDK token verification
    ├── middleware/
    │   └── auth.ts                  # `requireAuth` & `requireAdmin` Express middleware
    └── utils/
        ├── domainLogic.ts           # Pure INR costing, fraud SHAP, RBAC & validation functions
        ├── domainLogic.test.ts      # 16 unit tests (`node:test`)
        └── types.ts                 # Shared TypeScript interfaces & enums
```

---

## Sample Seed Data

All 5 seeded claims are populated automatically on first load with realistic Indian motor claim values in **INR**, neutral `Awaiting Review` status (no pre-assigned decisions), and generated vehicle damage photographs stored in `src/assets/images/`:

| Claim # | Policy Holder | Vehicle | Location | Damage Profile |
| --- | --- | --- | --- | --- |
| `ICV-2026-8412` | Rohan Deshmukh | Honda Civic Touring | Nashik, MH | Severe front bumper collision |
| `ICV-2026-8409` | Meera Kulkarni | Honda CR-V EX-L | Bengaluru, KA | Moderate rear quarter fender dent |
| `ICV-2026-8404` | Vikram Nair | Honda Fit LX | Chennai, TN | Minor side door scrape |
| `ICV-2026-8398` | Ananya Sharma | Honda Accord Sport | Gurugram, HR | Windshield crack |
| `ICV-2026-8391` | Siddharth Rao | Toyota RAV4 XLE | Pune, MH | Rear hatch collision |

---

## Environment Variables

Copy `.env.example` to `.env` for local development (never commit `.env` or secrets to GitHub):

```bash
# Required for server-side vision damage detection
GEMINI_API_KEY="YOUR_GEMINI_API_KEY"

# Public URL where the application is hosted
APP_URL="http://localhost:3000"

# Optional comma-separated list of insurance company emails granted Admin access
# in addition to the PostgreSQL admin_allowlist table
ADMIN_ALLOWED_EMAILS=""

# Display name of the insurance company shown on sign-in & approval screens
INSURANCE_COMPANY_NAME="InsureClaim Motor Insurance"

# PostgreSQL connection variables (configured automatically in Cloud SQL runtime)
SQL_HOST="localhost"
SQL_USER="postgres"
SQL_PASSWORD="YOUR_DB_PASSWORD"
SQL_DB_NAME="insureclaim"
```

---

## Local Setup & Scripts

### Prerequisites
- Node.js 20+ (22+ recommended)
- PostgreSQL 15+ instance (or Cloud SQL PostgreSQL)
- Firebase project with Google Sign-In enabled (`firebase-applet-config.json`)
- Gemini API key configured as `GEMINI_API_KEY`

### Installation & Run

```bash
# 1. Install dependencies
npm install

# 2. Push database schema (requires SQL_* env vars)
npx drizzle-kit push --config=src/db/drizzle.config.ts

# 3. Start full-stack dev server (Express + Vite on port 3000)
npm run dev

# 4. Run unit tests
npx tsx --test src/utils/domainLogic.test.ts

# 5. Type-check and build for production
npm run lint
npm run build
```

### Available `package.json` Scripts

| Script | Command | Purpose |
| --- | --- | --- |
| `npm run dev` | `tsx server.ts` | Starts Express API server with Vite middleware |
| `npm run build` | `vite build` | Builds frontend bundle into `dist/` and copies `src/assets` |
| `npm run start` | `tsx server.ts` | Runs production server |
| `npm run lint` | `tsc --noEmit` | Runs TypeScript type-checking |
| `npm run clean` | `rm -rf dist server.js` | Cleans build artifacts |

---

## Testing & Verification

Run the automated unit test suite:

```bash
npx tsx --test src/utils/domainLogic.test.ts
```

Current test coverage (**16 passing tests** in `src/utils/domainLogic.test.ts`):
- Part key normalization (`normalizePartKey`)
- INR repair estimation across labor tiers & deductible clamping (`calculateRepairEstimate`)
- Additive SHAP log-odds fraud screening & verdict classification (`evaluateFraudRisk`)
- Indian currency formatting (`₹`, `en-IN` grouping)
- Neutral status labels & claimant status messages (`buildClaimantStatusMessage`)
- Channel-aware notification validation (`email`, `sms`, `both`)
- Overall severity ranking (`getOverallSeverity`)
- Claim draft validation bounds in INR (`validateClaimDraft`)
- Queue metrics calculation excluding rejected claims (`computeQueueMetrics`)
- Safe image URL validation blocking `javascript:` / `svg` data URLs (`isSafeImageUrl`)
- Admin allowlist & env email authorization (`isAuthorizedAdminEmail`)
- Customer claim ownership isolation (`canCustomerAccessClaim`)
- Admin allowlist entry validation (`validateAllowlistEntry`)
- Admin access request validation & status labels (`validateAdminAccessRequest`, `formatAdminRequestStatusLabel`)

Unauthenticated and invalid-token requests to all protected `/api/*` endpoints are verified to return `401 Unauthorized`.

---

## Security Controls

- **Zero hardcoded secrets**: Private API keys and database credentials are read exclusively from server-side environment variables.
- **Server-authoritative RBAC**: Every protected route verifies Firebase ID tokens via `requireAuth` and resolves Admin authorization strictly from the database allowlist and `ADMIN_ALLOWED_EMAILS`.
- **Approval gate**: New accounts requesting Admin access cannot self-assign roles and stay locked to Customer access until accepted by an active company Admin.
- **Customer data isolation**: Customers are restricted to claims matching their `uid` or email, with fraud scores, SHAP arrays, and audit logs removed on the server.
- **Input & query safety**: Strict server-side payload validation (MIME type, size limits, numeric clamps, email/status checks) and parameterized Drizzle ORM queries throughout.
- **Safe image handling**: Uploads validate JPEG/PNG/WebP formats and block unsafe URL schemes.

---

## Project Milestone Mapping

The original project brief proposed a Python/PyTorch/FastAPI/XGBoost blueprint. This repository delivers the complete end-to-end interactive platform using a unified TypeScript/Node.js/PostgreSQL architecture:

| Brief Milestone | Implementation in This Repository |
| --- | --- |
| 1. Vehicle damage images, boxes, severity labels | 5 sample claim photos (`src/assets/images/`) + uploaded image intake + bounding boxes (`boxX/Y/W/H`) |
| 2. Damage detection & severity classification | Server-side Gemini Vision pipeline (`POST /api/claims/analyze`) classifying parts & `minor` / `moderate` / `severe` |
| 3. Repair cost estimation module | Standardized 20-part Indian INR catalog & 3 garage labor tiers (`calculateRepairEstimate`) |
| 4. Fraud-screening model with metadata & frequency | Deterministic 7-feature additive log-odds model with SHAP attributions (`evaluateFraudRisk`) |
| 5. Reviewer dashboard, overlays & human-in-the-loop | React workspace with bounding box canvas, attention overlay, SHAP chart, adjustable INR payout, two-step decision & claimant notification |
| 6. API backend, persistence & decision audit logs | Express REST API, Cloud SQL PostgreSQL (`asia-south1`), Drizzle ORM, `audit_logs`, `claimant_notifications`, and RBAC admin approval workflow |

---

## License

Apache-2.0
