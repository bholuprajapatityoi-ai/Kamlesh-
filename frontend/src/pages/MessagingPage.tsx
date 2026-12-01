import React, { useState } from 'react';
import { Check, Copy, ExternalLink, MessageCircle, Plus, Trash2 } from 'lucide-react';
import { ErrorBanner } from '../components/ErrorBanner';
import { useGolu } from '../context/GoluContext';
import type { GoluLanguage } from '../types/golu';

export const MessagingPage: React.FC = () => {
  const {
    templates,
    messagingPrefs,
    addTemplate,
    deleteTemplate,
    updateMessagingPrefs,
    sendChatMessage,
  } = useGolu();

  const [recipient, setRecipient] = useState('');
  const [draftBody, setDraftBody] = useState('');
  const [appendSignature, setAppendSignature] = useState(true);
  const [copied, setCopied] = useState(false);

  const [tplTitle, setTplTitle] = useState('');
  const [tplLang, setTplLang] = useState<GoluLanguage>(messagingPrefs.default_language);
  const [tplBody, setTplBody] = useState('');
  const [error, setError] = useState('');

  const finalMessage =
    appendSignature && messagingPrefs.signature_text.trim()
      ? `${draftBody.trim()}\n\n${messagingPrefs.signature_text.trim()}`.trim()
      : draftBody.trim();

  const handleOpenWhatsApp = () => {
    setError('');
    if (!draftBody.trim()) {
      setError('Enter or select a message before opening WhatsApp.');
      return;
    }
    const cleanDigits = recipient.replace(/[^0-9]/g, '');
    if (messagingPrefs.always_confirm_before_open) {
      void sendChatMessage(
        `whatsapp ${cleanDigits ? cleanDigits + ' ' : ''}${finalMessage}`
      );
      return;
    }
    const encoded = encodeURIComponent(finalMessage);
    const url =
      cleanDigits.length >= 6
        ? `https://wa.me/${cleanDigits}?text=${encoded}`
        : `https://wa.me/?text=${encoded}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const handleCopy = async () => {
    if (!finalMessage) return;
    try {
      await navigator.clipboard.writeText(finalMessage);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Clipboard access blocked. Select and copy text manually.');
    }
  };

  const handleCreateTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!tplTitle.trim() || !tplBody.trim()) {
      setError('Template title and message body are required.');
      return;
    }
    await addTemplate({
      title: tplTitle.trim(),
      language: tplLang,
      body: tplBody.trim(),
    });
    setTplTitle('');
    setTplBody('');
  };

  return (
    <div className="space-y-4 pb-24">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-extrabold text-slate-900 dark:text-white">
            WhatsApp & Messaging
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Draft messages, apply quick templates, and launch WhatsApp safely.
          </p>
        </div>
        <MessageCircle className="w-6 h-6 text-emerald-500" />
      </div>

      {error && <ErrorBanner message={error} onDismiss={() => setError('')} />}

      {/* Composer Card */}
      <section className="rounded-3xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 p-4 space-y-3 shadow-glass">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
          WhatsApp Composer
        </h2>

        <div>
          <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
            Recipient Phone (optional, with country code e.g. 919876543210)
          </label>
          <input
            type="tel"
            value={recipient}
            onChange={(e) => setRecipient(e.target.value)}
            placeholder="919876543210"
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>

        <div>
          <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
            Message
          </label>
          <textarea
            rows={3}
            value={draftBody}
            onChange={(e) => setDraftBody(e.target.value)}
            placeholder="Type your message or tap a template below..."
            className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
        </div>

        <label className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
          <span>Append signature ({messagingPrefs.signature_text || 'none'})</span>
          <input
            type="checkbox"
            checked={appendSignature}
            onChange={(e) => setAppendSignature(e.target.checked)}
            className="w-4 h-4 accent-emerald-500"
          />
        </label>

        <div className="grid grid-cols-2 gap-2.5 pt-1">
          <button
            type="button"
            onClick={() => void handleCopy()}
            disabled={!finalMessage}
            className="min-h-[46px] rounded-xl border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-40"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
            {copied ? 'Copied' : 'Copy Text'}
          </button>

          <button
            type="button"
            onClick={handleOpenWhatsApp}
            className="min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 active:scale-95"
          >
            <ExternalLink className="w-4 h-4" />
            Open WhatsApp
          </button>
        </div>
      </section>

      {/* Saved Templates */}
      <section className="rounded-3xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 dark:text-white">
            Quick Message Templates
          </h2>
          <span className="text-[11px] text-slate-400">{templates.length} saved</span>
        </div>

        <div className="space-y-2">
          {templates.map((tpl) => (
            <div
              key={tpl.id}
              className="rounded-2xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-800 p-3 flex items-start justify-between gap-2"
            >
              <button
                type="button"
                onClick={() => setDraftBody(tpl.body)}
                className="text-left flex-1 min-w-0"
              >
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-900 dark:text-white">
                    {tpl.title}
                  </span>
                  <span className="px-1.5 py-0.5 rounded text-[10px] bg-cyan-500/15 text-cyan-500 font-semibold">
                    {tpl.language}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 line-clamp-2">
                  {tpl.body}
                </p>
              </button>
              <button
                type="button"
                onClick={() => void deleteTemplate(tpl.id)}
                aria-label={`Delete ${tpl.title}`}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-rose-500 hover:bg-rose-500/10 shrink-0"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>

        <form onSubmit={handleCreateTemplate} className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
            Add New Template
          </div>
          <div className="grid grid-cols-3 gap-2">
            <input
              type="text"
              value={tplTitle}
              onChange={(e) => setTplTitle(e.target.value)}
              placeholder="Title"
              className="col-span-2 min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
            />
            <select
              value={tplLang}
              onChange={(e) => setTplLang(e.target.value as GoluLanguage)}
              className="min-h-[42px] px-2 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
            >
              <option value="Hinglish">Hinglish</option>
              <option value="Hindi">Hindi</option>
              <option value="English">English</option>
            </select>
          </div>
          <input
            type="text"
            value={tplBody}
            onChange={(e) => setTplBody(e.target.value)}
            placeholder="Template message content..."
            className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
          />
          <button
            type="submit"
            className="w-full min-h-[44px] rounded-xl bg-blue-600 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Save Template
          </button>
        </form>
      </section>

      {/* Messaging Safety Preferences */}
      <section className="rounded-3xl bg-white dark:bg-[#0C162D] border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        <h2 className="text-sm font-bold text-slate-900 dark:text-white">
          Messaging Preferences
        </h2>
        <label className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
          <span>Always confirm before opening WhatsApp</span>
          <input
            type="checkbox"
            checked={messagingPrefs.always_confirm_before_open}
            onChange={(e) =>
              void updateMessagingPrefs({ always_confirm_before_open: e.target.checked })
            }
            className="w-4 h-4 accent-cyan-500"
          />
        </label>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 dark:text-slate-400 mb-1">
            Signature Text
          </label>
          <input
            type="text"
            value={messagingPrefs.signature_text}
            onChange={(e) => void updateMessagingPrefs({ signature_text: e.target.value })}
            className="w-full min-h-[42px] px-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs text-slate-900 dark:text-white"
          />
        </div>
      </section>
    </div>
  );
};
