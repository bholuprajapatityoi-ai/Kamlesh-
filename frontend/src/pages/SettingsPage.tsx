import React, { useState } from 'react';
import { Moon, RefreshCw, Server, Sun, Trash2, Volume2 } from 'lucide-react';
import { useGolu } from '../context/GoluContext';
import type { GoluLanguage, GoluResponseStyle, VoiceGender } from '../types/golu';

export const SettingsPage: React.FC = () => {
  const {
    settings,
    updateSettings,
    diagnostics,
    updateBackendUrl,
    refreshDiagnostics,
    clearAllLocalData,
  } = useGolu();

  const [urlDraft, setUrlDraft] = useState(diagnostics.baseUrl);
  const [confirmWipe, setConfirmWipe] = useState(false);

  return (
    <div className="space-y-4 pb-24">
      <div>
        <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">
          Settings & Diagnostics
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Configure backend connection, voice preferences, language, and theme.
        </p>
      </div>

      {/* Backend Connection */}
      <section className="rounded-3xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-glass">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
            <Server className="w-4 h-4 text-cyan-400" />
            Backend Connection
          </div>
          <span className="text-[11px] font-bold text-cyan-500">{diagnostics.summary}</span>
        </div>

        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          {diagnostics.detail}
        </p>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 p-2">
            <div className="text-[10px] text-slate-400">API</div>
            <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
              {diagnostics.isBackendReachable ? 'Reachable' : 'Offline'}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 p-2">
            <div className="text-[10px] text-slate-400">Database</div>
            <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
              {diagnostics.isDatabaseConnected ? 'Connected' : 'Pending'}
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 dark:bg-slate-900/70 p-2">
            <div className="text-[10px] text-slate-400">Gemini AI</div>
            <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
              {diagnostics.aiConfigured ? 'Ready' : 'Offline Only'}
            </div>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void updateBackendUrl(urlDraft);
          }}
          className="space-y-2"
        >
          <label className="block text-[11px] font-semibold text-slate-500">
            FastAPI HTTPS URL
          </label>
          <input
            type="url"
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            placeholder="https://golu-api.yourdomain.com"
            className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
          />
          <div className="grid grid-cols-2 gap-2">
            <button
              type="submit"
              className="min-h-[44px] rounded-xl bg-blue-600 text-white text-xs font-bold"
            >
              Save URL
            </button>
            <button
              type="button"
              onClick={() => void refreshDiagnostics()}
              className="min-h-[44px] rounded-xl border border-cyan-500/40 text-cyan-600 dark:text-cyan-300 text-xs font-bold inline-flex items-center justify-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Test Connection
            </button>
          </div>
        </form>
      </section>

      {/* Voice & Language */}
      <section className="rounded-3xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <Volume2 className="w-4 h-4 text-emerald-400" />
          Voice & Assistant Preferences
        </div>

        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Language</label>
            <select
              value={settings.language}
              onChange={(e) => void updateSettings({ language: e.target.value as GoluLanguage })}
              className="w-full min-h-[44px] px-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
            >
              <option value="Hinglish">Hinglish</option>
              <option value="Hindi">Hindi</option>
              <option value="English">English</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Voice Tone
            </label>
            <select
              value={settings.voiceGender}
              onChange={(e) => void updateSettings({ voiceGender: e.target.value as VoiceGender })}
              className="w-full min-h-[44px] px-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
            >
              <option value="Female">Female</option>
              <option value="Male">Male</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
            Response Style
          </label>
          <select
            value={settings.responseStyle}
            onChange={(e) =>
              void updateSettings({ responseStyle: e.target.value as GoluResponseStyle })
            }
            className="w-full min-h-[44px] px-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
          >
            <option value="Playful Boss Mode">Playful Boss Mode</option>
            <option value="Concise">Concise</option>
            <option value="Detailed">Detailed</option>
          </select>
        </div>

        <div>
          <div className="flex justify-between text-xs text-slate-600 dark:text-slate-300 mb-1">
            <span>Speech Speed</span>
            <span className="font-bold">{settings.speechSpeed.toFixed(1)}x</span>
          </div>
          <input
            type="range"
            min={0.6}
            max={1.6}
            step={0.1}
            value={settings.speechSpeed}
            onChange={(e) => void updateSettings({ speechSpeed: Number(e.target.value) })}
            className="w-full accent-cyan-500"
          />
        </div>

        <label className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
          <span>Auto-speak GOLU replies</span>
          <input
            type="checkbox"
            checked={settings.autoSpeak}
            onChange={(e) => void updateSettings({ autoSpeak: e.target.checked })}
            className="w-4 h-4 accent-cyan-500"
          />
        </label>

        <label className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
          <span>Save conversation history locally</span>
          <input
            type="checkbox"
            checked={settings.keepHistory}
            onChange={(e) => void updateSettings({ keepHistory: e.target.checked })}
            className="w-4 h-4 accent-cyan-500"
          />
        </label>
      </section>

      {/* Appearance & Data */}
      <section className="rounded-3xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <button
          type="button"
          onClick={() => void updateSettings({ darkTheme: !settings.darkTheme })}
          className="w-full min-h-[48px] rounded-xl bg-slate-100 dark:bg-slate-900/80 px-3.5 flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-100"
        >
          <span className="inline-flex items-center gap-2">
            {settings.darkTheme ? (
              <Moon className="w-4 h-4 text-cyan-400" />
            ) : (
              <Sun className="w-4 h-4 text-amber-500" />
            )}
            {settings.darkTheme ? 'Dark HUD Theme' : 'Light Theme'}
          </span>
          <span className="text-cyan-500">Switch</span>
        </button>

        <button
          type="button"
          onClick={() => {
            if (confirmWipe) {
              void clearAllLocalData();
              setConfirmWipe(false);
            } else {
              setConfirmWipe(true);
            }
          }}
          onBlur={() => setConfirmWipe(false)}
          className="w-full min-h-[48px] rounded-xl border border-rose-500/40 text-rose-500 text-xs font-bold flex items-center justify-center gap-2"
        >
          <Trash2 className="w-4 h-4" />
          {confirmWipe ? 'Tap Again to Clear Local Data' : 'Clear Local Cache & Notes'}
        </button>
      </section>
    </div>
  );
};
