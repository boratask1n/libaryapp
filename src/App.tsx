/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth } from './lib/firebase';
import { signInWithPopup, signOut } from 'firebase/auth';
import { googleProvider } from './lib/firebase';
import { isAdminUser } from './lib/roles';
import AuthScreen from './components/AuthScreen';
import LibraryDashboard from './components/LibraryDashboard';
import ErrorBoundary from './components/ErrorBoundary';
import { Loader2 } from 'lucide-react';

const DASHBOARD_MODE_KEY = 'library-dashboard-mode';

function getSavedDashboardMode(): 'user' | 'admin' {
  try {
    return window.sessionStorage.getItem(DASHBOARD_MODE_KEY) === 'admin' ? 'admin' : 'user';
  } catch {
    return 'user';
  }
}

function saveDashboardMode(mode: 'user' | 'admin') {
  try {
    if (mode === 'admin') {
      window.sessionStorage.setItem(DASHBOARD_MODE_KEY, mode);
    } else {
      window.sessionStorage.removeItem(DASHBOARD_MODE_KEY);
    }
  } catch {
    // Keep the current mode in memory when browser storage is unavailable.
  }
}

function AppContent() {
  const [user, setUser] = useState<User | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [dashboardMode, setDashboardMode] = useState<'user' | 'admin'>(getSavedDashboardMode);

  const handleUserLogin = async () => {
    saveDashboardMode('user');
    setDashboardMode('user');
    await signInWithPopup(auth, googleProvider);
  };

  const handleAdminLogin = async () => {
    saveDashboardMode('admin');
    setDashboardMode('admin');
    try {
      const credential = await signInWithPopup(auth, googleProvider);
      await credential.user.reload();
      await credential.user.getIdToken(true);
      if (!isAdminUser(credential.user)) {
        saveDashboardMode('user');
        await signOut(auth);
        setDashboardMode('user');
        throw new Error('admin-not-found');
      }
    } catch (error) {
      saveDashboardMode('user');
      setDashboardMode('user');
      throw error;
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      if (!currentUser) {
        saveDashboardMode('user');
        setDashboardMode('user');
      } else if (getSavedDashboardMode() === 'admin' && isAdminUser(currentUser)) {
        setDashboardMode('admin');
      } else {
        saveDashboardMode('user');
        setDashboardMode('user');
      }
      setCheckingAuth(false);
    });

    return () => unsubscribe();
  }, []);

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#FAF7F2] flex flex-col items-center justify-center gap-3">
        <Loader2 className="w-7 h-7 animate-spin text-[#9A3412]" />
        <p className="font-serif text-sm text-[#57534E]">Kütüphane hazırlanıyor...</p>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onUserLogin={handleUserLogin} onAdminLogin={handleAdminLogin} />;
  }

  if (dashboardMode === 'admin' && !isAdminUser(user)) {
    return <AuthScreen onUserLogin={handleUserLogin} onAdminLogin={handleAdminLogin} />;
  }

  return <LibraryDashboard user={user} mode={dashboardMode} />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
