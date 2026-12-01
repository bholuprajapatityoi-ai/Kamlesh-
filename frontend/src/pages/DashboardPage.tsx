import React, { useEffect, useState } from 'react';
import {
  AlarmClock,
  CalendarCheck2,
  CheckCircle2,
  MessageSquare,
  Phone,
  RefreshCw,
  Send,
  Settings,
  StickyNote,
  VolumeX,
} from 'lucide-react';
import { GoluOrb } from '../components/GoluOrb';
import { useGolu } from '../context/GoluContext';

export const DashboardPage: React.FC = () => {
  const {
    user,
    isAuthenticated,
    settings,
    diagnostics,
    refreshDiagnostics,
    isListening,
    isSpeaking,
    chatBusy,
    partialTranscript,
    voiceError,
    toggleVoiceListening,
    stopVoicePlayback,
    setActiveTab,
    sendChatMessage,
    tasks,
    reminders,
    localNotes,
    activityLog,
    timerRemainingSec,
  } = useGolu();

  const [clock, setClock] = useState(() =>
    new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
  );
  const [dateStr, setDateStr] = useState(() =>
    new Date().toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })
  );

  useEffect(() => {
    const id = window.setInterval(() => {
      const now = new Date();
      setClock(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
      setDateStr(now.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }));
    }, 15000);
    return () => window.clearInterval(id);
  }, []);

  const bossTitle = user?.preferred_title || 'Boss';
  const firstName = user?.full_name?.split(' ')[0];
  const pendingTasksCount = tasks.filter((t) => !t.is_completed).length;
  const upcomingRemindersCount = reminders.filter((r) => !r.is_completed).length;

  const quickActions = [
    {
      label: 'AI Chat',
      sub: diagnostics.phase === 'ONLINE' ? 'Gemini Ready' : 'Offline Brain',
      icon: <MessageSquare className="w-5 h-5 text-cyan-400" />,
      onClick: () => setActiveTab('chat'),
    },
    {
      label: 'WhatsApp',
      sub: 'Smart Composer',
      icon: <Send className="w-5 h-5 text-emerald-400" />,
      onClick: () => setActiveTab('messaging'),
    },
    {
      label: 'Quick Call',
      sub: 'Confirm & Dial',
      icon: <Phone className="w-5 h-5 text-blue-400" />,
      onClick: () => {
        setActiveTab('chat');
        void sendChatMessage('Call 9876543210');
      },
    },
    {
      label: '5m Timer',
      sub: timerRemainingSec > 0 ? `${Math.ceil(timerRemainingSec / 60)}m active` : 'Start now',
      icon: <AlarmClock className="w-5 h-5 text-amber-400" />,
      onClick: () => {
        setActiveTab('daily');
        void sendChatMessage('5 minute timer');
      },
    },
    {
      label: 'Daily Life',
      sub: `${pendingTasksCount} tasks`,
      icon: <CalendarCheck2 className="w-5 h-5 text-indigo-400" />,
      onClick: () => setActiveTab('daily'),
    },
    {
      label: 'Local Notes',
      sub: `${localNotes.length} saved`,
      icon: <StickyNote className="w-5 h-5 text-pink-400" />,
      onClick: () => setActiveTab('daily'),
    },
  ];

  return (
    <div className="space-y-4 pb-24">
      {/* Greeting & Live Time */}
      <section className="rounded-3xl bg-gradient-to-br from-white to-slate-100 dark:from-[#0E1A36] dark:to-[#081024] border border-slate-200 dark:border-slate-800 p-5 shadow-glass">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-600 dark:text-cyan-400">
              {firstName ? `${bossTitle} ${firstName}` : `${bossTitle} Mode`} • {settings.language}
            </span>
            <h1 className="text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">
              {settings.greetingMessage}
            </h1>
          </div>
          <div className="text-right shrink-0">
            <div className="text-lg font-black text-slate-900 dark:text-white">{clock}</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400">{dateStr}</div>
          </div>
        </div>

        <GoluOrb
          isListening={isListening}
          isBusy={chatBusy}
          isSpeaking={isSpeaking}
          onPress={toggleVoiceListening}
        />

        <div className="text-center space-y-2">
          <p className="text-xs text-slate-600 dark:text-slate-300 min-h-[18px]">
            {voiceError
              ? voiceError
              : isListening
                ? partialTranscript || 'Sun raha hoon Boss... Boliye!'
                : 'Tap the GOLU orb for voice command or open AI Chat'}
          </p>

          {isSpeaking && (
            <button
              type="button"
              onClick={stopVoicePlayback}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-500/15 text-rose-500 dark:text-rose-300 text-xs font-bold"
            >
              <VolumeX className="w-3.5 h-3.5" />
              Stop Voice
            </button>
          )}
        </div>
      </section>

      {/* Connection / Account Banner with real Retry */}
      {(!diagnostics.isBackendReachable || !isAuthenticated) && (
        <section className="rounded-2xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 p-3.5 flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
              {diagnostics.phase !== 'ONLINE'
                ? diagnostics.summary
                : 'Local Offline Guest Active'}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
              {diagnostics.phase !== 'ONLINE'
                ? diagnostics.detail
                : 'Sign in on the Profile tab for cloud Gemini AI & database sync.'}
            </p>
          </div>
          {diagnostics.phase !== 'ONLINE' ? (
            <button
              type="button"
              onClick={() => void refreshDiagnostics()}
              className="shrink-0 min-h-[40px] px-3.5 rounded-xl bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border border-cyan-500/30 text-xs font-bold inline-flex items-center gap-1.5 active:scale-95"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className="shrink-0 min-h-[40px] px-3.5 rounded-xl bg-blue-600 text-white text-xs font-bold active:scale-95"
            >
              Sign In
            </button>
          )}
        </section>
      )}

      {/* Today Overview Pills */}
      <section className="grid grid-cols-3 gap-2.5">
        <button
          type="button"
          onClick={() => setActiveTab('daily')}
          className="rounded-2xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 p-3 text-left transition active:scale-95"
        >
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Tasks</div>
          <div className="text-xl font-black text-slate-900 dark:text-white mt-0.5">
            {pendingTasksCount}
          </div>
          <div className="text-[10px] text-cyan-500 font-semibold">Pending</div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('daily')}
          className="rounded-2xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 p-3 text-left transition active:scale-95"
        >
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Reminders</div>
          <div className="text-xl font-black text-slate-900 dark:text-white mt-0.5">
            {upcomingRemindersCount}
          </div>
          <div className="text-[10px] text-emerald-500 font-semibold">Active</div>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('settings')}
          className="rounded-2xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 p-3 text-left transition active:scale-95"
        >
          <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium">Mode</div>
          <div className="text-sm font-extrabold text-slate-900 dark:text-white mt-1 truncate">
            {diagnostics.phase === 'ONLINE' ? 'Hybrid' : 'Offline'}
          </div>
          <div className="text-[10px] text-blue-500 font-semibold inline-flex items-center gap-0.5">
            <Settings className="w-3 h-3" /> Config
          </div>
        </button>
      </section>

      {/* Quick Actions Grid */}
      <section className="space-y-2.5">
        <h2 className="text-sm font-extrabold text-slate-900 dark:text-white px-0.5">
          Quick Actions
        </h2>
        <div className="grid grid-cols-2 gap-2.5">
          {quickActions.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={item.onClick}
              className="min-h-[72px] rounded-2xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 p-3 flex items-center gap-3 text-left transition active:scale-[0.98] hover:border-cyan-500/40"
            >
              <div className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-900 flex items-center justify-center shrink-0">
                {item.icon}
              </div>
              <div className="min-w-0">
                <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                  {item.label}
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  {item.sub}
                </div>
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Recent Activity */}
      <section className="space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
            Recent Activity
          </h2>
          <span className="text-[11px] text-slate-400">{activityLog.length} events</span>
        </div>

        {activityLog.length === 0 ? (
          <div className="rounded-2xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 p-4 text-xs text-slate-500 dark:text-slate-400 text-center">
            Tap the mic or try a quick action to start logging assistant activity.
          </div>
        ) : (
          <div className="space-y-2">
            {activityLog.slice(0, 5).map((item) => (
              <div
                key={item.id}
                className="rounded-2xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 flex items-center gap-3"
              >
                <CheckCircle2 className="w-4 h-4 text-cyan-500 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {item.title}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {item.subtitle}
                  </div>
                </div>
                <span className="text-[10px] text-slate-400 shrink-0">
                  {new Date(item.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
