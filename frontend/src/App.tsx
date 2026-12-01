import React from 'react';
import { BottomNav } from './components/BottomNav';
import { ConfirmationModal } from './components/ConfirmationModal';
import { LoadingSpinner } from './components/LoadingSpinner';
import { StatusHeader } from './components/StatusHeader';
import { GoluProvider, useGolu } from './context/GoluContext';
import { ChatVoicePage } from './pages/ChatVoicePage';
import { DailyLifePage } from './pages/DailyLifePage';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';
import { MessagingPage } from './pages/MessagingPage';
import { ProfilePage } from './pages/ProfilePage';
import { SettingsPage } from './pages/SettingsPage';
import { SignupPage } from './pages/SignupPage';

const AppShell: React.FC = () => {
  const { booting, isAuthenticated, isOfflineGuest, authMode, activeTab } = useGolu();

  if (booting) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-slate-50 dark:bg-[#050B18]">
        <LoadingSpinner label="Initializing GOLU AI..." />
      </div>
    );
  }

  if (!isAuthenticated && !isOfflineGuest) {
    return (
      <div className="min-h-dvh bg-slate-50 dark:bg-[#050B18]">
        {authMode === 'login' ? <LoginPage /> : <SignupPage />}
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-slate-50 dark:bg-[#050B18] text-slate-900 dark:text-slate-100">
      <StatusHeader />
      <main className="max-w-md mx-auto px-4 pt-3">
        {activeTab === 'dashboard' && <DashboardPage />}
        {activeTab === 'chat' && <ChatVoicePage />}
        {activeTab === 'messaging' && <MessagingPage />}
        {activeTab === 'daily' && <DailyLifePage />}
        {activeTab === 'profile' && <ProfilePage />}
        {activeTab === 'settings' && <SettingsPage />}
      </main>
      <BottomNav />
      <ConfirmationModal />
    </div>
  );
};

export const App: React.FC = () => (
  <GoluProvider>
    <AppShell />
  </GoluProvider>
);

export default App;
