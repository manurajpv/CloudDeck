import { hasPermission } from '@/features/auth/rbac/can';
import { DEVOPS_PERMISSIONS } from '@/features/auth/rbac/permissions';
import type { AuthPermission } from '@/features/auth/rbac/permissions';
import { getCurrentUser } from '@/features/auth/server/get-current-user';
import type { AccessGrant } from '@/features/devops/access-grants';
import {
  isResourceScope,
  replaceAccessGrants,
} from '@/features/devops/access-grant-store';
import { NextResponse } from 'next/server';

const PERMISSIONS = new Set<string>(DEVOPS_PERMISSIONS);

function isGrant(value: unknown): value is AccessGrant {
  if (typeof value !== 'object' || value === null) return false;
  const grant = value as Partial<AccessGrant>;
  return (
    typeof grant.id === 'string' &&
    grant.id.length > 0 &&
    grant.id.length < 200 &&
    typeof grant.environmentId === 'string' &&
    typeof grant.userEmail === 'string' &&
    grant.userEmail.includes('@') &&
    typeof grant.permission === 'string' &&
    PERMISSIONS.has(grant.permission) &&
    isResourceScope(grant.scope) &&
    (grant.expiresAt === undefined || typeof grant.expiresAt === 'string')
  );
}

export async function PUT(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!hasPermission(user.permissions, 'admin.role.manage')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const body = (await request.json().catch(() => null)) as {
    grants?: unknown;
  } | null;
  if (!body || !Array.isArray(body.grants) || body.grants.length > 5000) {
    return NextResponse.json({ error: 'grants are required' }, { status: 400 });
  }
  const grants = body.grants.filter(isGrant);
  if (grants.length !== body.grants.length) {
    return NextResponse.json(
      { error: 'One or more grants are invalid' },
      { status: 400 },
    );
  }
  try {
    await replaceAccessGrants(
      grants.map((grant) => ({
        ...grant,
        permission: grant.permission as AuthPermission,
      })),
    );
    return NextResponse.json({ saved: grants.length });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Could not save access grants',
      },
      { status: 500 },
    );
  }
}
