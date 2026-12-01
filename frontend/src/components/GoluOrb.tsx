import React from 'react';
import { Mic, MicOff, Volume2 } from 'lucide-react';

interface GoluOrbProps {
  isListening: boolean;
  isBusy: boolean;
  isSpeaking: boolean;
  onPress: () => void;
}

export const GoluOrb: React.FC<GoluOrbProps> = ({
  isListening,
  isBusy,
  isSpeaking,
  onPress,
}) => {
  return (
    <div className="flex flex-col items-center justify-center py-2">
      <button
        type="button"
        onClick={onPress}
        aria-label={isListening ? 'Stop voice listening' : 'Tap to speak with GOLU'}
        className={`relative w-32 h-32 rounded-full flex items-center justify-center transition-transform active:scale-95 focus:outline-none ${
          isListening
            ? 'bg-gradient-to-br from-cyan-400 to-blue-600 animate-orb'
            : isSpeaking
              ? 'bg-gradient-to-br from-emerald-400 to-cyan-500 animate-orb'
              : 'bg-gradient-to-br from-blue-600 via-indigo-600 to-cyan-500 shadow-orb'
        }`}
      >
        <span
          className={`absolute inset-2 rounded-full border-2 ${
            isListening || isBusy
              ? 'border-white/70 animate-ping'
              : 'border-white/30'
          }`}
        />
        <div className="relative z-10 flex flex-col items-center text-white">
          {isSpeaking ? (
            <Volume2 className="w-10 h-10" />
          ) : isListening ? (
            <Mic className="w-10 h-10" />
          ) : (
            <Mic className="w-9 h-9" />
          )}
          <span className="text-[11px] font-bold tracking-wider mt-1 uppercase">
            {isListening ? 'Listening' : isBusy ? 'Thinking' : isSpeaking ? 'Speaking' : 'Tap Mic'}
          </span>
        </div>
      </button>
      {isListening && (
        <div className="mt-2 inline-flex items-center gap-1 text-xs text-cyan-500 dark:text-cyan-300 font-medium">
          <MicOff className="w-3.5 h-3.5" />
          Tap orb again to stop
        </div>
      )}
    </div>
  );
};
