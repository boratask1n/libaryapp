/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { auth } from './lib/firebase';
import AuthScreen from './components/AuthScreen';
import LibraryDashboard from './components/LibraryDashboard';
import ErrorBoundary from './components/ErrorBoundary';
import { Loader2 } from 'lucide-react';

function AppContent() {
  const [user, setUser] = useState<User | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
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
    return <AuthScreen />;
  }

  return <LibraryDashboard user={user} />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <AppContent />
    </ErrorBoundary>
  );
}
