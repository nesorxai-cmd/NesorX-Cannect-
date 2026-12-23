import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';
import { signInWithPopup, signOut as firebaseSignOut } from 'firebase/auth';
import { api, setSessionToken } from '../api/client';
import { auth, googleProvider, mapFirebaseAuthError } from '../lib/firebase';
import {
  clearAutoRestoreSession,
  runFullAutoRestoreForUser,
  syncUserProfileToCloud,
} from '../services/firestoreSync';
import type { UserAccount } from '../types';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface AppContextValue {
  user: UserAccount | null;
  hasSuperAdmin: boolean;
  googleAuthEnabled: boolean;
  authLoading: boolean;
  refreshAuth: () => Promise<void>;
  setUser: (user: UserAccount | null) => void;
  setAuthSession: (user: UserAccount | null, token?: string | null) => void;
  signInWithGoogle: () => Promise<UserAccount>;
  logout: () => Promise<void>;
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  uiLang: 'en' | 'hi';
  setUiLang: (lang: 'en' | 'hi') => void;
  notify: (message: string, type?: ToastMessage['type']) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserAccount | null>(null);
  const [googleAuthEnabled, setGoogleAuthEnabled] = useState(true);
  const [authLoading, setAuthLoading] = useState(true);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof window === 'undefined') return 'dark';
    return (localStorage.getItem('nx_theme') as 'dark' | 'light') || 'dark';
  });
  const [uiLang, setUiLang] = useState<'en' | 'hi'>(() => {
    if (typeof window === 'undefined') return 'en';
    return (localStorage.getItem('nx_lang') as 'en' | 'hi') || 'en';
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem('nx_theme', theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('nx_lang', uiLang);
  }, [uiLang]);

  const setAuthSession = useCallback((nextUser: UserAccount | null, token?: string | null) => {
    if (token !== undefined) {
      setSessionToken(token);
    } else if (!nextUser) {
      setSessionToken(null);
    }
    setUser(nextUser);
  }, []);

  const refreshAuth = useCallback(async () => {
    try {
      const res = await api.me();
      if (typeof res.googleAuthEnabled === 'boolean') {
        setGoogleAuthEnabled(res.googleAuthEnabled);
      }
      if (res.user) {
        await auth.authStateReady().catch(() => {});
        setUser(res.user);
        if (auth.currentUser && auth.currentUser.emailVerified) {
          void syncUserProfileToCloud(res.user);
          void runFullAutoRestoreForUser(res.user);
        }
        return;
      }

      // If cookie was dropped (e.g. strict iframe) but Firebase Auth still holds a verified Google user,
      // seamlessly re-exchange the Firebase ID token for a fresh backend session.
      await auth.authStateReady();
      if (auth.currentUser && res.googleAuthEnabled !== false) {
        try {
          const idToken = await auth.currentUser.getIdToken();
          const exchanged = await api.googleLogin(idToken);
          setSessionToken(exchanged.token || null);
          setUser(exchanged.user);
          void syncUserProfileToCloud(exchanged.user);
          void runFullAutoRestoreForUser(exchanged.user);
          return;
        } catch {
          // Clear stale client Firebase state silently
          await firebaseSignOut(auth).catch(() => {});
        }
      }
      setUser(null);
    } catch {
      setUser(null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  const signInWithGoogle = useCallback(async (): Promise<UserAccount> => {
    try {
      const credential = await signInWithPopup(auth, googleProvider);
      const idToken = await credential.user.getIdToken();
      const res = await api.googleLogin(idToken);
      setSessionToken(res.token || null);
      setUser(res.user);
      void syncUserProfileToCloud(res.user);
      void runFullAutoRestoreForUser(res.user, true);
      return res.user;
    } catch (err) {
      throw new Error(mapFirebaseAuthError(err));
    }
  }, []);

  const logout = useCallback(async () => {
    clearAutoRestoreSession();
    await Promise.allSettled([api.logout(), firebaseSignOut(auth)]);
    setSessionToken(null);
    setUser(null);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const notify = useCallback((message: string, type: ToastMessage['type'] = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev, { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  return (
    <AppContext.Provider
      value={{
        user,
        hasSuperAdmin: true,
        googleAuthEnabled,
        authLoading,
        refreshAuth,
        setUser,
        setAuthSession,
        signInWithGoogle,
        logout,
        theme,
        toggleTheme,
        uiLang,
        setUiLang,
        notify,
      }}
    >
      {children}
      {/* Toast Notifications Region */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-4 right-4 z-50 flex max-w-sm flex-col gap-2"
      >
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              className="pointer-events-auto flex items-start gap-2.5 rounded-xl border border-black/10 bg-white px-4 py-3 text-sm text-zinc-900 shadow-lg dark:border-white/15 dark:bg-[#111524] dark:text-white"
            >
              {t.type === 'success' && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" />}
              {t.type === 'error' && <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-500" />}
              {t.type === 'info' && <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#4F46E5]" />}
              <span className="flex-1 leading-snug">{t.message}</span>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
                className="text-zinc-400 hover:text-zinc-900 dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
