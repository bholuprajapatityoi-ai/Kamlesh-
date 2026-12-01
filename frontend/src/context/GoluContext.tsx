import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { getDefaultBackendUrl, isValidBackendUrl, normalizeBaseUrl } from '../config/env';
import { ApiError, apiClient } from '../services/apiClient';
import {
  checkDeviceOnline,
  subscribeNetworkChanges,
  syncNativeStatusBar,
  triggerHapticTap,
} from '../services/capacitorBridge';
import { goluApi } from '../services/goluApi';
import { buildHonestOfflineBoundary, evaluateOfflineCommand } from '../services/offlineEngine';
import { storage } from '../services/storage';
import { voiceService } from '../services/voiceService';
import type {
  ActivityLogItem,
  AppTab,
  AssistantSettings,
  AuthScreenMode,
  BackendDiagnostics,
  ChatMessage,
  ConversationTurnInput,
  LocalNote,
  MemoryItem,
  MessagingPreferences,
  MessagingTemplate,
  PendingConfirmationAction,
  ReminderItem,
  RoutingTarget,
  TaskItem,
  TimetableItem,
  UserProfile,
} from '../types/golu';

const KEYS = {
  BASE_URL: 'golu_backend_url',
  ACCESS_TOKEN: 'golu_access_token',
  REFRESH_TOKEN: 'golu_refresh_token',
  USER: 'golu_user_profile',
  OFFLINE_GUEST: 'golu_offline_guest',
  SETTINGS: 'golu_settings',
  CHAT: 'golu_chat_history',
  NOTES: 'golu_local_notes',
  ACTIVITY: 'golu_activity_log',
  TASKS: 'golu_local_tasks',
  REMINDERS: 'golu_local_reminders',
  TIMETABLE: 'golu_local_timetable',
  TEMPLATES: 'golu_local_templates',
  MSG_PREFS: 'golu_msg_prefs',
};

const DEFAULT_SETTINGS: AssistantSettings = {
  language: 'Hinglish',
  responseStyle: 'Playful Boss Mode',
  voiceGender: 'Female',
  speechSpeed: 1.0,
  autoSpeak: true,
  keepHistory: true,
  darkTheme: true,
  greetingMessage: 'Namaste Boss! Main GOLU hoon — aapka Hybrid AI Assistant.',
};

const DEFAULT_MSG_PREFS: MessagingPreferences = {
  default_language: 'Hinglish',
  always_confirm_before_open: true,
  signature_text: '— Sent via GOLU AI',
};

const DEFAULT_TEMPLATES: MessagingTemplate[] = [
  {
    id: 'tpl-default-1',
    title: 'On My Way',
    language: 'Hinglish',
    body: 'Bas 10 minute mein pahunch raha hoon.',
    created_at: new Date().toISOString(),
  },
  {
    id: 'tpl-default-2',
    title: 'Call You Back',
    language: 'English',
    body: 'In a quick meeting right now, will call you back shortly.',
    created_at: new Date().toISOString(),
  },
];

interface GoluContextValue {
  booting: boolean;
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  authMode: AuthScreenMode;
  setAuthMode: (mode: AuthScreenMode) => void;
  user: UserProfile | null;
  isOfflineGuest: boolean;
  isAuthenticated: boolean;
  settings: AssistantSettings;
  diagnostics: BackendDiagnostics;
  chatMessages: ChatMessage[];
  chatBusy: boolean;
  isListening: boolean;
  isSpeaking: boolean;
  partialTranscript: string;
  voiceError: string | null;
  localNotes: LocalNote[];
  activityLog: ActivityLogItem[];
  tasks: TaskItem[];
  reminders: ReminderItem[];
  timetable: TimetableItem[];
  templates: MessagingTemplate[];
  messagingPrefs: MessagingPreferences;
  memories: MemoryItem[];
  pendingConfirmation: PendingConfirmationAction | null;
  timerRemainingSec: number;
  timerRunning: boolean;
  login: (email: string, password: string) => Promise<void>;
  signup: (payload: {
    full_name: string;
    email: string;
    password: string;
    confirm_password: string;
  }) => Promise<void>;
  enterOfflineGuestMode: () => Promise<void>;
  logout: () => Promise<void>;
  refreshDiagnostics: () => Promise<void>;
  updateBackendUrl: (url: string) => Promise<void>;
  updateSettings: (patch: Partial<AssistantSettings>) => Promise<void>;
  updateProfile: (payload: {
    full_name: string;
    preferred_title: string;
    preferred_language: AssistantSettings['language'];
  }) => Promise<void>;
  sendChatMessage: (text: string) => Promise<void>;
  clearChatHistory: () => Promise<void>;
  toggleVoiceListening: () => void;
  stopVoicePlayback: () => void;
  confirmPendingAction: () => void;
  dismissPendingAction: () => void;
  addLocalNote: (content: string) => Promise<void>;
  deleteLocalNote: (id: string) => Promise<void>;
  addTask: (title: string, priority: 'LOW' | 'MEDIUM' | 'HIGH') => Promise<void>;
  toggleTask: (id: string) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  addReminder: (title: string, remindAt: string, notes?: string) => Promise<void>;
  toggleReminder: (id: string) => Promise<void>;
  deleteReminder: (id: string) => Promise<void>;
  addTimetableEntry: (entry: {
    day_of_week: string;
    start_time: string;
    end_time: string;
    subject_or_activity: string;
    location: string;
  }) => Promise<void>;
  deleteTimetableEntry: (id: string) => Promise<void>;
  addTemplate: (payload: {
    title: string;
    language: AssistantSettings['language'];
    body: string;
  }) => Promise<void>;
  deleteTemplate: (id: string) => Promise<void>;
  updateMessagingPrefs: (patch: Partial<MessagingPreferences>) => Promise<void>;
  addMemory: (category: string, content: string) => Promise<void>;
  deleteMemory: (id: string) => Promise<void>;
  startTimer: (seconds: number) => void;
  pauseTimer: () => void;
  resetTimer: () => void;
  clearAllLocalData: () => Promise<void>;
}

const GoluContext = createContext<GoluContextValue | undefined>(undefined);

function makeId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export const GoluProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [booting, setBooting] = useState(true);
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [authMode, setAuthMode] = useState<AuthScreenMode>('login');
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isOfflineGuest, setIsOfflineGuest] = useState(false);
  const [settings, setSettings] = useState<AssistantSettings>(DEFAULT_SETTINGS);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [chatBusy, setChatBusy] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [partialTranscript, setPartialTranscript] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [localNotes, setLocalNotes] = useState<LocalNote[]>([]);
  const [activityLog, setActivityLog] = useState<ActivityLogItem[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const [timetable, setTimetable] = useState<TimetableItem[]>([]);
  const [templates, setTemplates] = useState<MessagingTemplate[]>(DEFAULT_TEMPLATES);
  const [messagingPrefs, setMessagingPrefs] = useState<MessagingPreferences>(DEFAULT_MSG_PREFS);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [pendingConfirmation, setPendingConfirmation] = useState<PendingConfirmationAction | null>(null);
  const [timerRemainingSec, setTimerRemainingSec] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);
  const [diagnostics, setDiagnostics] = useState<BackendDiagnostics>({
    phase: 'CHECKING',
    baseUrl: getDefaultBackendUrl(),
    isDeviceOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    isBackendReachable: false,
    isDatabaseConnected: false,
    aiConfigured: false,
    aiProvider: 'gemini',
    aiModel: 'gemini-2.5-flash',
    searchConfigured: false,
    summary: 'Checking connection...',
    detail: 'Verifying device connectivity and backend status.',
  });

  const sessionIdRef = useRef<string>(makeId('sess'));
  const accessTokenRef = useRef<string | null>(null);

  const appendActivity = useCallback((title: string, subtitle: string, route: RoutingTarget) => {
    const item: ActivityLogItem = {
      id: makeId('act'),
      title,
      subtitle,
      route,
      timestamp: Date.now(),
    };
    setActivityLog((prev) => {
      const next = [item, ...prev].slice(0, 60);
      void storage.setJson(KEYS.ACTIVITY, next);
      return next;
    });
  }, []);

  const refreshDiagnostics = useCallback(async (overrideUrl?: string) => {
    const targetUrl = normalizeBaseUrl(overrideUrl ?? apiClient.getBaseUrl());
    const deviceOnline = await checkDeviceOnline();

    if (!deviceOnline) {
      setDiagnostics((prev) => ({
        ...prev,
        baseUrl: targetUrl,
        phase: 'OFFLINE',
        isDeviceOnline: false,
        isBackendReachable: false,
        isDatabaseConnected: false,
        summary: 'Offline Mode',
        detail: 'No internet detected. Local assistant commands, timers, and notes remain active.',
        lastCheckedAt: Date.now(),
      }));
      return;
    }

    if (!isValidBackendUrl(targetUrl)) {
      setDiagnostics((prev) => ({
        ...prev,
        baseUrl: targetUrl,
        phase: 'UNCONFIGURED',
        isDeviceOnline: true,
        isBackendReachable: false,
        isDatabaseConnected: false,
        summary: 'Backend URL Required',
        detail: 'Configure your FastAPI HTTPS URL in Settings to connect Gemini Online AI & cloud sync.',
        lastCheckedAt: Date.now(),
      }));
      return;
    }

    setDiagnostics((prev) => ({
      ...prev,
      baseUrl: targetUrl,
      phase: 'CHECKING',
      isDeviceOnline: true,
      summary: 'Connecting...',
    }));

    try {
      const healthRes = await goluApi.getHealth();
      let dbConnected = Boolean(healthRes.database_ok);
      try {
        const dbRes = await goluApi.getDatabaseHealth();
        dbConnected = Boolean(
          dbRes.database_ok || dbRes.status === 'connected' || dbRes.status === 'ok'
        );
      } catch {
        // Keep healthRes.database_ok fallback
      }

      let aiConfigured = false;
      let aiProvider = 'gemini';
      let aiModel = 'gemini-2.5-flash';
      let searchConfigured = false;
      let missingConfig: string[] = healthRes.missing_config ?? [];
      try {
        const statusRes = await goluApi.getStatus();
        aiConfigured = Boolean(statusRes.ai_configured ?? statusRes.openai_configured);
        aiProvider = statusRes.ai_provider || (statusRes.openai_configured ? 'openai' : 'gemini');
        searchConfigured = Boolean(statusRes.search_configured);
        if (Array.isArray(statusRes.missing_config)) {
          missingConfig = statusRes.missing_config;
        }
      } catch {
        // Status optional if health passed
      }

      if (accessTokenRef.current) {
        try {
          const aiStatus = await goluApi.getAiStatus();
          aiConfigured = aiStatus.online_ai_configured;
          aiProvider = aiStatus.provider;
          aiModel = aiStatus.model;
          searchConfigured = Boolean(aiStatus.search_configured);
        } catch {
          // Non-fatal
        }
      }

      const missingSuffix =
        missingConfig.length > 0 ? ` Missing on backend: ${missingConfig.join(', ')}.` : '';

      setDiagnostics({
        phase: 'ONLINE',
        baseUrl: targetUrl,
        isDeviceOnline: true,
        isBackendReachable: true,
        isDatabaseConnected: dbConnected,
        aiConfigured,
        aiProvider,
        aiModel,
        searchConfigured,
        summary: aiConfigured ? 'Online • AI Connected' : 'Online • Backend Ready',
        detail: aiConfigured
          ? `Connected to ${targetUrl} (${aiProvider}: ${aiModel}).`
          : `Connected to ${targetUrl}.${missingSuffix || ' Configure AI key on backend for cloud AI responses.'}`,
        lastCheckedAt: Date.now(),
      });
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Unable to reach backend server.';
      setDiagnostics((prev) => ({
        ...prev,
        baseUrl: targetUrl,
        phase: 'ERROR',
        isDeviceOnline: true,
        isBackendReachable: false,
        isDatabaseConnected: false,
        summary: 'Backend Unreachable',
        detail: msg,
        lastCheckedAt: Date.now(),
      }));
    }
  }, []);

  const syncCloudData = useCallback(async () => {
    if (!accessTokenRef.current || !apiClient.isConfigured()) return;
    try {
      const [tasksRes, remRes, timeRes, tplRes, prefsRes, memRes] = await Promise.allSettled([
        goluApi.listTasks(),
        goluApi.listReminders(),
        goluApi.listTimetable(),
        goluApi.listMessagingTemplates(),
        goluApi.getMessagingPreferences(),
        goluApi.listMemories(),
      ]);

      if (tasksRes.status === 'fulfilled') {
        setTasks(tasksRes.value);
        void storage.setJson(KEYS.TASKS, tasksRes.value);
      }
      if (remRes.status === 'fulfilled') {
        setReminders(remRes.value);
        void storage.setJson(KEYS.REMINDERS, remRes.value);
      }
      if (timeRes.status === 'fulfilled') {
        setTimetable(timeRes.value);
        void storage.setJson(KEYS.TIMETABLE, timeRes.value);
      }
      if (tplRes.status === 'fulfilled' && tplRes.value.length > 0) {
        setTemplates(tplRes.value);
        void storage.setJson(KEYS.TEMPLATES, tplRes.value);
      }
      if (prefsRes.status === 'fulfilled') {
        setMessagingPrefs(prefsRes.value);
        void storage.setJson(KEYS.MSG_PREFS, prefsRes.value);
      }
      if (memRes.status === 'fulfilled') {
        setMemories(memRes.value.items);
      }
    } catch {
      // Preserve local cached data
    }
  }, []);

  // Boot sequence
  useEffect(() => {
    let mounted = true;
    const boot = async () => {
      const [
        storedUrl,
        storedAccess,
        storedRefresh,
        storedUser,
        storedGuest,
        storedSettings,
        storedChat,
        storedNotes,
        storedActivity,
        storedTasks,
        storedReminders,
        storedTimetable,
        storedTemplates,
        storedMsgPrefs,
      ] = await Promise.all([
        storage.getString(KEYS.BASE_URL),
        storage.getString(KEYS.ACCESS_TOKEN),
        storage.getString(KEYS.REFRESH_TOKEN),
        storage.getJson<UserProfile | null>(KEYS.USER, null),
        storage.getString(KEYS.OFFLINE_GUEST),
        storage.getJson<AssistantSettings>(KEYS.SETTINGS, DEFAULT_SETTINGS),
        storage.getJson<ChatMessage[]>(KEYS.CHAT, []),
        storage.getJson<LocalNote[]>(KEYS.NOTES, []),
        storage.getJson<ActivityLogItem[]>(KEYS.ACTIVITY, []),
        storage.getJson<TaskItem[]>(KEYS.TASKS, []),
        storage.getJson<ReminderItem[]>(KEYS.REMINDERS, []),
        storage.getJson<TimetableItem[]>(KEYS.TIMETABLE, []),
        storage.getJson<MessagingTemplate[]>(KEYS.TEMPLATES, DEFAULT_TEMPLATES),
        storage.getJson<MessagingPreferences>(KEYS.MSG_PREFS, DEFAULT_MSG_PREFS),
      ]);

      if (!mounted) return;
      const effectiveUrl =
        storedUrl && isValidBackendUrl(storedUrl) ? storedUrl : getDefaultBackendUrl();
      accessTokenRef.current = storedAccess;

      apiClient.configure({
        baseUrl: effectiveUrl,
        accessToken: storedAccess,
        refreshToken: storedRefresh,
        onTokensUpdated: (tokens) => {
          accessTokenRef.current = tokens?.accessToken ?? null;
          if (tokens) {
            void storage.setString(KEYS.ACCESS_TOKEN, tokens.accessToken);
            void storage.setString(KEYS.REFRESH_TOKEN, tokens.refreshToken);
          } else {
            void storage.remove(KEYS.ACCESS_TOKEN);
            void storage.remove(KEYS.REFRESH_TOKEN);
            void storage.remove(KEYS.USER);
            setUser(null);
          }
        },
      });

      setSettings(storedSettings);
      setUser(storedUser);
      setIsOfflineGuest(storedGuest === 'true');
      setChatMessages(storedChat);
      setLocalNotes(storedNotes);
      setActivityLog(storedActivity);
      setTasks(storedTasks);
      setReminders(storedReminders);
      setTimetable(storedTimetable);
      setTemplates(storedTemplates);
      setMessagingPrefs(storedMsgPrefs);
      setBooting(false);

      await refreshDiagnostics(effectiveUrl);
      if (storedAccess && isValidBackendUrl(effectiveUrl)) {
        try {
          const freshUser = await goluApi.getCurrentUser();
          if (mounted) {
            setUser(freshUser);
            void storage.setJson(KEYS.USER, freshUser);
            await syncCloudData();
          }
        } catch {
          // Offline or expired token handled cleanly
        }
      }
    };

    void boot();

    const unsubscribeNet = subscribeNetworkChanges((connected) => {
      void refreshDiagnostics();
      if (connected && accessTokenRef.current) {
        void syncCloudData();
      }
    });

    return () => {
      mounted = false;
      unsubscribeNet();
    };
  }, [refreshDiagnostics, syncCloudData]);

  // Sync dark theme class & Capacitor StatusBar
  useEffect(() => {
    const root = document.documentElement;
    if (settings.darkTheme) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    void syncNativeStatusBar(settings.darkTheme);
  }, [settings.darkTheme]);

  // Live countdown timer loop
  useEffect(() => {
    if (!timerRunning || timerRemainingSec <= 0) return;
    const interval = window.setInterval(() => {
      setTimerRemainingSec((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          void triggerHapticTap();
          voiceService.speak({
            text: 'Boss, aapka timer complete ho gaya!',
            language: settings.language,
            speed: settings.speechSpeed,
            gender: settings.voiceGender,
          });
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [timerRunning, timerRemainingSec, settings.language, settings.speechSpeed, settings.voiceGender]);

  const persistAuth = async (res: {
    access_token: string;
    refresh_token: string;
    user: UserProfile;
  }) => {
    accessTokenRef.current = res.access_token;
    apiClient.configure({
      baseUrl: apiClient.getBaseUrl(),
      accessToken: res.access_token,
      refreshToken: res.refresh_token,
    });
    setUser(res.user);
    setIsOfflineGuest(false);
    await Promise.all([
      storage.setString(KEYS.ACCESS_TOKEN, res.access_token),
      storage.setString(KEYS.REFRESH_TOKEN, res.refresh_token),
      storage.setJson(KEYS.USER, res.user),
      storage.remove(KEYS.OFFLINE_GUEST),
    ]);
    await refreshDiagnostics();
    await syncCloudData();
  };

  const login = async (email: string, password: string) => {
    const res = await goluApi.login({ email: email.trim(), password });
    await persistAuth(res);
    appendActivity('Signed In', `Logged in as ${res.user.email}`, 'ONLINE_AI_BACKEND');
    setActiveTab('dashboard');
  };

  const signup = async (payload: {
    full_name: string;
    email: string;
    password: string;
    confirm_password: string;
  }) => {
    const res = await goluApi.register({
      full_name: payload.full_name.trim(),
      email: payload.email.trim(),
      password: payload.password,
      confirm_password: payload.confirm_password,
    });
    await persistAuth(res);
    appendActivity('Account Created', `Registered ${res.user.email}`, 'ONLINE_AI_BACKEND');
    setActiveTab('dashboard');
  };

  const enterOfflineGuestMode = async () => {
    setIsOfflineGuest(true);
    await storage.setString(KEYS.OFFLINE_GUEST, 'true');
    appendActivity('Offline Mode Active', 'Local assistant session started', 'OFFLINE_ENGINE');
    setActiveTab('dashboard');
  };

  const logout = async () => {
    try {
      if (accessTokenRef.current && apiClient.isConfigured()) {
        await goluApi.logout();
      }
    } catch {
      // Always complete local logout
    }
    accessTokenRef.current = null;
    apiClient.configure({ baseUrl: apiClient.getBaseUrl(), accessToken: null, refreshToken: null });
    setUser(null);
    setIsOfflineGuest(false);
    setMemories([]);
    await Promise.all([
      storage.remove(KEYS.ACCESS_TOKEN),
      storage.remove(KEYS.REFRESH_TOKEN),
      storage.remove(KEYS.USER),
      storage.remove(KEYS.OFFLINE_GUEST),
    ]);
    setActiveTab('dashboard');
  };

  const updateBackendUrl = async (url: string) => {
    const cleaned = normalizeBaseUrl(url);
    await storage.setString(KEYS.BASE_URL, cleaned);
    apiClient.configure({ baseUrl: cleaned });
    await refreshDiagnostics(cleaned);
  };

  const updateSettings = async (patch: Partial<AssistantSettings>) => {
    const next = { ...settings, ...patch };
    setSettings(next);
    await storage.setJson(KEYS.SETTINGS, next);
    if (accessTokenRef.current && apiClient.isConfigured()) {
      try {
        await goluApi.updateVoiceSettings({
          language: next.language,
          voice_gender: next.voiceGender,
          speech_speed: next.speechSpeed,
          response_style: next.responseStyle,
        });
        await goluApi.updateAssistantSettings({
          greeting_message: next.greetingMessage,
          keep_conversation_history: next.keepHistory,
        });
      } catch {
        // Local preferences remain saved
      }
    }
  };

  const updateProfile = async (payload: {
    full_name: string;
    preferred_title: string;
    preferred_language: AssistantSettings['language'];
  }) => {
    const updated = await goluApi.updateProfile(payload);
    setUser(updated);
    await storage.setJson(KEYS.USER, updated);
    await updateSettings({ language: updated.preferred_language });
  };

  const addLocalNote = useCallback(async (content: string) => {
    const clean = content.trim();
    if (!clean) return;
    const note: LocalNote = { id: makeId('note'), content: clean, createdAt: Date.now() };
    setLocalNotes((prev) => {
      const next = [note, ...prev].slice(0, 100);
      void storage.setJson(KEYS.NOTES, next);
      return next;
    });
  }, []);

  const deleteLocalNote = async (id: string) => {
    const next = localNotes.filter((n) => n.id !== id);
    setLocalNotes(next);
    await storage.setJson(KEYS.NOTES, next);
  };

  const appendChatMessage = useCallback(
    (msg: ChatMessage, persist: boolean) => {
      setChatMessages((prev) => {
        const next = [...prev, msg].slice(-100);
        if (persist) {
          void storage.setJson(KEYS.CHAT, next);
        }
        return next;
      });
    },
    []
  );

  const speakIfAuto = useCallback(
    (text: string) => {
      if (!settings.autoSpeak) return;
      voiceService.speak({
        text,
        language: settings.language,
        speed: settings.speechSpeed,
        gender: settings.voiceGender,
        onStart: () => setIsSpeaking(true),
        onEnd: () => setIsSpeaking(false),
      });
    },
    [settings.autoSpeak, settings.language, settings.speechSpeed, settings.voiceGender]
  );

  const sendChatMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || chatBusy) return;

    void triggerHapticTap();
    setChatBusy(true);
    setVoiceError(null);

    const userMessage: ChatMessage = {
      id: makeId('u'),
      role: 'user',
      text: trimmed,
      timestamp: Date.now(),
      route: 'OFFLINE_ENGINE',
    };
    appendChatMessage(userMessage, settings.keepHistory);

    try {
      const offlineEval = evaluateOfflineCommand({
        input: trimmed,
        language: settings.language,
        localNotes,
      });

      if (offlineEval.handled) {
        if (offlineEval.saveNoteContent) {
          await addLocalNote(offlineEval.saveNoteContent);
        }
        if (offlineEval.startTimerSeconds) {
          setTimerRemainingSec(offlineEval.startTimerSeconds);
          setTimerRunning(true);
        }
        if (offlineEval.pendingAction) {
          setPendingConfirmation(offlineEval.pendingAction);
        }
        const assistantMsg: ChatMessage = {
          id: makeId('a'),
          role: 'assistant',
          text: offlineEval.reply,
          timestamp: Date.now(),
          route: offlineEval.pendingAction ? 'ANDROID_ACTION' : 'OFFLINE_ENGINE',
          provider: 'offline',
          pendingAction: offlineEval.pendingAction,
        };
        appendChatMessage(assistantMsg, settings.keepHistory);
        appendActivity('Offline Command', trimmed, assistantMsg.route);
        speakIfAuto(offlineEval.reply);
        return;
      }

      const onlineNow = await checkDeviceOnline();
      if (!onlineNow || !apiClient.isConfigured() || !accessTokenRef.current) {
        const reasonPrefix = !onlineNow
          ? buildHonestOfflineBoundary(settings.language)
          : !apiClient.isConfigured()
            ? 'Boss, Online Gemini AI ke liye Settings mein Backend HTTPS URL configure karein. Tab tak Offline Mode commands aur local notes active hain!'
            : 'Boss, Online Gemini AI se baat karne ke liye Profile tab mein sign in karein. Offline commands bina login ke kaam kar rahe hain!';
        const assistantMsg: ChatMessage = {
          id: makeId('a'),
          role: 'assistant',
          text: reasonPrefix,
          timestamp: Date.now(),
          route: 'OFFLINE_ENGINE',
          provider: 'offline',
        };
        appendChatMessage(assistantMsg, settings.keepHistory);
        appendActivity('Offline Notice', trimmed, 'OFFLINE_ENGINE');
        speakIfAuto(reasonPrefix);
        return;
      }

      const historyPayload: ConversationTurnInput[] = settings.keepHistory
        ? chatMessages
            .filter((m) => !m.isError)
            .slice(-10)
            .map((m) => ({ role: m.role, content: m.text.slice(0, 1800) }))
        : [];

      const res = await goluApi.chat({
        message: trimmed,
        language: settings.language,
        response_style: settings.responseStyle,
        session_id: settings.keepHistory ? sessionIdRef.current : null,
        history: historyPayload,
      });

      const route: RoutingTarget =
        res.route === 'OFFLINE_ENGINE' ? 'OFFLINE_ENGINE' : 'ONLINE_AI_BACKEND';
      const assistantMsg: ChatMessage = {
        id: makeId('a'),
        role: 'assistant',
        text: res.reply,
        timestamp: Date.now(),
        route,
        provider: res.provider,
      };
      appendChatMessage(assistantMsg, settings.keepHistory);
      appendActivity(`GOLU (${res.provider.toUpperCase()})`, trimmed, route);
      speakIfAuto(res.reply);
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : 'Online AI request failed. Offline tools remain ready.';
      const errMsg: ChatMessage = {
        id: makeId('e'),
        role: 'assistant',
        text: msg,
        timestamp: Date.now(),
        route: 'ONLINE_AI_BACKEND',
        isError: true,
      };
      appendChatMessage(errMsg, settings.keepHistory);
    } finally {
      setChatBusy(false);
    }
  };

  const clearChatHistory = async () => {
    setChatMessages([]);
    await storage.remove(KEYS.CHAT);
    const oldSession = sessionIdRef.current;
    sessionIdRef.current = makeId('sess');
    if (accessTokenRef.current && apiClient.isConfigured()) {
      try {
        await goluApi.clearAiContext(oldSession);
      } catch {
        // Local history already cleared
      }
    }
  };

  const toggleVoiceListening = () => {
    setVoiceError(null);
    if (isListening) {
      voiceService.stopListening();
      setIsListening(false);
      return;
    }
    voiceService.stopSpeaking();
    setIsSpeaking(false);
    setPartialTranscript('');
    setIsListening(true);

    voiceService.startListening({
      language: settings.language,
      onPartial: (partial) => setPartialTranscript(partial),
      onFinal: (finalText) => {
        setPartialTranscript('');
        setActiveTab('chat');
        void sendChatMessage(finalText);
      },
      onError: (errText) => setVoiceError(errText),
      onEnd: () => setIsListening(false),
    });
  };

  const stopVoicePlayback = () => {
    voiceService.stopSpeaking();
    setIsSpeaking(false);
  };

  const confirmPendingAction = () => {
    const action = pendingConfirmation;
    setPendingConfirmation(null);
    if (!action) return;
    if (action.type === 'CALL') {
      const cleanNumber = action.phoneOrName.replace(/[^0-9+*#]/g, '');
      const href = `tel:${encodeURIComponent(cleanNumber || action.phoneOrName)}`;
      window.open(href, '_system');
      appendActivity('Phone Dialer Opened', action.target, 'ANDROID_ACTION');
    } else if (action.type === 'WHATSAPP') {
      const digits = action.recipient.replace(/[^0-9]/g, '');
      const textParam = encodeURIComponent(action.message);
      const url = digits.length >= 6 ? `https://wa.me/${digits}?text=${textParam}` : `https://wa.me/?text=${textParam}`;
      window.open(url, '_blank', 'noopener,noreferrer');
      appendActivity('WhatsApp Opened', action.recipient, 'ANDROID_ACTION');
    }
  };

  const dismissPendingAction = () => {
    setPendingConfirmation(null);
  };

  // Daily Life actions (Cloud synced when signed in + Local cache always updated)
  const addTask = async (title: string, priority: 'LOW' | 'MEDIUM' | 'HIGH') => {
    const clean = title.trim();
    if (!clean) return;
    let created: TaskItem | null = null;
    if (accessTokenRef.current && apiClient.isConfigured()) {
      try {
        created = await goluApi.createTask({ title: clean, priority });
      } catch {
        created = null;
      }
    }
    const item: TaskItem =
      created ?? {
        id: makeId('task'),
        title: clean,
        priority,
        is_completed: false,
        created_at: new Date().toISOString(),
      };
    const next = [item, ...tasks];
    setTasks(next);
    await storage.setJson(KEYS.TASKS, next);
  };

  const toggleTask = async (id: string) => {
    const existing = tasks.find((t) => t.id === id);
    if (!existing) return;
    const targetState = !existing.is_completed;
    const next = tasks.map((t) => (t.id === id ? { ...t, is_completed: targetState } : t));
    setTasks(next);
    await storage.setJson(KEYS.TASKS, next);
    if (accessTokenRef.current && apiClient.isConfigured() && !id.startsWith('task-')) {
      try {
        await goluApi.updateTask(id, { is_completed: targetState });
      } catch {
        // Ignore transient offline sync errors
      }
    }
  };

  const deleteTask = async (id: string) => {
    const next = tasks.filter((t) => t.id !== id);
    setTasks(next);
    await storage.setJson(KEYS.TASKS, next);
    if (accessTokenRef.current && apiClient.isConfigured() && !id.startsWith('task-')) {
      try {
        await goluApi.deleteTask(id);
      } catch {
        // Ignore
      }
    }
  };

  const addReminder = async (title: string, remindAt: string, notes = '') => {
    const clean = title.trim();
    if (!clean || !remindAt) return;
    const isoDate = new Date(remindAt).toISOString();
    let created: ReminderItem | null = null;
    if (accessTokenRef.current && apiClient.isConfigured()) {
      try {
        created = await goluApi.createReminder({ title: clean, notes, remind_at: isoDate });
      } catch {
        created = null;
      }
    }
    const item: ReminderItem =
      created ?? {
        id: makeId('rem'),
        title: clean,
        notes,
        remind_at: isoDate,
        timezone_name: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
        recurrence: 'NONE',
        is_completed: false,
        notify_enabled: true,
        created_at: new Date().toISOString(),
      };
    const next = [item, ...reminders];
    setReminders(next);
    await storage.setJson(KEYS.REMINDERS, next);
  };

  const toggleReminder = async (id: string) => {
    const existing = reminders.find((r) => r.id === id);
    if (!existing) return;
    const nextState = !existing.is_completed;
    const next = reminders.map((r) => (r.id === id ? { ...r, is_completed: nextState } : r));
    setReminders(next);
    await storage.setJson(KEYS.REMINDERS, next);
    if (accessTokenRef.current && apiClient.isConfigured() && !id.startsWith('rem-')) {
      try {
        await goluApi.updateReminder(id, { is_completed: nextState });
      } catch {
        // Ignore
      }
    }
  };

  const deleteReminder = async (id: string) => {
    const next = reminders.filter((r) => r.id !== id);
    setReminders(next);
    await storage.setJson(KEYS.REMINDERS, next);
    if (accessTokenRef.current && apiClient.isConfigured() && !id.startsWith('rem-')) {
      try {
        await goluApi.deleteReminder(id);
      } catch {
        // Ignore
      }
    }
  };

  const addTimetableEntry = async (entry: {
    day_of_week: string;
    start_time: string;
    end_time: string;
    subject_or_activity: string;
    location: string;
  }) => {
    let created: TimetableItem | null = null;
    if (accessTokenRef.current && apiClient.isConfigured()) {
      try {
        created = await goluApi.createTimetableEntry(entry);
      } catch {
        created = null;
      }
    }
    const item: TimetableItem =
      created ?? {
        id: makeId('tt'),
        ...entry,
        created_at: new Date().toISOString(),
      };
    const next = [...timetable, item];
    setTimetable(next);
    await storage.setJson(KEYS.TIMETABLE, next);
  };

  const deleteTimetableEntry = async (id: string) => {
    const next = timetable.filter((t) => t.id !== id);
    setTimetable(next);
    await storage.setJson(KEYS.TIMETABLE, next);
    if (accessTokenRef.current && apiClient.isConfigured() && !id.startsWith('tt-')) {
      try {
        await goluApi.deleteTimetableEntry(id);
      } catch {
        // Ignore
      }
    }
  };

  const addTemplate = async (payload: {
    title: string;
    language: AssistantSettings['language'];
    body: string;
  }) => {
    let created: MessagingTemplate | null = null;
    if (accessTokenRef.current && apiClient.isConfigured()) {
      try {
        created = await goluApi.createMessagingTemplate(payload);
      } catch {
        created = null;
      }
    }
    const item: MessagingTemplate =
      created ?? {
        id: makeId('tpl'),
        ...payload,
        created_at: new Date().toISOString(),
      };
    const next = [item, ...templates];
    setTemplates(next);
    await storage.setJson(KEYS.TEMPLATES, next);
  };

  const deleteTemplate = async (id: string) => {
    const next = templates.filter((t) => t.id !== id);
    setTemplates(next);
    await storage.setJson(KEYS.TEMPLATES, next);
    if (accessTokenRef.current && apiClient.isConfigured() && !id.startsWith('tpl-')) {
      try {
        await goluApi.deleteMessagingTemplate(id);
      } catch {
        // Ignore
      }
    }
  };

  const updateMessagingPrefs = async (patch: Partial<MessagingPreferences>) => {
    const next = { ...messagingPrefs, ...patch };
    setMessagingPrefs(next);
    await storage.setJson(KEYS.MSG_PREFS, next);
    if (accessTokenRef.current && apiClient.isConfigured()) {
      try {
        await goluApi.updateMessagingPreferences(patch);
      } catch {
        // Ignore
      }
    }
  };

  const addMemory = async (category: string, content: string) => {
    const item = await goluApi.createMemory({ category, content });
    setMemories((prev) => [item, ...prev]);
  };

  const deleteMemory = async (id: string) => {
    await goluApi.deleteMemory(id);
    setMemories((prev) => prev.filter((m) => m.id !== id));
  };

  const startTimer = (seconds: number) => {
    if (seconds <= 0) return;
    setTimerRemainingSec(seconds);
    setTimerRunning(true);
  };

  const pauseTimer = () => setTimerRunning((prev) => !prev);
  const resetTimer = () => {
    setTimerRunning(false);
    setTimerRemainingSec(0);
  };

  const clearAllLocalData = async () => {
    setChatMessages([]);
    setLocalNotes([]);
    setActivityLog([]);
    setTasks([]);
    setReminders([]);
    setTimetable([]);
    await Promise.all([
      storage.remove(KEYS.CHAT),
      storage.remove(KEYS.NOTES),
      storage.remove(KEYS.ACTIVITY),
      storage.remove(KEYS.TASKS),
      storage.remove(KEYS.REMINDERS),
      storage.remove(KEYS.TIMETABLE),
    ]);
  };

  const value = useMemo<GoluContextValue>(
    () => ({
      booting,
      activeTab,
      setActiveTab,
      authMode,
      setAuthMode,
      user,
      isOfflineGuest,
      isAuthenticated: Boolean(user && accessTokenRef.current),
      settings,
      diagnostics,
      chatMessages,
      chatBusy,
      isListening,
      isSpeaking,
      partialTranscript,
      voiceError,
      localNotes,
      activityLog,
      tasks,
      reminders,
      timetable,
      templates,
      messagingPrefs,
      memories,
      pendingConfirmation,
      timerRemainingSec,
      timerRunning,
      login,
      signup,
      enterOfflineGuestMode,
      logout,
      refreshDiagnostics: () => refreshDiagnostics(),
      updateBackendUrl,
      updateSettings,
      updateProfile,
      sendChatMessage,
      clearChatHistory,
      toggleVoiceListening,
      stopVoicePlayback,
      confirmPendingAction,
      dismissPendingAction,
      addLocalNote,
      deleteLocalNote,
      addTask,
      toggleTask,
      deleteTask,
      addReminder,
      toggleReminder,
      deleteReminder,
      addTimetableEntry,
      deleteTimetableEntry,
      addTemplate,
      deleteTemplate,
      updateMessagingPrefs,
      addMemory,
      deleteMemory,
      startTimer,
      pauseTimer,
      resetTimer,
      clearAllLocalData,
    }),
    [
      booting,
      activeTab,
      authMode,
      user,
      isOfflineGuest,
      settings,
      diagnostics,
      chatMessages,
      chatBusy,
      isListening,
      isSpeaking,
      partialTranscript,
      voiceError,
      localNotes,
      activityLog,
      tasks,
      reminders,
      timetable,
      templates,
      messagingPrefs,
      memories,
      pendingConfirmation,
      timerRemainingSec,
      timerRunning,
      refreshDiagnostics,
      addLocalNote,
    ]
  );

  return <GoluContext.Provider value={value}>{children}</GoluContext.Provider>;
};

export function useGolu(): GoluContextValue {
  const ctx = useContext(GoluContext);
  if (!ctx) {
    throw new Error('useGolu must be used inside GoluProvider');
  }
  return ctx;
}
