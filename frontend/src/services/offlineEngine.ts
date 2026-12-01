import type {
  GoluLanguage,
  LocalNote,
  PendingConfirmationAction,
} from '../types/golu';

export interface OfflineEvaluation {
  handled: boolean;
  reply: string;
  pendingAction?: PendingConfirmationAction;
  saveNoteContent?: string;
  startTimerSeconds?: number;
  isHonestOfflineNotice?: boolean;
}

function formatNowTime(): string {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatNowDate(): string {
  return new Date().toLocaleDateString([], {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
}

// Safe recursive-descent math evaluator (+, -, *, /, parentheses) without eval()
function evaluateArithmetic(expr: string): number | null {
  const sanitized = expr.replace(/\s+/g, '');
  if (!sanitized || !/^[0-9+\-*/().]+$/.test(sanitized)) {
    return null;
  }

  let idx = 0;
  const parseExpr = (): number | null => {
    let left = parseTerm();
    if (left === null) return null;
    while (idx < sanitized.length && (sanitized[idx] === '+' || sanitized[idx] === '-')) {
      const op = sanitized[idx++];
      const right = parseTerm();
      if (right === null) return null;
      left = op === '+' ? left + right : left - right;
    }
    return left;
  };

  const parseTerm = (): number | null => {
    let left = parseFactor();
    if (left === null) return null;
    while (idx < sanitized.length && (sanitized[idx] === '*' || sanitized[idx] === '/')) {
      const op = sanitized[idx++];
      const right = parseFactor();
      if (right === null) return null;
      if (op === '/') {
        if (right === 0) return null;
        left /= right;
      } else {
        left *= right;
      }
    }
    return left;
  };

  const parseFactor = (): number | null => {
    if (idx >= sanitized.length) return null;
    if (sanitized[idx] === '+') {
      idx += 1;
      return parseFactor();
    }
    if (sanitized[idx] === '-') {
      idx += 1;
      const val = parseFactor();
      return val === null ? null : -val;
    }
    if (sanitized[idx] === '(') {
      idx += 1;
      const val = parseExpr();
      if (val === null || sanitized[idx] !== ')') return null;
      idx += 1;
      return val;
    }
    const start = idx;
    while (idx < sanitized.length && /[0-9.]/.test(sanitized[idx])) {
      idx += 1;
    }
    if (start === idx) return null;
    const num = Number(sanitized.slice(start, idx));
    return Number.isFinite(num) ? num : null;
  };

  const result = parseExpr();
  if (result === null || idx !== sanitized.length || !Number.isFinite(result)) {
    return null;
  }
  return result;
}

function parseTimerSeconds(lower: string): number | null {
  const minMatch = lower.match(/(\d+)\s*(min|mins|minute|minutes|m)\b/);
  if (minMatch) return Number(minMatch[1]) * 60;
  const secMatch = lower.match(/(\d+)\s*(sec|secs|second|seconds|s)\b/);
  if (secMatch) return Number(secMatch[1]);
  const hrMatch = lower.match(/(\d+)\s*(hr|hrs|hour|hours|ghanta|ghante)\b/);
  if (hrMatch) return Number(hrMatch[1]) * 3600;
  return null;
}

export function buildHonestOfflineBoundary(language: GoluLanguage): string {
  switch (language) {
    case 'Hindi':
      return 'बॉस, अभी इंटरनेट या बैकएंड कनेक्शन उपलब्ध नहीं है। Gemini AI ऑफ़लाइन काम नहीं करता। ऑफ़लाइन मोड में मैं समय/तारीख, गणित, टाइमर, लोकल नोट्स सेव/पढ़ना और कॉल/WhatsApp ड्राफ्ट (कन्फर्मेशन के साथ) चला सकता हूँ।';
    case 'English':
      return 'Boss, you are in Offline Mode right now. Gemini AI requires an active backend connection and does not run offline. Locally, I can check time/date, solve math, start countdown timers, save/read local notes, and prepare calls or WhatsApp drafts with confirmation.';
    case 'Hinglish':
    default:
      return 'Boss, abhi aap Offline Mode mein hain. Gemini AI sirf Online Mode mein chalta hai (offline mein fake nahi karta). Offline mein main time/date, math, countdown timer, local notes save/read, aur WhatsApp/Call (confirmation ke saath) chala sakta hoon!';
  }
}

export function evaluateOfflineCommand(options: {
  input: string;
  language: GoluLanguage;
  localNotes: LocalNote[];
}): OfflineEvaluation {
  const raw = options.input.trim();
  const lower = raw.toLowerCase();

  // 1. Timer command
  if (lower.includes('timer')) {
    const seconds = parseTimerSeconds(lower);
    if (seconds && seconds > 0) {
      const mins = Math.floor(seconds / 60);
      const rem = seconds % 60;
      const label = mins > 0 ? `${mins}m ${rem}s` : `${rem}s`;
      return {
        handled: true,
        startTimerSeconds: seconds,
        reply: `Boss, ${label} ka countdown timer Daily Life panel mein start kar diya hai!`,
      };
    }
  }

  // 2. Local note save
  const savePrefixes = ['save note ', 'add note ', 'note likho ', 'note save karo ', 'yaad rakhna '];
  for (const prefix of savePrefixes) {
    if (lower.startsWith(prefix) || lower.includes(` ${prefix}`)) {
      const idx = lower.indexOf(prefix);
      const content = raw.slice(idx + prefix.length).trim();
      if (content.length >= 2) {
        return {
          handled: true,
          saveNoteContent: content,
          reply: `Boss, note locally save kar liya: "${content}"`,
        };
      }
    }
  }

  // 3. Read local notes
  if (
    lower.includes('show note') ||
    lower.includes('my notes') ||
    lower.includes('notes dikhao') ||
    lower.includes('read notes')
  ) {
    if (options.localNotes.length === 0) {
      return {
        handled: true,
        reply: 'Boss, abhi koi local note saved nahi hai. Boliye "save note ..." ya Daily Life tab mein add karein.',
      };
    }
    const listText = options.localNotes
      .slice(0, 6)
      .map((n, i) => `${i + 1}. ${n.content}`)
      .join('\n');
    return {
      handled: true,
      reply: `Boss, aapke local notes (${options.localNotes.length}):\n${listText}`,
    };
  }

  // 4. WhatsApp draft with confirmation
  if (lower.includes('whatsapp') || lower.startsWith('message ')) {
    const digits = raw.replace(/[^0-9+]/g, '');
    return {
      handled: true,
      reply: 'Boss, WhatsApp message open karne se pehle confirmation zaroori hai. Confirm karein?',
      pendingAction: {
        type: 'WHATSAPP',
        recipient: digits.length >= 6 ? digits : 'Contact',
        message: raw.replace(/^whatsapp\s*/i, '').trim() || 'Namaste! Sent via GOLU AI.',
      },
    };
  }

  // 5. Phone call with confirmation
  if (lower.startsWith('call ') || lower.includes('call karo')) {
    const target = raw.replace(/^call\s*/i, '').replace(/call karo/gi, '').trim() || 'Contact';
    return {
      handled: true,
      reply: `Boss, "${target}" ko dial karne se pehle confirmation zaroori hai.`,
      pendingAction: {
        type: 'CALL',
        target,
        phoneOrName: target,
      },
    };
  }

  // 6. Time & Date
  if (
    lower.includes('time') ||
    lower.includes('samay') ||
    lower.includes('kitne baje')
  ) {
    return {
      handled: true,
      reply: `Boss, abhi time ${formatNowTime()} hua hai.`,
    };
  }

  if (lower.includes('date') || lower.includes('aaj kya din') || lower.includes('tarikh')) {
    return {
      handled: true,
      reply: `Boss, aaj ${formatNowDate()} hai.`,
    };
  }

  // 7. Math calculation
  const mathCandidate = raw.replace(/calculate|calc|solve|equals|=|\?/gi, '').trim();
  const mathVal = evaluateArithmetic(mathCandidate);
  if (mathVal !== null && /[+\-*/]/.test(mathCandidate)) {
    const formatted = Number.isInteger(mathVal) ? String(mathVal) : mathVal.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
    return {
      handled: true,
      reply: `Boss, ${mathCandidate} = ${formatted}`,
    };
  }

  // 8. Predefined greetings & capability help
  if (/^(hi|hello|hey|namaste|hey golu|hello golu)\b/.test(lower)) {
    return {
      handled: true,
      reply:
        options.language === 'Hindi'
          ? 'नमस्ते बॉस! बताइए आज मैं आपकी क्या मदद कर सकता हूँ?'
          : 'Namaste Boss! Bataiye aaj main aapki kya madad kar sakta hoon?',
    };
  }

  if (lower.includes('what can you do') || lower.includes('help') || lower.includes('kya kar sakte')) {
    return {
      handled: true,
      reply:
        'Boss, Online Mode mein main Gemini AI conversations aur web search karta hoon. Offline Mode mein timers, local notes, time/date, math, aur confirmed calls/WhatsApp drafts chala sakta hoon!',
    };
  }

  return {
    handled: false,
    reply: '',
  };
}
