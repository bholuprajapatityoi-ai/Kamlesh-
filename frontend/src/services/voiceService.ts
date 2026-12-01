import type { GoluLanguage, VoiceGender } from '../types/golu';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export function languageToLocale(language: GoluLanguage): string {
  switch (language) {
    case 'Hindi':
      return 'hi-IN';
    case 'English':
      return 'en-US';
    case 'Hinglish':
    default:
      return 'en-IN';
  }
}

export class VoiceService {
  private recognition: SpeechRecognitionLike | null = null;

  isRecognitionSupported(): boolean {
    return typeof window !== 'undefined' && getSpeechRecognitionCtor() !== null;
  }

  isSpeechSupported(): boolean {
    return typeof window !== 'undefined' && 'speechSynthesis' in window;
  }

  startListening(options: {
    language: GoluLanguage;
    onPartial: (text: string) => void;
    onFinal: (text: string) => void;
    onError: (message: string) => void;
    onEnd: () => void;
  }): void {
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      options.onError(
        'Voice input is not supported in this browser/WebView. Use the text input box or install Google Speech Services on Android.'
      );
      options.onEnd();
      return;
    }

    this.stopListening();
    const rec = new Ctor();
    rec.lang = languageToLocale(options.language);
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.continuous = false;

    let finalTranscript = '';

    rec.onresult = (event) => {
      let interim = '';
      for (let i = 0; i < event.results.length; i += 1) {
        const res = event.results[i];
        const transcript = res[0]?.transcript ?? '';
        if (res.isFinal) {
          finalTranscript += `${transcript} `;
        } else {
          interim += transcript;
        }
      }
      const combined = (finalTranscript || interim).trim();
      if (combined) {
        options.onPartial(combined);
      }
      if (finalTranscript.trim()) {
        options.onFinal(finalTranscript.trim());
      }
    };

    rec.onerror = (event) => {
      const code = event.error || 'unknown';
      const friendly =
        code === 'not-allowed'
          ? 'Microphone permission denied. Allow mic access in browser or Android app settings.'
          : code === 'no-speech'
            ? 'No speech detected. Tap mic and speak clearly.'
            : code === 'network'
              ? 'Voice recognition needs network or an offline Android speech pack.'
              : `Voice recognition error: ${code}`;
      options.onError(friendly);
    };

    rec.onend = () => {
      this.recognition = null;
      options.onEnd();
    };

    try {
      this.recognition = rec;
      rec.start();
    } catch {
      this.recognition = null;
      options.onError('Could not start microphone listener.');
      options.onEnd();
    }
  }

  stopListening(): void {
    if (this.recognition) {
      try {
        this.recognition.stop();
      } catch {
        // Ignore
      }
      this.recognition = null;
    }
  }

  speak(options: {
    text: string;
    language: GoluLanguage;
    speed: number;
    gender: VoiceGender;
    onStart?: () => void;
    onEnd?: () => void;
  }): void {
    if (!this.isSpeechSupported() || !options.text.trim()) {
      options.onEnd?.();
      return;
    }

    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(options.text.slice(0, 600));
      const locale = languageToLocale(options.language);
      utterance.lang = locale;
      utterance.rate = Math.min(1.6, Math.max(0.6, options.speed));
      utterance.pitch = options.gender === 'Female' ? 1.08 : 0.92;

      const voices = window.speechSynthesis.getVoices();
      const matched = voices.find((v) =>
        v.lang.toLowerCase().startsWith(locale.split('-')[0].toLowerCase())
      );
      if (matched) {
        utterance.voice = matched;
      }

      utterance.onstart = () => options.onStart?.();
      utterance.onend = () => options.onEnd?.();
      utterance.onerror = () => options.onEnd?.();
      window.speechSynthesis.speak(utterance);
    } catch {
      options.onEnd?.();
    }
  }

  stopSpeaking(): void {
    if (this.isSpeechSupported()) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }
}

export const voiceService = new VoiceService();
