import { useEffect, useRef } from 'react';
import { LogIn, X } from 'lucide-react';

interface AuthPromptModalProps {
  open: boolean;
  reason: string;
  onSignIn: () => void;
  onClose: () => void;
}

export function AuthPromptModal({ open, reason, onSignIn, onClose }: AuthPromptModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  if (!open) return null;

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby="auth-modal-title"
      className="fixed inset-0 m-auto max-w-md w-[92vw] rounded-lg border border-[#E2E6EC] bg-white p-6 shadow-xl backdrop:bg-[#0F172A]/40"
    >
      <div className="flex items-start justify-between gap-4">
        <h2
          id="auth-modal-title"
          className="font-display text-[18px] font-bold text-[#0F172A]"
        >
          Adjuster Sign-In Required
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close sign-in dialog"
          className="p-1 text-[#64748B] hover:text-[#0F172A] rounded"
        >
          <X className="h-5 w-5" />
        </button>
      </div>
      <p className="mt-2 text-[14px] text-[#475569] leading-relaxed">{reason}</p>
      <div className="mt-6 flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={onClose}
          className="px-4 py-2 text-[13px] font-medium text-[#334155] border border-[#CBD5E1] rounded-md hover:bg-[#F8FAFC] min-h-[40px]"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onSignIn}
          className="inline-flex items-center gap-2 px-4 py-2 text-[13px] font-medium text-white bg-[#1D4ED8] rounded-md hover:bg-[#1E40AF] min-h-[40px]"
        >
          <LogIn className="h-4 w-4" />
          <span>Sign In with Google</span>
        </button>
      </div>
    </dialog>
  );
}
