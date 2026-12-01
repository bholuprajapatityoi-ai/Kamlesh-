import { apiClient } from './apiClient';
import type {
  AiChatResponse,
  AiStatusResponse,
  AuthResponse,
  ConversationTurnInput,
  DatabaseHealthResponse,
  GoluLanguage,
  GoluResponseStyle,
  MemoryItem,
  MessageResponse,
  MessagingPreferences,
  MessagingTemplate,
  ReminderItem,
  SystemHealthResponse,
  SystemStatusResponse,
  TaskItem,
  TimetableItem,
  UserProfile,
  VoiceGender,
} from '../types/golu';

export const goluApi = {
  // System & Health
  getHealth: () =>
    apiClient.request<SystemHealthResponse>('/api/v1/health', { skipAuth: true, timeoutMs: 30000 }),

  getDatabaseHealth: () =>
    apiClient.request<DatabaseHealthResponse>('/api/v1/health/database', {
      skipAuth: true,
      timeoutMs: 30000,
    }),

  getStatus: () =>
    apiClient.request<SystemStatusResponse>('/api/v1/status', { skipAuth: true, timeoutMs: 30000 }),

  getAiStatus: () =>
    apiClient.request<AiStatusResponse>('/api/v1/ai/status', { timeoutMs: 30000 }),

  // Authentication
  register: (payload: {
    full_name: string;
    email: string;
    password: string;
    confirm_password: string;
  }) =>
    apiClient.request<AuthResponse>('/api/v1/auth/register', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify(payload),
    }),

  login: (payload: { email: string; password: string }) =>
    apiClient.request<AuthResponse>('/api/v1/auth/login', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify(payload),
    }),

  logout: () =>
    apiClient.request<MessageResponse>('/api/v1/auth/logout', {
      method: 'POST',
    }),

  forgotPassword: (email: string) =>
    apiClient.request<MessageResponse>('/api/v1/auth/forgot-password', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify({ email }),
    }),

  getCurrentUser: () => apiClient.request<UserProfile>('/api/v1/auth/me'),

  updateProfile: (payload: {
    full_name?: string;
    preferred_title?: string;
    preferred_language?: GoluLanguage;
  }) =>
    apiClient.request<UserProfile>('/api/v1/users/me', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  // Hybrid AI Chat
  chat: (payload: {
    message: string;
    language: GoluLanguage;
    response_style: GoluResponseStyle;
    session_id?: string | null;
    history?: ConversationTurnInput[];
  }) =>
    apiClient.request<AiChatResponse>('/api/v1/ai/chat', {
      method: 'POST',
      timeoutMs: 28000,
      body: JSON.stringify(payload),
    }),

  clearAiContext: (sessionId?: string | null) =>
    apiClient.request<MessageResponse>('/api/v1/ai/context/clear', {
      method: 'POST',
      body: JSON.stringify({ session_id: sessionId ?? null }),
    }),

  // Voice & Assistant Settings
  updateVoiceSettings: (payload: {
    language?: GoluLanguage;
    voice_gender?: VoiceGender;
    speech_speed?: number;
    response_style?: GoluResponseStyle;
  }) =>
    apiClient.request('/api/v1/voice/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  updateAssistantSettings: (payload: {
    greeting_message?: string;
    keep_conversation_history?: boolean;
  }) =>
    apiClient.request('/api/v1/assistant/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  // Personal Memory
  listMemories: () =>
    apiClient.request<{ total: number; items: MemoryItem[] }>('/api/v1/memory'),

  createMemory: (payload: { category: string; content: string; explicit_user_confirmed?: boolean }) =>
    apiClient.request<MemoryItem>('/api/v1/memory', {
      method: 'POST',
      body: JSON.stringify({
        category: payload.category,
        content: payload.content,
        explicit_user_confirmed: payload.explicit_user_confirmed ?? true,
      }),
    }),

  deleteMemory: (id: string) =>
    apiClient.request<MessageResponse>(`/api/v1/memory/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Messaging / WhatsApp
  getMessagingPreferences: () =>
    apiClient.request<MessagingPreferences>('/api/v1/messaging/preferences'),

  updateMessagingPreferences: (payload: Partial<MessagingPreferences>) =>
    apiClient.request<MessagingPreferences>('/api/v1/messaging/preferences', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  listMessagingTemplates: () =>
    apiClient.request<MessagingTemplate[]>('/api/v1/messaging/templates'),

  createMessagingTemplate: (payload: {
    title: string;
    language: GoluLanguage;
    body: string;
  }) =>
    apiClient.request<MessagingTemplate>('/api/v1/messaging/templates', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteMessagingTemplate: (id: string) =>
    apiClient.request<MessageResponse>(`/api/v1/messaging/templates/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  // Daily Life Assistant
  listTasks: () => apiClient.request<TaskItem[]>('/api/v1/tasks'),

  createTask: (payload: { title: string; priority: 'LOW' | 'MEDIUM' | 'HIGH' }) =>
    apiClient.request<TaskItem>('/api/v1/tasks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateTask: (id: string, payload: { is_completed?: boolean; title?: string }) =>
    apiClient.request<TaskItem>(`/api/v1/tasks/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteTask: (id: string) =>
    apiClient.request<MessageResponse>(`/api/v1/tasks/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  listReminders: () => apiClient.request<ReminderItem[]>('/api/v1/reminders'),

  createReminder: (payload: { title: string; notes?: string; remind_at: string }) =>
    apiClient.request<ReminderItem>('/api/v1/reminders', {
      method: 'POST',
      body: JSON.stringify({
        title: payload.title,
        notes: payload.notes ?? '',
        remind_at: payload.remind_at,
        timezone_name: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
      }),
    }),

  updateReminder: (id: string, payload: { is_completed?: boolean }) =>
    apiClient.request<ReminderItem>(`/api/v1/reminders/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteReminder: (id: string) =>
    apiClient.request<MessageResponse>(`/api/v1/reminders/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),

  listTimetable: () => apiClient.request<TimetableItem[]>('/api/v1/timetable'),

  createTimetableEntry: (payload: {
    day_of_week: string;
    start_time: string;
    end_time: string;
    subject_or_activity: string;
    location?: string;
  }) =>
    apiClient.request<TimetableItem>('/api/v1/timetable', {
      method: 'POST',
      body: JSON.stringify({ ...payload, location: payload.location ?? '' }),
    }),

  deleteTimetableEntry: (id: string) =>
    apiClient.request<MessageResponse>(`/api/v1/timetable/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
};
