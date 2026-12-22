'use client';

import { env } from '@/libs/env';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { DEMO_ACCOUNTS } from '../demo/accounts';
import { authClient } from '../lib/auth-client';
import { hasPermission } from '../rbac/can';
import { getPermissionsForRole } from '../rbac/roles';
import type { AuthPermission, AuthUser } from '../types';

interface AuthContextValue {
  user: AuthUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  isGoogleEnabled: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (input: {
    email: string;
    password: string;
    name?: string;
  }) => Promise<void>;
  signOut: () => Promise<void>;
  signInWithGoogle: () => Promise<void>;
  hasPermission: (permission: AuthPermission) => boolean;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

async function unlockServiceAccountSession() {
  await fetch('/api/gcp/credentials/session', {
    method: 'POST',
    credentials: 'same-origin',
  }).catch(() => undefined);
}

export interface AuthProviderProps {
  children: ReactNode;
  initialUser?: AuthUser | null;
}

export function AuthProvider({
  children,
  initialUser = null,
}: AuthProviderProps) {
  const { data: session, isPending } = authClient.useSession();
  const [userOverride, setUserOverride] = useState<AuthUser | null | undefined>(
    undefined,
  );
  const initialUserKey = initialUser
    ? `${initialUser.id}:${initialUser.email}`
    : 'anonymous';

  useEffect(() => {
    setUserOverride(undefined);
  }, [initialUserKey]);

  const user = useMemo<AuthUser | null>(() => {
    if (userOverride !== undefined) return userOverride;
    if (!session?.user?.email) return initialUser;
    if (initialUser?.email === session.user.email) return initialUser;
    const storedRole = (session.user as { role?: string }).role;
    const role = storedRole === 'admin' ? 'admin' : 'user';
    return {
      id: session.user.id ?? session.user.email,
      email: session.user.email,
      role,
      permissions: getPermissionsForRole(role),
    };
  }, [session, initialUser, userOverride]);

  const signIn = useCallback(async (email: string, password: string) => {
    const isDemoAccount = DEMO_ACCOUNTS.some(
      (account) => account.email === email && account.password === password,
    );
    if (env.NEXT_PUBLIC_DEMO_MODE || isDemoAccount) {
      const response = await fetch('/api/auth/demo', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ email, password }),
      });
      if (response.ok) {
        await unlockServiceAccountSession();
        setUserOverride(undefined);
        return;
      }
      if (!isDemoAccount) {
        throw new Error('Invalid demo credentials');
      }
    }
    const result = await authClient.signIn.email({ email, password });
    if (result.error) {
      throw new Error(result.error.message ?? 'Invalid credentials');
    }
    await unlockServiceAccountSession();
    setUserOverride(undefined);
  }, []);

  const signUp = useCallback(
    async (input: { email: string; password: string; name?: string }) => {
      const result = await authClient.signUp.email({
        email: input.email,
        password: input.password,
        name: input.name ?? input.email.split('@')[0] ?? input.email,
      });
      if (result.error) {
        throw new Error(result.error.message ?? 'Sign up failed');
      }
    },
    [],
  );

  const signOut = useCallback(async () => {
    setUserOverride(null);
    await fetch('/api/gcp/credentials/session', {
      method: 'DELETE',
      credentials: 'same-origin',
    }).catch(() => undefined);
    await Promise.allSettled([
      fetch('/api/auth/demo', {
        method: 'DELETE',
        credentials: 'same-origin',
      }),
      authClient.signOut(),
    ]);
    // Full navigation clears any stale AuthProvider state that soft refresh can keep.
    window.location.assign('/login');
  }, []);

  const signInWithGoogle = useCallback(async () => {
    await authClient.signIn.social({
      provider: 'google',
      callbackURL: '/dashboard',
      errorCallbackURL: '/login',
    });
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading: isPending && userOverride === undefined,
      isAuthenticated: !!user,
      isGoogleEnabled: env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED,
      signIn,
      signUp,
      signOut,
      signInWithGoogle,
      hasPermission: (permission) =>
        hasPermission(user?.permissions, permission),
    }),
    [user, isPending, userOverride, signIn, signUp, signOut, signInWithGoogle],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
