import 'server-only';

import { getDb } from '@/db/client';
import { environmentAccessGrants, environments } from '@/db/schema';
import type { AccessGrant } from '@/features/devops/access-grants';
import type { AuthPermission } from '@/features/auth/rbac/permissions';
import type { ResourceScope } from '@/features/devops/types';
import { and, eq } from 'drizzle-orm';

export async function replaceAccessGrants(
  grants: AccessGrant[],
): Promise<void> {
  const db = getDb();
  const known = new Set(
    (await db.select({ id: environments.id }).from(environments)).map(
      (row) => row.id,
    ),
  );
  const rows = grants
    .filter((grant) => known.has(grant.environmentId))
    .map((grant) => ({
      id: grant.id,
      environmentId: grant.environmentId,
      userEmail: grant.userEmail.toLowerCase(),
      permission: grant.permission,
      scope: grant.scope,
      expiresAt: grant.expiresAt ? new Date(grant.expiresAt) : null,
    }));

  await db.transaction(async (tx) => {
    await tx.delete(environmentAccessGrants);
    if (rows.length === 0) return;
    await tx.insert(environmentAccessGrants).values(rows);
  });
}

export async function listAccessGrants(
  userEmail: string,
  environmentId: string,
): Promise<AccessGrant[]> {
  const db = getDb();
  const rows = await db
    .select()
    .from(environmentAccessGrants)
    .where(
      and(
        eq(environmentAccessGrants.userEmail, userEmail.toLowerCase()),
        eq(environmentAccessGrants.environmentId, environmentId),
      ),
    );
  return rows.map((row) => ({
    id: row.id,
    environmentId: row.environmentId,
    userEmail: row.userEmail,
    permission: row.permission as AuthPermission,
    scope: row.scope ?? {},
    expiresAt: row.expiresAt?.toISOString(),
  }));
}

export function isResourceScope(value: unknown): value is ResourceScope {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
