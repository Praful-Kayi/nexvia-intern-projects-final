import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Loader2 } from 'lucide-react';
import { AdminAccessView } from './components/AdminAccessView';
import { AnalyticsView } from './components/AnalyticsView';
import { ClaimsQueueView } from './components/ClaimsQueueView';
import { CustomerPortalView } from './components/CustomerPortalView';
import { InspectionWorkbench } from './components/InspectionWorkbench';
import { NewClaimView } from './components/NewClaimView';
import { PortalSignInView } from './components/PortalSignInView';
import { Sidebar, type AppView } from './components/Sidebar';
import { TopBar } from './components/TopBar';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase';
import type {
  AdminAccessRequest,
  AdminAllowlistEntry,
  AuditLogEntry,
  AuthSession,
  ClaimDraftInput,
  ClaimRecord,
  ClaimStatus,
  DamageDetection,
  DamageSeverity,
  LaborTier,
  NotificationChannel,
  UserRole,
} from './utils/types';

const DEFAULT_COMPANY_NAME = 'InsureClaim Motor Insurance';

export default function App() {
  const [activeView, setActiveView] = useState<AppView>('queue');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [portalLoading, setPortalLoading] = useState(false);
  const [portalError, setPortalError] = useState<string | null>(null);
  const [deniedAdminEmail, setDeniedAdminEmail] = useState<string | null>(null);
  const [activePortal, setActivePortal] = useState<UserRole>('customer');
  const [companyName, setCompanyName] = useState(DEFAULT_COMPANY_NAME);

  const pendingIntentRef = useRef<UserRole | null>(null);

  const [claims, setClaims] = useState<ClaimRecord[]>([]);
  const [selectedClaimId, setSelectedClaimId] = useState<number | null>(null);
  const [claimsLoading, setClaimsLoading] = useState(false);
  const [claimsError, setClaimsError] = useState<string | null>(null);

  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [auditLoading, setAuditLoading] = useState(false);

  const [allowlistEntries, setAllowlistEntries] = useState<AdminAllowlistEntry[]>([]);
  const [accessRequests, setAccessRequests] = useState<AdminAccessRequest[]>([]);
  const [allowlistLoading, setAllowlistLoading] = useState(false);

  const verifyServerSession = useCallback(async (intent: UserRole | null) => {
    setPortalLoading(true);
    setPortalError(null);
    try {
      const resp = await authFetch('/api/auth/me');
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok || !data?.user) {
        throw new Error(data.error || 'Unable to verify your account role.');
      }
      const verified = data.user as AuthSession;
      setSession(verified);
      if (verified.companyName) setCompanyName(verified.companyName);

      if (intent === 'admin' && !verified.isAdmin) {
        setDeniedAdminEmail(verified.email);
        setActivePortal('customer');
        setActiveView('customer_claims');
        return;
      }

      setDeniedAdminEmail(null);
      if (intent === 'customer') {
        setActivePortal('customer');
        setActiveView('customer_claims');
      } else if (intent === 'admin' && verified.isAdmin) {
        setActivePortal('admin');
        setActiveView('queue');
      } else {
        const nextPortal: UserRole = verified.isAdmin ? 'admin' : 'customer';
        setActivePortal(nextPortal);
        setActiveView(nextPortal === 'admin' ? 'queue' : 'customer_claims');
      }
    } catch (err) {
      setSession(null);
      setPortalError(
        err instanceof Error ? err.message : 'Unable to verify account access right now.',
      );
    } finally {
      pendingIntentRef.current = null;
      setPortalLoading(false);
      setAuthChecking(false);
    }
  }, []);

  useEffect(() => {
    return onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setSession(null);
        setDeniedAdminEmail(null);
        setPortalError(null);
        setPortalLoading(false);
        setClaims([]);
        setSelectedClaimId(null);
        setAuditLogs([]);
        setAllowlistEntries([]);
        setAccessRequests([]);
        setActivePortal('customer');
        pendingIntentRef.current = null;
        setAuthChecking(false);
        return;
      }
      void verifyServerSession(pendingIntentRef.current);
    });
  }, [verifyServerSession]);

  const isActualAdmin = Boolean(session?.isAdmin);
  const canShowWorkspace = Boolean(user && session && !deniedAdminEmail);
  const effectivePortal: UserRole = activePortal === 'admin' && isActualAdmin ? 'admin' : 'customer';

  const loadClaims = useCallback(async () => {
    if (!canShowWorkspace) return;
    setClaimsLoading(true);
    setClaimsError(null);
    try {
      const resp = await authFetch('/api/claims');
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        throw new Error(data.error || 'Failed to load claims.');
      }
      const data = (await resp.json()) as { claims: ClaimRecord[] };
      setClaims(data.claims);
      setSelectedClaimId((prev) =>
        prev && data.claims.some((c) => c.id === prev)
          ? prev
          : data.claims[0]?.id ?? null,
      );
    } catch (err) {
      setClaimsError(err instanceof Error ? err.message : 'Unable to reach claims server.');
    } finally {
      setClaimsLoading(false);
    }
  }, [canShowWorkspace]);

  const loadAuditLogs = useCallback(async () => {
    if (!canShowWorkspace || effectivePortal !== 'admin') return;
    setAuditLoading(true);
    try {
      const resp = await authFetch('/api/audit-logs');
      if (!resp.ok) return;
      const data = (await resp.json()) as { logs: AuditLogEntry[] };
      setAuditLogs(data.logs);
    } finally {
      setAuditLoading(false);
    }
  }, [canShowWorkspace, effectivePortal]);

  const loadAllowlist = useCallback(async () => {
    if (!canShowWorkspace || effectivePortal !== 'admin') return;
    setAllowlistLoading(true);
    try {
      const [allowResp, reqResp] = await Promise.all([
        authFetch('/api/admin/allowlist'),
        authFetch('/api/admin/requests'),
      ]);
      if (allowResp.ok) {
        const data = (await allowResp.json()) as {
          entries: AdminAllowlistEntry[];
          companyName?: string;
        };
        setAllowlistEntries(data.entries);
        if (data.companyName) setCompanyName(data.companyName);
      }
      if (reqResp.ok) {
        const reqData = (await reqResp.json()) as { requests: AdminAccessRequest[] };
        setAccessRequests(reqData.requests);
      }
    } finally {
      setAllowlistLoading(false);
    }
  }, [canShowWorkspace, effectivePortal]);

  useEffect(() => {
    if (!canShowWorkspace) return;
    void loadClaims();
    if (effectivePortal === 'admin') {
      void loadAuditLogs();
      void loadAllowlist();
    } else {
      setAuditLogs([]);
      setAllowlistEntries([]);
      setAccessRequests([]);
    }
  }, [canShowWorkspace, effectivePortal, loadClaims, loadAuditLogs, loadAllowlist]);

  const selectedClaim = useMemo(
    () => claims.find((c) => c.id === selectedClaimId) ?? claims[0] ?? null,
    [claims, selectedClaimId],
  );

  const pendingCount = useMemo(
    () => claims.filter((c) => c.status === 'pending_review').length,
    [claims],
  );
  const highRiskCount = useMemo(
    () => claims.filter((c) => c.fraudTier === 'high').length,
    [claims],
  );
  const pendingAdminRequestsCount = useMemo(
    () => accessRequests.filter((r) => r.status === 'pending').length,
    [accessRequests],
  );

  const handleSignInAs = async (portal: UserRole) => {
    setPortalError(null);
    if (portal === 'customer' && user && session) {
      setDeniedAdminEmail(null);
      setActivePortal('customer');
      setActiveView('customer_claims');
      return;
    }

    pendingIntentRef.current = portal;
    setPortalLoading(true);
    try {
      await signInWithGoogle();
      // onAuthStateChanged will run verifyServerSession with pendingIntentRef.current.
      // If the same Google account was already signed in, Firebase may not re-emit,
      // so explicitly re-check when auth.currentUser is already present.
      if (auth.currentUser) {
        await verifyServerSession(portal);
      }
    } catch (err) {
      pendingIntentRef.current = null;
      setPortalLoading(false);
      setPortalError(
        err instanceof Error ? err.message : 'Google sign-in was cancelled or failed.',
      );
    }
  };

  const handleContinueAsCustomer = () => {
    setDeniedAdminEmail(null);
    setPortalError(null);
    setActivePortal('customer');
    setActiveView('customer_claims');
  };

  const handleSignOut = async () => {
    setDeniedAdminEmail(null);
    setPortalError(null);
    await logOut();
  };

  const handleSwitchPortal = (next: UserRole) => {
    if (next === 'admin' && !isActualAdmin) return;
    setActivePortal(next);
    setActiveView(next === 'admin' ? 'queue' : 'customer_claims');
  };

  const handleNavigate = (view: AppView) => {
    if (effectivePortal === 'customer' && view !== 'customer_claims' && view !== 'intake') {
      setActiveView('customer_claims');
      return;
    }
    setActiveView(view);
    if (view === 'analytics' && effectivePortal === 'admin') {
      void loadAuditLogs();
    }
    if (view === 'access' && effectivePortal === 'admin') {
      void loadAllowlist();
    }
  };

  const handleAnalyzePhoto = async (
    imageDataUrl: string,
  ): Promise<{ summary: string; detections: DamageDetection[] }> => {
    const resp = await authFetch('/api/claims/analyze', {
      method: 'POST',
      body: JSON.stringify({ imageDataUrl }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data.error || 'Vision analysis request failed.');
    }
    return data as { summary: string; detections: DamageDetection[] };
  };

  const handleSaveClaim = async (draft: ClaimDraftInput): Promise<ClaimRecord | null> => {
    const resp = await authFetch('/api/claims', {
      method: 'POST',
      body: JSON.stringify(draft),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data.error || 'Unable to save claim.');
    }
    const created = (data as { claim: ClaimRecord }).claim;
    setClaims((prev) => [created, ...prev]);
    setSelectedClaimId(created.id);
    if (effectivePortal === 'admin') {
      setActiveView('inspect');
      void loadAuditLogs();
    } else {
      setActiveView('customer_claims');
    }
    return created;
  };

  const handleSubmitDecision = async (payload: {
    claimId: number;
    status: ClaimStatus;
    laborTier: LaborTier;
    decisionAmount: number | null;
    notes: string;
    detectionSeverityOverrides: Array<{ id: number; severity: DamageSeverity }>;
  }): Promise<boolean> => {
    const resp = await authFetch(`/api/claims/${payload.claimId}/decision`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data.error || 'Unable to save reviewer decision.');
    }
    const updated = (data as { claim: ClaimRecord }).claim;
    setClaims((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    void loadAuditLogs();
    return true;
  };

  const handleSendNotification = async (payload: {
    claimId: number;
    channel: NotificationChannel;
    recipientEmail: string;
    recipientPhone: string;
    message: string;
  }): Promise<boolean> => {
    const resp = await authFetch(`/api/claims/${payload.claimId}/notify`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data.error || 'Unable to send status update to claimant.');
    }
    const updated = (data as { claim: ClaimRecord }).claim;
    setClaims((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    void loadAuditLogs();
    return true;
  };

  const handleAddAdmin = async (payload: {
    email: string;
    fullName: string;
    department: string;
  }) => {
    const resp = await authFetch('/api/admin/allowlist', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data.error || 'Unable to authorize admin email.');
    }
    await loadAllowlist();
  };

  const handleRevokeAdmin = async (id: number) => {
    const resp = await authFetch(`/api/admin/allowlist/${id}`, {
      method: 'DELETE',
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data.error || 'Unable to revoke admin access.');
    }
    await loadAllowlist();
  };

  const handleRequestAdminAccess = async (payload: {
    fullName: string;
    employeeId: string;
    department: string;
    requestNote: string;
  }) => {
    const resp = await authFetch('/api/admin/requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data.error || 'Unable to submit admin access request.');
    }
    const submitted = (data as { request: AdminAccessRequest }).request;
    setSession((prev) => (prev ? { ...prev, adminRequest: submitted } : prev));
  };

  const handleCheckApprovalStatus = async () => {
    await verifyServerSession('admin');
  };

  const handleReviewRequest = async (payload: {
    id: number;
    decision: 'approved' | 'rejected';
    reviewNote: string;
  }) => {
    const resp = await authFetch(`/api/admin/requests/${payload.id}/review`, {
      method: 'POST',
      body: JSON.stringify({
        decision: payload.decision,
        reviewNote: payload.reviewNote,
      }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      throw new Error(data.error || 'Unable to update admin access request.');
    }
    await loadAllowlist();
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#F8F9FB] text-[#0F172A] flex items-center justify-center">
        <div className="flex items-center gap-2.5 text-[14px] text-[#475569]">
          <Loader2 className="h-4 w-4 animate-spin text-[#1D4ED8]" />
          <span>Checking account session...</span>
        </div>
      </div>
    );
  }

  if (!canShowWorkspace) {
    return (
      <PortalSignInView
        loading={portalLoading}
        error={portalError}
        deniedEmail={deniedAdminEmail}
        deniedDisplayName={session?.displayName ?? user?.displayName ?? ''}
        adminRequest={session?.adminRequest ?? null}
        companyName={companyName}
        onSignInAs={handleSignInAs}
        onRequestAdminAccess={handleRequestAdminAccess}
        onCheckApprovalStatus={handleCheckApprovalStatus}
        onContinueAsCustomer={handleContinueAsCustomer}
        onSignOut={handleSignOut}
      />
    );
  }

  return (
    <div className="min-h-screen flex bg-[#F8F9FB] text-[#0F172A]">
      <Sidebar
        activeView={activeView}
        portalRole={effectivePortal}
        isActualAdmin={isActualAdmin}
        onNavigate={handleNavigate}
        onSwitchPortal={handleSwitchPortal}
        pendingCount={pendingCount}
        highRiskCount={highRiskCount}
        customerClaimCount={claims.length}
        pendingAdminRequestsCount={pendingAdminRequestsCount}
        user={user}
        onSignIn={() => handleSignInAs(effectivePortal)}
        onSignOut={handleSignOut}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <TopBar
          activeView={activeView}
          portalRole={effectivePortal}
          selectedClaimNumber={selectedClaim?.claimNumber}
          onOpenMobileMenu={() => setMobileMenuOpen(true)}
          onNewClaim={() => setActiveView('intake')}
          onNavigateQueue={() =>
            setActiveView(effectivePortal === 'admin' ? 'queue' : 'customer_claims')
          }
        />

        <main className="flex-1">
          {effectivePortal === 'customer' ? (
            <>
              {activeView === 'intake' ? (
                <NewClaimView
                  portalRole="customer"
                  defaultEmail={session?.email ?? ''}
                  onAnalyzePhoto={handleAnalyzePhoto}
                  onSaveClaim={handleSaveClaim}
                  onCancel={() => setActiveView('customer_claims')}
                />
              ) : (
                <CustomerPortalView
                  claims={claims}
                  userEmail={session?.email ?? user?.email ?? ''}
                  loading={claimsLoading}
                  error={claimsError}
                  onSubmitNewClaim={() => setActiveView('intake')}
                  onRetry={loadClaims}
                />
              )}
            </>
          ) : (
            <>
              {activeView === 'queue' && (
                <ClaimsQueueView
                  claims={claims}
                  loading={claimsLoading}
                  error={claimsError}
                  onSelectClaim={(claim) => {
                    setSelectedClaimId(claim.id);
                    setActiveView('inspect');
                  }}
                  onNewClaim={() => setActiveView('intake')}
                  onRetry={loadClaims}
                />
              )}

              {activeView === 'inspect' &&
                (selectedClaim ? (
                  <InspectionWorkbench
                    claim={selectedClaim}
                    onBack={() => setActiveView('queue')}
                    onSubmitDecision={handleSubmitDecision}
                    onSendNotification={handleSendNotification}
                  />
                ) : (
                  <div className="max-w-lg mx-auto px-6 py-20 text-center space-y-3">
                    <p className="text-[16px] font-semibold text-[#0F172A]">
                      {claimsLoading ? 'Loading inspection workspace...' : 'No claim selected'}
                    </p>
                    {!claimsLoading && (
                      <button
                        type="button"
                        onClick={() => setActiveView('queue')}
                        className="px-4 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF]"
                      >
                        Return to Claims Queue
                      </button>
                    )}
                  </div>
                ))}

              {activeView === 'intake' && (
                <NewClaimView
                  portalRole="admin"
                  defaultEmail=""
                  onAnalyzePhoto={handleAnalyzePhoto}
                  onSaveClaim={handleSaveClaim}
                  onCancel={() => setActiveView('queue')}
                />
              )}

              {activeView === 'analytics' && (
                <AnalyticsView logs={auditLogs} loading={auditLoading} />
              )}

              {activeView === 'access' && (
                <AdminAccessView
                  entries={allowlistEntries}
                  requests={accessRequests}
                  currentUserEmail={session?.email ?? ''}
                  companyName={companyName}
                  loading={allowlistLoading}
                  onAddAdmin={handleAddAdmin}
                  onRevokeAdmin={handleRevokeAdmin}
                  onReviewRequest={handleReviewRequest}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
