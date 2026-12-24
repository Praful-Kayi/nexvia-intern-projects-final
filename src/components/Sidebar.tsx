import {
  ClipboardList,
  FilePlus2,
  KeyRound,
  LogIn,
  LogOut,
  Menu,
  ScanSearch,
  ShieldCheck,
  UserCircle2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { UserRole } from '../utils/types';

export type AppView = 'queue' | 'inspect' | 'intake' | 'analytics' | 'access' | 'customer_claims';

interface SidebarProps {
  activeView: AppView;
  portalRole: UserRole;
  isActualAdmin: boolean;
  onNavigate: (view: AppView) => void;
  onSwitchPortal?: (next: UserRole) => void;
  pendingCount: number;
  highRiskCount: number;
  customerClaimCount: number;
  pendingAdminRequestsCount?: number;
  user: User | null;
  onSignIn: () => void;
  onSignOut: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const ADMIN_NAV_ITEMS: Array<{
  id: AppView;
  label: string;
  icon: typeof ClipboardList;
}> = [
  { id: 'queue', label: 'Claims Queue', icon: ClipboardList },
  { id: 'inspect', label: 'Inspection View', icon: ScanSearch },
  { id: 'intake', label: 'New Claim', icon: FilePlus2 },
  { id: 'analytics', label: 'Models & Audit', icon: ShieldCheck },
  { id: 'access', label: 'Admin Access', icon: KeyRound },
];

const CUSTOMER_NAV_ITEMS: Array<{
  id: AppView;
  label: string;
  icon: typeof ClipboardList;
}> = [
  { id: 'customer_claims', label: 'My Claims', icon: UserCircle2 },
  { id: 'intake', label: 'Submit Claim', icon: FilePlus2 },
];

export function Sidebar({
  activeView,
  portalRole,
  isActualAdmin,
  onNavigate,
  onSwitchPortal,
  pendingCount,
  highRiskCount,
  customerClaimCount,
  pendingAdminRequestsCount = 0,
  user,
  onSignIn,
  onSignOut,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const navItems = portalRole === 'admin' ? ADMIN_NAV_ITEMS : CUSTOMER_NAV_ITEMS;

  const sidebarBody = (
    <div className="flex h-full flex-col bg-white border-r border-[#E2E6EC]">
      <div className="flex h-16 items-center justify-between px-5 border-b border-[#E2E6EC]">
        <button
          type="button"
          onClick={() => {
            onNavigate(portalRole === 'admin' ? 'queue' : 'customer_claims');
            onCloseMobile();
          }}
          className="text-left font-display text-[17px] font-bold tracking-tight text-[#0F172A] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] rounded"
        >
          InsureClaim Vision
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation menu"
          className="lg:hidden p-1.5 rounded-md text-[#475569] hover:bg-[#F1F5F9] min-w-[40px] min-h-[40px] flex items-center justify-center"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav aria-label="Primary navigation" className="flex-1 px-3 py-5 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigate(item.id);
                onCloseMobile();
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-md text-[14px] font-medium transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] min-h-[40px] ${
                isActive
                  ? 'bg-[#EFF6FF] text-[#1D4ED8]'
                  : 'text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="h-[18px] w-[18px] shrink-0" strokeWidth={isActive ? 2.2 : 1.75} />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'queue' && pendingCount > 0 && (
                <span className="font-mono text-[12px] tabular-nums text-[#64748B]">
                  {pendingCount}
                </span>
              )}
              {item.id === 'customer_claims' && customerClaimCount > 0 && (
                <span className="font-mono text-[12px] tabular-nums text-[#64748B]">
                  {customerClaimCount}
                </span>
              )}
              {item.id === 'analytics' && highRiskCount > 0 && (
                <span className="font-mono text-[12px] tabular-nums text-[#B91C1C]">
                  {highRiskCount}
                </span>
              )}
              {item.id === 'access' && pendingAdminRequestsCount > 0 && (
                <span className="font-mono text-[12px] tabular-nums text-[#B45309] font-semibold">
                  {pendingAdminRequestsCount}
                </span>
              )}
            </button>
          );
        })}

        {portalRole === 'admin' && (
          <div className="pt-6 mt-6 border-t border-[#E2E6EC] px-3">
            <p className="text-[12px] font-medium text-[#64748B] mb-2">
              Active Queue Summary
            </p>
            <dl className="space-y-1.5 text-[13px]">
              <div className="flex items-center justify-between">
                <dt className="text-[#475569]">Awaiting review</dt>
                <dd className="font-mono tabular-nums text-[#0F172A] font-medium">
                  {pendingCount}
                </dd>
              </div>
              <div className="flex items-center justify-between">
                <dt className="text-[#475569]">Likely fraud</dt>
                <dd className="font-mono tabular-nums text-[#B91C1C] font-medium">
                  {highRiskCount}
                </dd>
              </div>
            </dl>
          </div>
        )}
      </nav>

      <div className="p-4 border-t border-[#E2E6EC]">
        {user ? (
          <div className="space-y-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1D4ED8]">
                {portalRole === 'admin' ? 'Company Admin' : 'Customer'}
              </p>
              <p className="text-[13px] font-semibold text-[#0F172A] truncate">
                {user.displayName || (portalRole === 'admin' ? 'Company Admin' : 'Customer')}
              </p>
              <p className="text-[12px] text-[#64748B] truncate">
                {user.email}
              </p>
            </div>
            {isActualAdmin && onSwitchPortal && (
              <button
                type="button"
                onClick={() => {
                  onSwitchPortal(portalRole === 'admin' ? 'customer' : 'admin');
                  onCloseMobile();
                }}
                className="w-full px-3 py-2 text-[12.5px] font-medium text-[#1D4ED8] bg-[#EFF6FF] rounded-md hover:bg-[#DBEAFE] transition-colors whitespace-nowrap min-h-[38px]"
              >
                {portalRole === 'admin' ? 'Preview Customer Portal' : 'Switch to Admin Portal'}
              </button>
            )}
            <button
              type="button"
              onClick={onSignOut}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-[13px] font-medium text-[#334155] border border-[#CBD5E1] rounded-md hover:bg-[#F8FAFC] transition-colors whitespace-nowrap min-h-[40px]"
            >
              <LogOut className="h-4 w-4 shrink-0" />
              <span>Sign Out</span>
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            <p className="text-[12px] text-[#64748B] leading-snug">
              Sign in as Customer or Company Admin.
            </p>
            <button
              type="button"
              onClick={onSignIn}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] transition-colors whitespace-nowrap min-h-[40px]"
            >
              <LogIn className="h-4 w-4 shrink-0" />
              <span>Sign In</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block lg:w-[248px] lg:shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {sidebarBody}
      </aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-[#0F172A]/40"
            aria-hidden="true"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 w-[264px] max-w-[82vw] h-full shadow-xl">
            {sidebarBody}
          </aside>
        </div>
      )}
    </>
  );
}

export function MobileMenuTrigger({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Open navigation menu"
      className="lg:hidden p-2 -ml-2 rounded-md text-[#334155] hover:bg-[#F1F5F9] min-w-[44px] min-h-[44px] flex items-center justify-center shrink-0"
    >
      <Menu className="h-5 w-5" />
    </button>
  );
}
