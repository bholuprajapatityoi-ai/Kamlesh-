export type AppTab =
  | 'dashboard'
  | 'chat'
  | 'messaging'
  | 'daily'
  | 'profile'
  | 'settings';

export type AuthScreenMode = 'login' | 'signup';

export type GoluLanguage = 'Hinglish' | 'Hindi' | 'English';

export type GoluResponseStyle = 'Playful Boss Mode' | 'Concise' | 'Detailed';

export type VoiceGender = 'Female' | 'Male';

export type RoutingTarget = 'ONLINE_AI_BACKEND' | 'OFFLINE_ENGINE' | 'ANDROID_ACTION';

export type ConnectionPhase =
  | 'CHECKING'
  | 'ONLINE'
  | 'OFFLINE'
  | 'UNCONFIGURED'
  | 'ERROR';

export interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  preferred_title: string;
  preferred_language: GoluLanguage;
  is_verified: boolean;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  refresh_token: string;
  token_type: string;
  expires_in: number;
  user: UserProfile;
}

export interface MessageResponse {
  message: string;
}

export interface SystemHealthResponse {
  status: string;
  backend_ok?: boolean;
  database_ok?: boolean;
  missing_config?: string[];
  app?: string;
  version?: string;
}

export interface DatabaseHealthResponse {
  status: string;
  database_ok?: boolean;
  database_engine?: string;
  latency_ms?: number;
  database?: string;
}

export interface SystemStatusResponse {
  app: string;
  version: string;
  environment: string;
  database_status: string;
  redis_status: string;
  openai_configured?: boolean;
  ai_configured?: boolean;
  gemini_configured?: boolean;
  ai_provider?: string;
  search_configured?: boolean;
  email_delivery_configured: boolean;
  missing_config: string[];
}

export interface AiStatusResponse {
  online_ai_configured: boolean;
  provider: string;
  model: string;
  offline_engine_ready: boolean;
  search_configured: boolean;
}

export interface ConversationTurnInput {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiChatResponse {
  reply: string;
  route: string;
  intent: string;
  session_id: string;
  requires_confirmation: boolean;
  provider: string;
  model?: string | null;
  prompt_tokens: number;
  completion_tokens: number;
  total_tokens: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  route: RoutingTarget;
  provider?: string;
  isError?: boolean;
  pendingAction?: PendingConfirmationAction;
}

export type PendingConfirmationAction =
  | { type: 'CALL'; target: string; phoneOrName: string }
  | { type: 'WHATSAPP'; recipient: string; message: string };

export interface LocalNote {
  id: string;
  content: string;
  createdAt: number;
}

export interface ActivityLogItem {
  id: string;
  title: string;
  subtitle: string;
  route: RoutingTarget;
  timestamp: number;
}

export interface TaskItem {
  id: string;
  title: string;
  priority: 'LOW' | 'MEDIUM' | 'HIGH';
  due_date?: string | null;
  is_completed: boolean;
  created_at: string;
  updated_at?: string;
}

export interface ReminderItem {
  id: string;
  title: string;
  notes: string;
  remind_at: string;
  timezone_name: string;
  recurrence: string;
  is_completed: boolean;
  notify_enabled: boolean;
  created_at: string;
}

export interface TimetableItem {
  id: string;
  day_of_week: string;
  start_time: string;
  end_time: string;
  subject_or_activity: string;
  location: string;
  created_at: string;
}

export interface MessagingTemplate {
  id: string;
  title: string;
  language: GoluLanguage;
  body: string;
  created_at: string;
}

export interface MessagingPreferences {
  default_language: GoluLanguage;
  always_confirm_before_open: boolean;
  signature_text: string;
}

export interface MemoryItem {
  id: string;
  user_id?: string;
  category: string;
  content: string;
  family_shared: boolean;
  created_at: string;
}

export interface AssistantSettings {
  language: GoluLanguage;
  responseStyle: GoluResponseStyle;
  voiceGender: VoiceGender;
  speechSpeed: number;
  autoSpeak: boolean;
  keepHistory: boolean;
  darkTheme: boolean;
  greetingMessage: string;
}

export interface BackendDiagnostics {
  phase: ConnectionPhase;
  baseUrl: string;
  isDeviceOnline: boolean;
  isBackendReachable: boolean;
  isDatabaseConnected: boolean;
  aiConfigured: boolean;
  aiProvider: string;
  aiModel: string;
  searchConfigured: boolean;
  summary: string;
  detail: string;
  lastCheckedAt?: number;
}
