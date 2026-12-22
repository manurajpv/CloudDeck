import 'server-only';

import { DEMO_ACCOUNTS } from '@/features/auth/demo/accounts';
import { DEMO_SESSION_COOKIE } from '@/features/auth/demo/session';
import { env } from '@/libs/env';
import { cookies, headers } from 'next/headers';
import { cache } from 'react';
import { auth } from '../lib/auth';
import { getPermissionsForRole, getRoleFromEmail } from '../rbac/roles';
import type { AuthUser } from '../types';

export const getCurrentUser = cache(async (): Promise<AuthUser | null> => {
  if (env.NEXT_PUBLIC_DEMO_MODE) {
    const email = (await cookies()).get(DEMO_SESSION_COOKIE)?.value;
    const account = DEMO_ACCOUNTS.find(
      (candidate) => candidate.email === email,
    );
    if (account) {
      return {
        id: `demo-${account.role}`,
        email: account.email,
        role: account.role,
        permissions: getPermissionsForRole(account.role),
      };
    }
  }

  try {
    const session = await auth.api.getSession({
      headers: await headers(),
    });
    if (!session?.user?.email) return null;
    const { id, email } = session.user;
    const storedRole = (session.user as { role?: string }).role;
    const role =
      storedRole === 'admin' || storedRole === 'user'
        ? storedRole
        : getRoleFromEmail(email, env.AUTH_ADMIN_EMAILS);
    return {
      id: id ?? email,
      email,
      role,
      permissions: getPermissionsForRole(role),
    };
  } catch {
    return null;
  }
});
