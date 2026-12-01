import React from 'react';
import { CalendarCheck2, Home, MessageSquare, Send, User } from 'lucide-react';
import { useGolu } from '../context/GoluContext';
import type { AppTab } from '../types/golu';

const NAV_ITEMS: Array<{ id: AppTab; label: string; icon: React.ReactNode }> = [
  { id: 'dashboard', label: 'Home', icon: <Home className="w-5 h-5" /> },
  { id: 'chat', label: 'AI Chat', icon: <MessageSquare className="w-5 h-5" /> },
  { id: 'messaging', label: 'Messages', icon: <Send className="w-5 h-5" /> },
  { id: 'daily', label: 'Daily', icon: <CalendarCheck2 className="w-5 h-5" /> },
  { id: 'profile', label: 'Profile', icon: <User className="w-5 h-5" /> },
];

export const BottomNav: React.FC = () => {
  const { activeTab, setActiveTab } = useGolu();

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 inset-x-0 z-30 safe-bottom bg-white/95 dark:bg-[#091224]/95 backdrop-blur-lg border-t border-slate-200 dark:border-slate-800"
    >
      <div className="max-w-md mx-auto grid grid-cols-5 gap-1 px-2 pt-1.5 pb-1">
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`flex flex-col items-center justify-center min-h-[50px] rounded-xl transition active:scale-95 ${
                active
                  ? 'text-blue-600 dark:text-cyan-400 bg-blue-50 dark:bg-cyan-500/10 font-semibold'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
              }`}
            >
              {item.icon}
              <span className="text-[11px] mt-0.5 leading-none">{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
