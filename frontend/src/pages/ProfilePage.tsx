import React, { useState } from 'react';
import { Brain, CheckCircle2, Loader2, LogIn, LogOut, Plus, Trash2, User } from 'lucide-react';
import { ErrorBanner } from '../components/ErrorBanner';
import { useGolu } from '../context/GoluContext';
import { ApiError } from '../services/apiClient';
import type { GoluLanguage } from '../types/golu';

export const ProfilePage: React.FC = () => {
  const {
    user,
    isAuthenticated,
    updateProfile,
    logout,
    memories,
    addMemory,
    deleteMemory,
    setAuthMode,
  } = useGolu();

  const [fullName, setFullName] = useState(user?.full_name ?? '');
  const [preferredTitle, setPreferredTitle] = useState(user?.preferred_title ?? 'Boss');
  const [preferredLanguage, setPreferredLanguage] = useState<GoluLanguage>(
    user?.preferred_language ?? 'Hinglish'
  );
  const [saving, setSaving] = useState(false);
  const [saveMessage, setSaveMessage] = useState('');
  const [error, setError] = useState('');

  const [memCategory, setMemCategory] = useState('Preferences');
  const [memContent, setMemContent] = useState('');
  const [memBusy, setMemBusy] = useState(false);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaveMessage('');
    if (fullName.trim().length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    setSaving(true);
    try {
      await updateProfile({
        full_name: fullName.trim(),
        preferred_title: preferredTitle.trim() || 'Boss',
        preferred_language: preferredLanguage,
      });
      setSaveMessage('Profile updated and synced.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddMemory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memContent.trim()) return;
    setError('');
    setMemBusy(true);
    try {
      await addMemory(memCategory, memContent.trim());
      setMemContent('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save cloud memory.');
    } finally {
      setMemBusy(false);
    }
  };

  if (!isAuthenticated || !user) {
    return (
      <div className="space-y-4 pb-24">
        <div className="rounded-3xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 p-6 text-center space-y-4 shadow-glass">
          <div className="w-14 h-14 mx-auto rounded-2xl bg-cyan-500/15 text-cyan-500 flex items-center justify-center">
            <User className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">
              Offline Local Mode Active
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
              Sign in or create an account to enable Gemini Cloud AI, personal memory sync, and
              cross-device backups.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                setAuthMode('login');
                void logout();
              }}
              className="min-h-[48px] rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 text-white text-sm font-bold inline-flex items-center justify-center gap-1.5"
            >
              <LogIn className="w-4 h-4" />
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthMode('signup');
                void logout();
              }}
              className="min-h-[48px] rounded-xl border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-100 text-sm font-bold"
            >
              Sign Up
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-24">
      {/* Identity Card */}
      <section className="rounded-3xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 p-4 flex items-center gap-3.5 shadow-glass">
        <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-blue-600 to-cyan-500 flex items-center justify-center text-white text-xl font-black shrink-0">
          {user.full_name.slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0 flex-1">
          <h1 className="text-base font-extrabold text-slate-900 dark:text-white truncate">
            {user.full_name}
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">{user.email}</p>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-500 mt-0.5">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {user.preferred_title} • {user.preferred_language}
          </span>
        </div>
      </section>

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

      {saveMessage && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 text-xs font-semibold">
          {saveMessage}
        </div>
      )}

      {/* Profile Editor */}
      <form
        onSubmit={handleSaveProfile}
        className="rounded-3xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 p-4 space-y-3"
      >
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
          Profile Settings
        </h2>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Full Name</label>
          <input
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
          />
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Preferred Title
            </label>
            <input
              type="text"
              value={preferredTitle}
              onChange={(e) => setPreferredTitle(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Language</label>
            <select
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value as GoluLanguage)}
              className="w-full min-h-[44px] px-2.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white"
            >
              <option value="Hinglish">Hinglish</option>
              <option value="Hindi">Hindi</option>
              <option value="English">English</option>
            </select>
          </div>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="w-full min-h-[46px] rounded-xl bg-blue-600 text-white text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-60"
        >
          {saving && <Loader2 className="w-4 h-4 animate-spin" />}
          Save Profile
        </button>
      </form>

      {/* Personal Memory */}
      <section className="rounded-3xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
          <Brain className="w-4 h-4 text-cyan-400" />
          Smart Personal Memory
        </div>

        <form onSubmit={handleAddMemory} className="space-y-2">
          <div className="grid grid-cols-3 gap-2">
            <select
              value={memCategory}
              onChange={(e) => setMemCategory(e.target.value)}
              className="min-h-[42px] px-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
            >
              <option value="Preferences">Preferences</option>
              <option value="Custom Notes">Custom Notes</option>
              <option value="Daily Routines">Routines</option>
            </select>
            <input
              type="text"
              value={memContent}
              onChange={(e) => setMemContent(e.target.value)}
              placeholder="Remember something..."
              className="col-span-2 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
            />
          </div>
          <button
            type="submit"
            disabled={memBusy || !memContent.trim()}
            className="w-full min-h-[42px] rounded-xl bg-cyan-500 text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            Save to Cloud Memory
          </button>
        </form>

        {memories.length === 0 ? (
          <p className="text-xs text-slate-500 text-center">No saved memories yet.</p>
        ) : (
          <div className="space-y-2">
            {memories.map((m) => (
              <div
                key={m.id}
                className="rounded-xl bg-slate-50 dark:bg-slate-900/70 px-3 py-2 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="text-[10px] font-bold text-cyan-500 uppercase">
                    {m.category}
                  </div>
                  <div className="text-xs text-slate-800 dark:text-slate-100 break-words">
                    {m.content}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void deleteMemory(m.id)}
                  className="text-rose-500 p-1.5 shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <button
        type="button"
        onClick={() => void logout()}
        className="w-full min-h-[48px] rounded-2xl border border-rose-500/40 text-rose-500 font-bold text-sm flex items-center justify-center gap-2"
      >
        <LogOut className="w-4 h-4" />
        Sign Out
      </button>
    </div>
  );
};
