import React from 'react';
import { RefreshCw, Settings, Wifi, WifiOff, AlertTriangle } from 'lucide-react';
import { useGolu } from '../context/GoluContext';

export const StatusHeader: React.FC = () => {
  const { diagnostics, refreshDiagnostics, setActiveTab } = useGolu();

  const statusMeta = (() => {
    switch (diagnostics.phase) {
      case 'ONLINE':
        return {
          label: diagnostics.aiConfigured ? 'ONLINE • GEMINI' : 'ONLINE',
          badgeClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
          icon: <Wifi className="w-3.5 h-3.5" />,
        };
      case 'CHECKING':
        return {
          label: 'CHECKING',
          badgeClass: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
          icon: <RefreshCw className="w-3.5 h-3.5 animate-spin" />,
        };
      case 'UNCONFIGURED':
        return {
          label: 'SETUP API',
          badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
          icon: <AlertTriangle className="w-3.5 h-3.5" />,
        };
      default:
        return {
          label: 'OFFLINE',
          badgeClass: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
          icon: <WifiOff className="w-3.5 h-3.5" />,
        };
    }
  })();

  return (
    <header className="sticky top-0 z-30 safe-top bg-white/85 dark:bg-[#050B18]/85 backdrop-blur-md border-b border-slate-200 dark:border-slate-800/80 px-4 py-2.5">
      <div className="flex items-center justify-between gap-2 max-w-md mx-auto">
        <button
          type="button"
          onClick={() => setActiveTab('dashboard')}
          className="flex items-center gap-2.5 min-h-[44px] text-left focus:outline-none"
        >
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-blue-600 to-cyan-500 flex items-center justify-center shadow-md shadow-cyan-500/20">
            <span className="text-white font-black text-base tracking-tight">G</span>
          </div>
          <div>
            <div className="text-sm font-extrabold tracking-wide text-slate-900 dark:text-white leading-none">
              GOLU AI
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Hybrid Assistant
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => void refreshDiagnostics()}
            title="Test Backend Connection"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-[11px] font-bold transition active:scale-95 min-h-[36px] ${statusMeta.badgeClass}`}
          >
            {statusMeta.icon}
            <span>{statusMeta.label}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('settings')}
            aria-label="Open Settings"
            className="w-10 h-10 rounded-xl flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/80 transition active:scale-95"
          >
            <Settings className="w-5 h-5" />
          </button>
        </div>
      </div>
    </header>
  );
};
