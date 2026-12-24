import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Building2,
  Car,
  CheckCircle2,
  Clock,
  Loader2,
  LogOut,
  RefreshCw,
  Send,
  ShieldCheck,
  User,
} from 'lucide-react';
import { formatAdminRequestStatusLabel } from '../utils/domainLogic';
import type { AdminAccessRequest, UserRole } from '../utils/types';

interface PortalSignInViewProps {
  loading: boolean;
  error: string | null;
  deniedEmail: string | null;
  deniedDisplayName?: string;
  adminRequest?: AdminAccessRequest | null;
  companyName: string;
  onSignInAs: (portal: UserRole) => void;
  onRequestAdminAccess: (payload: {
    fullName: string;
    employeeId: string;
    department: string;
    requestNote: string;
  }) => Promise<void>;
  onCheckApprovalStatus: () => Promise<void>;
  onContinueAsCustomer: () => void;
  onSignOut: () => void;
}

export function PortalSignInView({
  loading,
  error,
  deniedEmail,
  deniedDisplayName = '',
  adminRequest,
  companyName,
  onSignInAs,
  onRequestAdminAccess,
  onCheckApprovalStatus,
  onContinueAsCustomer,
  onSignOut,
}: PortalSignInViewProps) {
  const [fullName, setFullName] = useState(deniedDisplayName);
  const [employeeId, setEmployeeId] = useState('');
  const [department, setDepartment] = useState('Motor Claims');
  const [requestNote, setRequestNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [requestSuccess, setRequestSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (adminRequest) {
      setFullName(adminRequest.fullName || deniedDisplayName);
      setEmployeeId(adminRequest.employeeId || '');
      setDepartment(adminRequest.department || 'Motor Claims');
      setRequestNote(adminRequest.requestNote || '');
    } else if (deniedDisplayName) {
      setFullName((prev) => prev || deniedDisplayName);
    }
  }, [adminRequest, deniedDisplayName]);

  const handleSubmitRequest = async (e: FormEvent) => {
    e.preventDefault();
    setRequestError(null);
    setRequestSuccess(null);
    setSubmitting(true);
    try {
      await onRequestAdminAccess({
        fullName,
        employeeId,
        department,
        requestNote,
      });
      setRequestSuccess(
        `Your request has been sent to ${companyName}. Admin access stays locked until accepted.`,
      );
    } catch (err) {
      setRequestError(err instanceof Error ? err.message : 'Unable to submit request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCheckStatus = async () => {
    setRequestError(null);
    setChecking(true);
    try {
      await onCheckApprovalStatus();
    } catch (err) {
      setRequestError(err instanceof Error ? err.message : 'Unable to refresh approval status.');
    } finally {
      setChecking(false);
    }
  };

  const isPending = adminRequest?.status === 'pending';
  const isRejected = adminRequest?.status === 'rejected';

  return (
    <div className="min-h-screen bg-[#F8F9FB] text-[#0F172A] flex flex-col">
      <header className="h-16 bg-white border-b border-[#E2E6EC] px-6 lg:px-10 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="h-5 w-5 text-[#1D4ED8]" strokeWidth={2.2} />
          <span className="font-display text-[17px] font-bold tracking-tight text-[#0F172A]">
            InsureClaim Vision
          </span>
        </div>
        <span className="text-[12px] text-[#64748B] font-medium hidden sm:inline">
          {companyName}
        </span>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-12">
        <div className="w-full max-w-[920px] space-y-8">
          <div className="space-y-2 max-w-2xl">
            <h1 className="font-display text-[26px] sm:text-[34px] font-bold tracking-tight text-[#0F172A] leading-tight">
              Motor Claims Portal{' '}
              <span className="whitespace-nowrap">Sign-In</span>
            </h1>
            <p className="text-[15px] text-[#475569] leading-relaxed">
              Choose whether to sign in as a Customer to submit and track your motor claim, or as an Admin approved by {companyName}.
            </p>
          </div>

          {deniedEmail && (
            <section
              aria-live="polite"
              className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden"
            >
              <div
                className={`p-5 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                  isPending
                    ? 'bg-[#FFFBEB] border-[#FDE68A]'
                    : 'bg-[#FEF2F2] border-[#FECACA]'
                }`}
              >
                <div className="flex items-start gap-3">
                  {isPending ? (
                    <Clock className="h-5 w-5 text-[#B45309] shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="h-5 w-5 text-[#B91C1C] shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1">
                    <h2
                      className={`text-[15px] font-semibold ${
                        isPending ? 'text-[#92400E]' : 'text-[#991B1B]'
                      }`}
                    >
                      {isPending
                        ? 'Pending Insurance Company Approval'
                        : isRejected
                          ? 'Admin Access Request Declined'
                          : 'Insurance Company Approval Required'}
                    </h2>
                    <p
                      className={`text-[13px] leading-relaxed ${
                        isPending ? 'text-[#78350F]' : 'text-[#7F1D1D]'
                      }`}
                    >
                      <span className="font-mono font-medium">{deniedEmail}</span>{' '}
                      {isPending
                        ? `has requested Admin access. You will receive Admin access immediately after ${companyName} accepts your request.`
                        : isRejected
                          ? `was declined for Admin access by ${companyName}.${adminRequest?.reviewNote ? ` Note: ${adminRequest.reviewNote}` : ''}`
                          : `is not yet approved for Admin access. Submit a request below so ${companyName} can review and accept your account.`}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={onContinueAsCustomer}
                    className="px-4 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] whitespace-nowrap min-h-[40px]"
                  >
                    Continue as Customer
                  </button>
                  <button
                    type="button"
                    onClick={onSignOut}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-[13px] font-medium text-[#334155] bg-white border border-[#CBD5E1] rounded-md hover:bg-[#F8FAFC] whitespace-nowrap min-h-[40px]"
                  >
                    <LogOut className="h-4 w-4" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>

              <div className="p-6 space-y-4">
                {requestError && (
                  <p role="alert" className="text-[12.5px] text-[#B91C1C] bg-[#FEF2F2] rounded-md px-3 py-2">
                    {requestError}
                  </p>
                )}
                {requestSuccess && (
                  <p role="status" className="text-[12.5px] text-[#15803D] bg-[#F0FDF4] rounded-md px-3 py-2 flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    <span>{requestSuccess}</span>
                  </p>
                )}

                {isPending ? (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <dl className="grid grid-cols-1 sm:grid-cols-3 gap-x-6 gap-y-2 text-[13px]">
                      <div>
                        <dt className="text-[12px] text-[#64748B]">Applicant</dt>
                        <dd className="font-medium text-[#0F172A]">{adminRequest.fullName}</dd>
                      </div>
                      <div>
                        <dt className="text-[12px] text-[#64748B]">Department</dt>
                        <dd className="font-medium text-[#0F172A]">
                          {adminRequest.department}
                          {adminRequest.employeeId ? ` · ${adminRequest.employeeId}` : ''}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[12px] text-[#64748B]">Status</dt>
                        <dd className="font-semibold text-[#B45309]">
                          {formatAdminRequestStatusLabel(adminRequest.status)}
                        </dd>
                      </div>
                    </dl>
                    <button
                      type="button"
                      disabled={checking}
                      onClick={handleCheckStatus}
                      className="inline-flex items-center justify-center gap-2 px-4 py-2 text-[13px] font-medium text-[#0F172A] border border-[#CBD5E1] rounded-md hover:bg-[#F8FAFC] disabled:opacity-50 whitespace-nowrap min-h-[40px]"
                    >
                      <RefreshCw className={`h-4 w-4 ${checking ? 'animate-spin' : ''}`} />
                      <span>{checking ? 'Checking...' : 'Check Approval Status'}</span>
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleSubmitRequest} className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="font-display text-[15px] font-semibold text-[#0F172A]">
                        {isRejected ? 'Submit Updated Admin Request' : 'Request Admin Access'}
                      </h3>
                      <span className="text-[12px] text-[#64748B]">
                        Reviewed by {companyName}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5 text-[13px]">
                      <div>
                        <label htmlFor="req-name" className="block font-medium text-[#334155] mb-1">
                          Full Name
                        </label>
                        <input
                          id="req-name"
                          type="text"
                          required
                          placeholder="Your full name"
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                        />
                      </div>
                      <div>
                        <label htmlFor="req-emp-id" className="block font-medium text-[#334155] mb-1">
                          Employee ID (Optional)
                        </label>
                        <input
                          id="req-emp-id"
                          type="text"
                          placeholder="e.g. INS-2041"
                          value={employeeId}
                          onChange={(e) => setEmployeeId(e.target.value)}
                          className="w-full h-10 px-3 font-mono bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                        />
                      </div>
                      <div>
                        <label htmlFor="req-dept" className="block font-medium text-[#334155] mb-1">
                          Department
                        </label>
                        <input
                          id="req-dept"
                          type="text"
                          value={department}
                          onChange={(e) => setDepartment(e.target.value)}
                          className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                        />
                      </div>
                    </div>

                    <div className="text-[13px]">
                      <label htmlFor="req-note" className="block font-medium text-[#334155] mb-1">
                        Role / Reason for Admin Access (Optional)
                      </label>
                      <input
                        id="req-note"
                        type="text"
                        maxLength={500}
                        placeholder="e.g. Claims surveyor assigned to Pune motor claims desk"
                        value={requestNote}
                        onChange={(e) => setRequestNote(e.target.value)}
                        className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                      />
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <button
                        type="submit"
                        disabled={submitting}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-[13px] font-medium text-white bg-[#0F172A] rounded-md hover:bg-[#1E293B] disabled:opacity-50 min-h-[40px]"
                      >
                        {submitting ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            <span>Sending Request...</span>
                          </>
                        ) : (
                          <>
                            <Send className="h-4 w-4" />
                            <span>Request Admin Approval</span>
                          </>
                        )}
                      </button>
                      <span className="text-[12px] text-[#64748B]">
                        You will stay on Customer permissions until {companyName} accepts your request.
                      </span>
                    </div>
                  </form>
                )}
              </div>
            </section>
          )}

          {error && !deniedEmail && (
            <div
              role="alert"
              className="text-[13px] text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-4 py-3"
            >
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch">
            {/* Customer Portal Card */}
            <section className="bg-white border border-[#E2E6EC] rounded-lg p-7 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div className="w-11 h-11 rounded-md bg-[#EFF6FF] text-[#1D4ED8] flex items-center justify-center">
                  <User className="h-5 w-5" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="font-display text-[20px] font-bold text-[#0F172A]">
                    Customer Portal
                  </h2>
                  <p className="text-[14px] text-[#475569] leading-relaxed">
                    Submit a new motor claim with vehicle damage photos, inspect the estimated repair cost in INR, and receive status updates from the reviewer.
                  </p>
                </div>
                <ul className="space-y-2 pt-2 border-t border-[#F1F5F9] text-[13px] text-[#334155]">
                  <li className="flex items-center gap-2">
                    <Car className="h-4 w-4 text-[#1D4ED8] shrink-0" />
                    <span>Upload vehicle damage photos for assessment</span>
                  </li>
                  <li className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4 text-[#1D4ED8] shrink-0" />
                    <span>Track only your own claim status and updates</span>
                  </li>
                </ul>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={() => onSignInAs('customer')}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-[14px] font-semibold text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] disabled:opacity-50 transition-colors min-h-[46px]"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Verifying...</span>
                  </>
                ) : (
                  <span>Sign in as Customer</span>
                )}
              </button>
            </section>

            {/* Admin Portal Card */}
            <section className="bg-white border border-[#E2E6EC] rounded-lg p-7 flex flex-col justify-between gap-6">
              <div className="space-y-4">
                <div className="w-11 h-11 rounded-md bg-[#F1F5F9] text-[#0F172A] flex items-center justify-center">
                  <Building2 className="h-5 w-5" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="font-display text-[20px] font-bold text-[#0F172A]">
                    Admin Portal
                  </h2>
                  <p className="text-[14px] text-[#475569] leading-relaxed">
                    Admin logins must be accepted by {companyName} before access is granted. Once accepted, review claims, adjust INR payouts, and notify claimants.
                  </p>
                </div>
                <div className="pt-2 border-t border-[#F1F5F9] text-[12.5px] text-[#475569] leading-relaxed">
                  New reviewers can sign in to submit an approval request. Admin access stays locked until the insurance company accepts the request.
                </div>
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={() => onSignInAs('admin')}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-[14px] font-semibold text-white bg-[#0F172A] rounded-md hover:bg-[#1E293B] disabled:opacity-50 transition-colors min-h-[46px]"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Verifying...</span>
                  </>
                ) : (
                  <span>Sign in as Admin</span>
                )}
              </button>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
