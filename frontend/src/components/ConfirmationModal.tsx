import React from 'react';
import { Phone, MessageCircle, ShieldAlert } from 'lucide-react';
import { useGolu } from '../context/GoluContext';

export const ConfirmationModal: React.FC = () => {
  const { pendingConfirmation, confirmPendingAction, dismissPendingAction } = useGolu();

  if (!pendingConfirmation) return null;

  const isCall = pendingConfirmation.type === 'CALL';

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4"
    >
      <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[#0E1A35] border border-slate-200 dark:border-slate-700 p-5 shadow-2xl space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-amber-500/15 text-amber-500 flex items-center justify-center">
            {isCall ? <Phone className="w-5 h-5" /> : <MessageCircle className="w-5 h-5" />}
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">
              {isCall ? 'Confirm Phone Dialer' : 'Confirm WhatsApp Action'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              GOLU always asks before opening external apps.
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-slate-100 dark:bg-slate-900/70 p-3 text-sm text-slate-700 dark:text-slate-200 space-y-1">
          {isCall ? (
            <>
              <div className="text-xs font-semibold uppercase text-slate-400">Target</div>
              <div className="font-semibold">{pendingConfirmation.target}</div>
            </>
          ) : (
            <>
              <div className="text-xs font-semibold uppercase text-slate-400">
                Recipient: {pendingConfirmation.recipient}
              </div>
              <div className="text-sm break-words">{pendingConfirmation.message}</div>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <ShieldAlert className="w-4 h-4 text-cyan-500 shrink-0" />
          <span>No message or call is sent silently without your tap inside the target app.</span>
        </div>

        <div className="grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            onClick={dismissPendingAction}
            className="min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-sm hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={confirmPendingAction}
            className="min-h-[48px] rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 text-white font-semibold text-sm shadow-md transition active:scale-95"
          >
            {isCall ? 'Open Dialer' : 'Open WhatsApp'}
          </button>
        </div>
      </div>
    </div>
  );
};
