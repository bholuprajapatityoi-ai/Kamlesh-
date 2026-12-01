import React from 'react';
import { Loader2 } from 'lucide-react';

export const LoadingSpinner: React.FC<{ label?: string }> = ({ label = 'Loading...' }) => (
  <div className="flex flex-col items-center justify-center py-10 gap-3 text-slate-500 dark:text-slate-300">
    <Loader2 className="w-7 h-7 animate-spin text-cyan-500" />
    <span className="text-sm font-medium">{label}</span>
  </div>
);
