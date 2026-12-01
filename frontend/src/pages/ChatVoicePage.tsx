import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Loader2,
  Mic,
  MicOff,
  Send,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useGolu } from '../context/GoluContext';

const QUICK_PROMPTS = [
  'Time kya hua hai?',
  '5 minute ka timer lagao',
  'save note Buy groceries at 6pm',
  'show my notes',
  '245 * 18',
  'Explain quantum computing simply',
];

export const ChatVoicePage: React.FC = () => {
  const {
    chatMessages,
    chatBusy,
    sendChatMessage,
    clearChatHistory,
    isListening,
    isSpeaking,
    partialTranscript,
    voiceError,
    toggleVoiceListening,
    stopVoicePlayback,
    diagnostics,
    settings,
    updateSettings,
  } = useGolu();

  const [input, setInput] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages, chatBusy]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || chatBusy) return;
    setInput('');
    await sendChatMessage(trimmed);
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-146px)]">
      {/* Sub-header controls */}
      <div className="flex items-center justify-between gap-2 pb-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-200">
            <Bot className="w-3.5 h-3.5 text-cyan-400" />
            {diagnostics.phase === 'ONLINE' && diagnostics.aiConfigured
              ? 'Gemini Online + Offline'
              : 'Offline Command Engine'}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => {
              if (isSpeaking) stopVoicePlayback();
              void updateSettings({ autoSpeak: !settings.autoSpeak });
            }}
            className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 border ${
              settings.autoSpeak
                ? 'bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 border-cyan-500/30'
                : 'border-slate-300 dark:border-slate-700 text-slate-500'
            }`}
          >
            {settings.autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            {settings.autoSpeak ? 'TTS On' : 'TTS Off'}
          </button>

          {chatMessages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                if (confirmClear) {
                  void clearChatHistory();
                  setConfirmClear(false);
                } else {
                  setConfirmClear(true);
                }
              }}
              onBlur={() => setConfirmClear(false)}
              className="px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border border-rose-500/30 text-rose-500 inline-flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {confirmClear ? 'Tap to Confirm' : 'Clear'}
            </button>
          )}
        </div>
      </div>

      {/* Quick Prompt Chips */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-2 no-scrollbar">
        {QUICK_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => void sendChatMessage(prompt)}
            className="shrink-0 px-3 py-1.5 rounded-full bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-cyan-500/50 transition active:scale-95"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* Messages Feed */}
      <div className="flex-1 overflow-y-auto space-y-3 py-2 pr-1">
        {chatMessages.length === 0 ? (
          <div className="rounded-3xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 p-5 text-center space-y-2 mt-4">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-gradient-to-br from-blue-600 to-cyan-500 flex items-center justify-center text-white">
              <Bot className="w-6 h-6" />
            </div>
            <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
              Namaste Boss! Ask GOLU Anything
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Use voice or text in Hindi, Hinglish, or English. Online queries route to Gemini AI
              when connected; timers, local notes, math, time, and WhatsApp/call confirmations work offline too.
            </p>
          </div>
        ) : (
          chatMessages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm whitespace-pre-wrap break-words shadow-sm ${
                    isUser
                      ? 'bg-gradient-to-r from-blue-600 to-cyan-500 text-white rounded-br-sm'
                      : msg.isError
                        ? 'bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-300 rounded-bl-sm'
                        : 'bg-white dark:bg-[#0E1A35] border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 rounded-bl-sm'
                  }`}
                >
                  {msg.text}
                </div>
                <span className="text-[10px] text-slate-400 mt-1 px-1">
                  {isUser
                    ? 'You'
                    : msg.route === 'ONLINE_AI_BACKEND'
                      ? `GOLU (${msg.provider || 'Gemini'})`
                      : 'GOLU (Offline Engine)'}{' '}
                  •{' '}
                  {new Date(msg.timestamp).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
            );
          })
        )}

        {chatBusy && (
          <div className="flex items-center gap-2 text-xs text-cyan-500 font-medium px-2">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>GOLU soch raha hai...</span>
          </div>
        )}

        {voiceError && (
          <div className="text-xs text-rose-500 bg-rose-500/10 border border-rose-500/20 rounded-xl p-2.5">
            {voiceError}
          </div>
        )}

        {isListening && (
          <div className="text-xs text-cyan-500 bg-cyan-500/10 border border-cyan-500/30 rounded-xl p-2.5">
            Listening: {partialTranscript || 'Speak now...'}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <form onSubmit={handleSend} className="pt-2 flex items-center gap-2">
        <button
          type="button"
          onClick={toggleVoiceListening}
          aria-label={isListening ? 'Stop microphone' : 'Start voice input'}
          className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 transition active:scale-95 ${
            isListening
              ? 'bg-cyan-500 text-slate-950 animate-pulse'
              : 'bg-white dark:bg-[#0C162D] border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200'
          }`}
        >
          {isListening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
        </button>

        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={`Ask GOLU in ${settings.language}...`}
          className="flex-1 min-h-[48px] px-4 rounded-2xl bg-white dark:bg-[#0C162D] border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-cyan-500"
        />

        <button
          type="submit"
          disabled={!input.trim() || chatBusy}
          aria-label="Send message"
          className="w-12 h-12 rounded-2xl bg-gradient-to-r from-blue-600 to-cyan-500 text-white flex items-center justify-center shrink-0 disabled:opacity-40 transition active:scale-95"
        >
          <Send className="w-5 h-5" />
        </button>
      </form>
    </div>
  );
};
