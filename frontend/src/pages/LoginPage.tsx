import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, Loader2, Server, Sparkles, WifiOff } from 'lucide-react';
import { ErrorBanner } from '../components/ErrorBanner';
import { useGolu } from '../context/GoluContext';
import { ApiError } from '../services/apiClient';
import { goluApi } from '../services/goluApi';

export const LoginPage: React.FC = () => {
  const {
    login,
    setAuthMode,
    enterOfflineGuestMode,
    diagnostics,
    updateBackendUrl,
    refreshDiagnostics,
  } = useGolu();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [showForgot, setShowForgot] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotMessage, setForgotMessage] = useState('');
  const [forgotBusy, setForgotBusy] = useState(false);

  const [showServerConfig, setShowServerConfig] = useState(false);
  const [serverUrlDraft, setServerUrlDraft] = useState(diagnostics.baseUrl);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!email.trim() || !email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setError('Password is required.');
      return;
    }
    setLoading(true);
    try {
      await login(email, password);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in. Try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotMessage('');
    setError('');
    if (!forgotEmail.trim() || !forgotEmail.includes('@')) {
      setError('Enter a valid email to request password reset.');
      return;
    }
    setForgotBusy(true);
    try {
      const res = await goluApi.forgotPassword(forgotEmail.trim());
      setForgotMessage(res.message || 'If the account exists, reset instructions were sent.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to reach password reset service.');
    } finally {
      setForgotBusy(false);
    }
  };

  const handleSaveServerUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateBackendUrl(serverUrlDraft);
    setShowServerConfig(false);
  };

  return (
    <div className="min-h-dvh flex flex-col justify-center px-4 py-8 max-w-md mx-auto">
      <div className="mb-6 text-center space-y-2">
        <div className="mx-auto w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-600 via-indigo-600 to-cyan-500 flex items-center justify-center shadow-orb">
          <Sparkles className="w-8 h-8 text-white" />
        </div>
        <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white">
          Welcome Back to GOLU AI
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Sign in for Gemini Cloud AI, cloud memory & cross-device sync.
        </p>
      </div>

      <div className="rounded-3xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 p-5 shadow-glass space-y-4">
        <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-100 dark:bg-slate-900/70 px-3 py-2 text-xs">
          <span className="text-slate-600 dark:text-slate-300 font-medium truncate">
            Server: {diagnostics.summary}
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void refreshDiagnostics()}
              className="text-cyan-600 dark:text-cyan-400 font-semibold hover:underline"
            >
              Test
            </button>
            <button
              type="button"
              onClick={() => {
                setServerUrlDraft(diagnostics.baseUrl);
                setShowServerConfig((v) => !v);
              }}
              className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 font-semibold hover:underline"
            >
              <Server className="w-3.5 h-3.5" />
              URL
            </button>
          </div>
        </div>

        {showServerConfig && (
          <form onSubmit={handleSaveServerUrl} className="space-y-2 p-3 rounded-xl bg-slate-100 dark:bg-slate-900/90 border border-slate-200 dark:border-slate-700">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
              FastAPI Backend HTTPS URL
            </label>
            <input
              type="url"
              value={serverUrlDraft}
              onChange={(e) => setServerUrlDraft(e.target.value)}
              placeholder="https://golu-api.yourdomain.com"
              className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-slate-950 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowServerConfig(false)}
                className="px-3 py-1.5 text-xs font-semibold text-slate-500"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-lg bg-cyan-500 text-slate-950 text-xs font-bold"
              >
                Save URL
              </button>
            </div>
          </form>
        )}

        {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

        {forgotMessage && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-600 dark:text-emerald-300 text-xs font-medium">
            {forgotMessage}
          </div>
        )}

        {!showForgot ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full min-h-[48px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300">
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setForgotEmail(email);
                    setShowForgot(true);
                    setError('');
                  }}
                  className="text-xs font-semibold text-cyan-600 dark:text-cyan-400 hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="w-full min-h-[48px] pl-3.5 pr-12 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 flex items-center justify-center text-slate-400 hover:text-slate-200"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[50px] rounded-2xl bg-gradient-to-r from-blue-600 to-cyan-500 text-white font-bold text-sm shadow-lg shadow-blue-600/25 flex items-center justify-center gap-2 transition active:scale-[0.98] disabled:opacity-60"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{loading ? 'Signing In...' : 'Sign In'}</span>
            </button>
          </form>
        ) : (
          <form onSubmit={handleForgotSubmit} className="space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <KeyRound className="w-4 h-4 text-cyan-400" />
              <span>Reset Password</span>
            </div>
            <input
              type="email"
              value={forgotEmail}
              onChange={(e) => setForgotEmail(e.target.value)}
              placeholder="Account email address"
              className="w-full min-h-[48px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900/90 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
            />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setShowForgot(false)}
                className="min-h-[46px] rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-semibold text-slate-600 dark:text-slate-300"
              >
                Back
              </button>
              <button
                type="submit"
                disabled={forgotBusy}
                className="min-h-[46px] rounded-xl bg-cyan-500 text-slate-950 text-sm font-bold flex items-center justify-center gap-1.5 disabled:opacity-60"
              >
                {forgotBusy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Send Link</span>
              </button>
            </div>
          </form>
        )}

        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
          <button
            type="button"
            onClick={() => void enterOfflineGuestMode()}
            className="w-full min-h-[48px] rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/60 text-slate-800 dark:text-slate-200 text-sm font-semibold flex items-center justify-center gap-2 transition active:scale-[0.98]"
          >
            <WifiOff className="w-4 h-4 text-amber-400" />
            <span>Continue in Offline Local Mode</span>
          </button>

          <p className="text-center text-xs text-slate-500 dark:text-slate-400">
            New to GOLU AI?{' '}
            <button
              type="button"
              onClick={() => setAuthMode('signup')}
              className="text-cyan-600 dark:text-cyan-400 font-bold hover:underline"
            >
              Create Account
            </button>
          </p>
        </div>
      </div>
    </div>
  );
};
