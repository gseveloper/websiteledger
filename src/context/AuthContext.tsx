import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, getBackendMode, setAuthToken, type BackendMode } from '../lib/apiClient';
import { clearGscTokenCache } from '../lib/gscService';
import type { UserAccount } from '../types/erp';

interface AuthContextValue {
  account: UserAccount | null;
  authReady: boolean;
  needsSetup: boolean;
  backendMode: BackendMode;
  defaultAdminEmail: string;
  isBusy: boolean;
  authError: string | null;
  setupAdmin: (
    email: string,
    displayName: string,
    password: string,
    localImport?: Record<string, unknown> | null,
  ) => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [account, setAccount] = useState<UserAccount | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [backendMode, setBackendMode] = useState<BackendMode>('node');
  const [defaultAdminEmail, setDefaultAdminEmail] = useState('gseveloper@gmail.com');
  const [isBusy, setIsBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const checkStatus = useCallback(async () => {
    try {
      const status = await apiRequest<{
        needsSetup: boolean;
        adminEmail: string;
        backend?: BackendMode;
      }>('/api/auth/status', { skipAuth: true });
      setNeedsSetup(Boolean(status.needsSetup));
      setBackendMode(status.backend || getBackendMode());
      if (status.adminEmail) {
        setDefaultAdminEmail(status.adminEmail);
      }
    } catch (err) {
      setBackendMode(getBackendMode());
      setAuthError(err instanceof Error ? err.message : 'Unable to reach local server.');
    } finally {
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    void checkStatus();
  }, [checkStatus]);

  const setupAdmin = useCallback(
    async (
      email: string,
      displayName: string,
      password: string,
      localImport?: Record<string, unknown> | null,
    ) => {
      setIsBusy(true);
      setAuthError(null);
      try {
        const res = await apiRequest<{ token: string; user: UserAccount }>('/api/auth/setup-admin', {
          method: 'POST',
          body: {
            email: email.trim(),
            displayName: displayName.trim() || 'Super Admin',
            password,
            ...(localImport ? { localImport } : {}),
          },
          skipAuth: true,
        });
        setAuthToken(res.token);
        setAccount(res.user);
        setNeedsSetup(false);
        setBackendMode(getBackendMode());
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Failed to initialize Super Admin.';
        setAuthError(message);
        throw err;
      } finally {
        setIsBusy(false);
      }
    },
    [],
  );

  const login = useCallback(async (email: string, password: string) => {
    setIsBusy(true);
    setAuthError(null);
    try {
      const res = await apiRequest<{ token: string; user: UserAccount }>('/api/auth/login', {
        method: 'POST',
        body: { email: email.trim(), password },
        skipAuth: true,
      });
      setAuthToken(res.token);
      setAccount(res.user);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Invalid email or password.';
      setAuthError(message);
      throw err;
    } finally {
      setIsBusy(false);
    }
  }, []);

  const logout = useCallback(async () => {
    setAuthToken(null);
    clearGscTokenCache();
    setAccount(null);
    setAuthError(null);
    await checkStatus();
  }, [checkStatus]);

  const clearError = useCallback(() => setAuthError(null), []);

  return (
    <AuthContext.Provider
      value={{
        account,
        authReady,
        needsSetup,
        backendMode,
        defaultAdminEmail,
        isBusy,
        authError,
        setupAdmin,
        login,
        logout,
        clearError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
