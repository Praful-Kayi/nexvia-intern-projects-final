import { useState, type FormEvent } from 'react';
import { Check, Clock, ShieldCheck, Trash2, UserPlus, X } from 'lucide-react';
import { formatAdminRequestStatusLabel } from '../utils/domainLogic';
import type { AdminAccessRequest, AdminAllowlistEntry } from '../utils/types';

interface AdminAccessViewProps {
  entries: AdminAllowlistEntry[];
  requests: AdminAccessRequest[];
  currentUserEmail: string;
  companyName: string;
  loading: boolean;
  onAddAdmin: (payload: {
    email: string;
    fullName: string;
    department: string;
  }) => Promise<void>;
  onRevokeAdmin: (id: number) => Promise<void>;
  onReviewRequest: (payload: {
    id: number;
    decision: 'approved' | 'rejected';
    reviewNote: string;
  }) => Promise<void>;
}

export function AdminAccessView({
  entries,
  requests,
  currentUserEmail,
  companyName,
  loading,
  onAddAdmin,
  onRevokeAdmin,
  onReviewRequest,
}: AdminAccessViewProps) {
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [department, setDepartment] = useState('Motor Claims');
  const [submitting, setSubmitting] = useState(false);
  const [reviewingId, setReviewingId] = useState<number | null>(null);
  const [reviewNotes, setReviewNotes] = useState<Record<number, string>>({});
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const pendingCount = requests.filter((r) => r.status === 'pending').length;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setSubmitting(true);
    try {
      await onAddAdmin({ email, fullName, department });
      setSuccessMsg(`Authorized ${email.trim().toLowerCase()} for Admin access.`);
      setEmail('');
      setFullName('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to authorize email.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRevoke = async (entry: AdminAllowlistEntry) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await onRevokeAdmin(entry.id);
      setSuccessMsg(`Revoked Admin access for ${entry.email}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to revoke Admin access.');
    }
  };

  const handleReview = async (reqItem: AdminAccessRequest, decision: 'approved' | 'rejected') => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setReviewingId(reqItem.id);
    try {
      await onReviewRequest({
        id: reqItem.id,
        decision,
        reviewNote: reviewNotes[reqItem.id] ?? '',
      });
      setSuccessMsg(
        decision === 'approved'
          ? `Accepted ${reqItem.email}. They now have Admin access on their next sign-in or status refresh.`
          : `Declined Admin request for ${reqItem.email}. They remain on Customer permissions.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update admin request.');
    } finally {
      setReviewingId(null);
    }
  };

  return (
    <div className="max-w-[1120px] mx-auto px-4 sm:px-6 lg:px-8 py-7 space-y-6">
      <div>
        <h1 className="font-display text-[26px] sm:text-[28px] font-bold tracking-tight text-[#0F172A]">
          Company Admin Access
        </h1>
        <p className="mt-1 text-[14px] text-[#475569] max-w-2xl">
          Accept or decline incoming Admin login requests, or directly pre-authorize approved {companyName} emails. No applicant gets Admin access until accepted here.
        </p>
      </div>

      {errorMsg && (
        <p role="alert" className="text-[13px] text-[#B91C1C] bg-[#FEF2F2] border border-[#FECACA] rounded-md px-4 py-3">
          {errorMsg}
        </p>
      )}
      {successMsg && (
        <p role="status" className="text-[13px] text-[#15803D] bg-[#F0FDF4] border border-[#BBF7D0] rounded-md px-4 py-3">
          {successMsg}
        </p>
      )}

      {/* Pending / Submitted Admin Login Requests */}
      <section className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E6EC] flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-[16px] font-semibold text-[#0F172A] flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#B45309]" />
              <span>Admin Login Approval Requests</span>
            </h2>
            <p className="text-[12px] text-[#64748B]">
              Reviewers who attempt Admin sign-in appear here until accepted or declined by {companyName}.
            </p>
          </div>
          <span className="font-mono text-[12.5px] font-semibold tabular-nums text-[#0F172A]">
            {pendingCount} pending
          </span>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-8 text-[13px] text-[#64748B]">Loading access requests...</div>
          ) : requests.length === 0 ? (
            <div className="p-8 text-[13px] text-[#64748B]">
              No Admin login requests submitted yet. When someone signs in and requests Admin access, it will appear here for approval.
            </div>
          ) : (
            <table className="w-full text-left border-collapse min-w-[760px] text-[13px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E6EC] text-[12px] font-medium text-[#64748B]">
                  <th className="py-2.5 pl-5 pr-3">Applicant</th>
                  <th className="py-2.5 px-3">Department / ID</th>
                  <th className="py-2.5 px-3">Request Note</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 pl-3 pr-5 text-right">Company Decision</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {requests.map((reqItem) => {
                  const isBusy = reviewingId === reqItem.id;
                  const statusClass =
                    reqItem.status === 'approved'
                      ? 'text-[#15803D]'
                      : reqItem.status === 'rejected'
                        ? 'text-[#B91C1C]'
                        : 'text-[#B45309]';
                  return (
                    <tr key={reqItem.id} className="hover:bg-[#F8FAFC] align-top">
                      <td className="py-3.5 pl-5 pr-3">
                        <p className="font-semibold text-[#0F172A]">{reqItem.fullName}</p>
                        <p className="font-mono text-[12px] text-[#475569]">{reqItem.email}</p>
                      </td>
                      <td className="py-3.5 px-3">
                        <p className="font-medium text-[#0F172A]">{reqItem.department}</p>
                        <p className="font-mono text-[12px] text-[#64748B]">
                          {reqItem.employeeId || 'No employee ID'}
                        </p>
                      </td>
                      <td className="py-3.5 px-3 max-w-[240px]">
                        <p className="text-[#334155] leading-snug">
                          {reqItem.requestNote || 'No note provided.'}
                        </p>
                        <p className="mt-1 font-mono text-[11px] text-[#64748B] tabular-nums">
                          {new Date(reqItem.updatedAt).toLocaleString('en-IN')}
                        </p>
                      </td>
                      <td className="py-3.5 px-3 font-medium">
                        <p className={statusClass}>
                          {formatAdminRequestStatusLabel(reqItem.status)}
                        </p>
                        {reqItem.reviewedBy && (
                          <p className="mt-0.5 text-[11px] font-mono text-[#64748B]">
                            by {reqItem.reviewedBy}
                          </p>
                        )}
                      </td>
                      <td className="py-3.5 pl-3 pr-5 text-right">
                        {reqItem.status === 'pending' || reqItem.status === 'rejected' ? (
                          <div className="flex flex-col items-end gap-2">
                            <input
                              type="text"
                              placeholder="Optional note..."
                              value={reviewNotes[reqItem.id] ?? ''}
                              onChange={(e) =>
                                setReviewNotes((prev) => ({ ...prev, [reqItem.id]: e.target.value }))
                              }
                              className="w-48 h-8 px-2.5 text-[12px] bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                            />
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleReview(reqItem, 'approved')}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-[12.5px] font-medium text-white bg-[#15803D] rounded-md hover:bg-[#166534] disabled:opacity-50 min-h-[34px]"
                              >
                                <Check className="h-3.5 w-3.5" />
                                <span>Accept</span>
                              </button>
                              {reqItem.status === 'pending' && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleReview(reqItem, 'rejected')}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 text-[12.5px] font-medium text-[#B91C1C] border border-[#FCA5A5] rounded-md hover:bg-[#FEF2F2] disabled:opacity-50 min-h-[34px]"
                                >
                                  <X className="h-3.5 w-3.5" />
                                  <span>Reject</span>
                                </button>
                              )}
                            </div>
                          </div>
                        ) : (
                          <span className="text-[12px] text-[#15803D] font-medium">
                            Granted
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>

      {/* Pre-authorize an Admin Email Directly */}
      <section className="bg-white border border-[#E2E6EC] rounded-lg p-6">
        <h2 className="font-display text-[16px] font-semibold text-[#0F172A] mb-4 flex items-center gap-2">
          <UserPlus className="h-4 w-4 text-[#1D4ED8]" />
          <span>Pre-Authorize New Admin Email</span>
        </h2>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5 text-[13px]">
            <div>
              <label htmlFor="allow-email" className="block font-medium text-[#334155] mb-1">
                Company Email
              </label>
              <input
                id="allow-email"
                type="email"
                required
                placeholder="reviewer@insurancecompany.in"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
            <div>
              <label htmlFor="allow-name" className="block font-medium text-[#334155] mb-1">
                Full Name
              </label>
              <input
                id="allow-name"
                type="text"
                placeholder="e.g. Rajesh Verma"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
            <div>
              <label htmlFor="allow-dept" className="block font-medium text-[#334155] mb-1">
                Department
              </label>
              <input
                id="allow-dept"
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="w-full h-10 px-3 bg-white border border-[#CBD5E1] rounded-md focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-[13px] font-medium text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] disabled:opacity-50 min-h-[40px]"
          >
            <ShieldCheck className="h-4 w-4" />
            <span>{submitting ? 'Authorizing...' : 'Grant Admin Access'}</span>
          </button>
        </form>
      </section>

      {/* Active & Revoked Admins Table */}
      <section className="bg-white border border-[#E2E6EC] rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E2E6EC]">
          <h2 className="font-display text-[16px] font-semibold text-[#0F172A]">
            Authorized Insurance Company Accounts
          </h2>
          <p className="text-[12px] text-[#64748B]">
            Revoked accounts immediately lose Admin access and drop to Customer permissions.
          </p>
        </div>

        <div className="overflow-x-auto">
          {loading ? (
            <div className="p-8 text-[13px] text-[#64748B]">Loading authorized accounts...</div>
          ) : entries.length === 0 ? (
            <div className="p-8 text-[13px] text-[#64748B]">No authorized admin emails found.</div>
          ) : (
            <table className="w-full text-left border-collapse min-w-[700px] text-[13px]">
              <thead>
                <tr className="bg-[#F8FAFC] border-b border-[#E2E6EC] text-[12px] font-medium text-[#64748B]">
                  <th className="py-2.5 pl-5 pr-3">Authorized Email</th>
                  <th className="py-2.5 px-3">Name & Department</th>
                  <th className="py-2.5 px-3">Approved By</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 pl-3 pr-5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F1F5F9]">
                {entries.map((entry) => {
                  const isSelf = entry.email.toLowerCase() === currentUserEmail.toLowerCase();
                  return (
                    <tr key={entry.id} className="hover:bg-[#F8FAFC]">
                      <td className="py-3 pl-5 pr-3 font-mono text-[13px] font-medium text-[#0F172A]">
                        {entry.email}
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-medium text-[#0F172A]">{entry.fullName}</p>
                        <p className="text-[12px] text-[#64748B]">{entry.department}</p>
                      </td>
                      <td className="py-3 px-3 text-[#475569] font-mono text-[12px]">
                        {entry.grantedBy}
                      </td>
                      <td className="py-3 px-3 font-medium">
                        <span className={entry.isActive ? 'text-[#15803D]' : 'text-[#64748B]'}>
                          {entry.isActive ? 'Active Admin' : 'Revoked'}
                        </span>
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right">
                        {entry.isActive && !isSelf ? (
                          <button
                            type="button"
                            onClick={() => handleRevoke(entry)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[12.5px] font-medium text-[#B91C1C] border border-[#FCA5A5] rounded-md hover:bg-[#FEF2F2] min-h-[34px]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Revoke</span>
                          </button>
                        ) : (
                          <span className="text-[12px] text-[#64748B]">
                            {isSelf ? 'Current session' : '—'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
