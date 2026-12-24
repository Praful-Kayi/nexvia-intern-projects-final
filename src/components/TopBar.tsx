import { FilePlus2 } from 'lucide-react';
import { MobileMenuTrigger, type AppView } from './Sidebar';
import type { UserRole } from '../utils/types';

interface TopBarProps {
  activeView: AppView;
  portalRole: UserRole;
  selectedClaimNumber?: string;
  onOpenMobileMenu: () => void;
  onNewClaim: () => void;
  onNavigateQueue: () => void;
}

export function TopBar({
  activeView,
  portalRole,
  selectedClaimNumber,
  onOpenMobileMenu,
  onNewClaim,
  onNavigateQueue,
}: TopBarProps) {
  const pageTitle =
    activeView === 'queue'
      ? 'Claims Queue'
      : activeView === 'inspect'
        ? selectedClaimNumber || 'Inspection'
        : activeView === 'intake'
          ? portalRole === 'admin'
            ? 'New Claim Intake'
            : 'Submit Claim'
          : activeView === 'access'
            ? 'Admin Access'
            : activeView === 'customer_claims'
              ? 'My Claims'
              : 'Models & Audit Log';

  return (
    <header className="sticky top-0 z-30 h-16 bg-white border-b border-[#E2E6EC] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
      <div className="flex items-center gap-2 min-w-0">
        <MobileMenuTrigger onClick={onOpenMobileMenu} />
        <nav aria-label="Breadcrumb" className="flex items-center gap-2 text-[14px] min-w-0">
          <button
            type="button"
            onClick={onNavigateQueue}
            className="text-[#64748B] hover:text-[#0F172A] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1D4ED8] rounded"
          >
            {portalRole === 'admin' ? 'Admin Portal' : 'Customer Portal'}
          </button>
          <span className="text-[#CBD5E1] shrink-0" aria-hidden="true">
            /
          </span>
          <span className="font-display font-semibold text-[#0F172A] truncate">
            {pageTitle}
          </span>
        </nav>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        {activeView !== 'intake' && (
          <button
            type="button"
            onClick={onNewClaim}
            className="inline-flex items-center gap-2 px-4 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] transition-colors whitespace-nowrap shrink-0 min-h-[40px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#1D4ED8]"
          >
            <FilePlus2 className="h-4 w-4 shrink-0" />
            <span>{portalRole === 'admin' ? 'New Claim' : 'Submit Claim'}</span>
          </button>
        )}
      </div>
    </header>
  );
}
