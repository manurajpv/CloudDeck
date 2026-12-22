import { hasPermission } from '@/features/auth/rbac/can';
import { getCurrentUser } from '@/features/auth/server/get-current-user';
import {
  ENVIRONMENT_CAPABILITIES,
  type CapabilityConnection,
  type EnvironmentCapability,
} from '@/features/devops/types';
import { getCapabilityAccessIdentity } from '@/features/gcp/credentials';
import { NextResponse } from 'next/server';

interface TestPayload {
  connections?: Partial<Record<EnvironmentCapability, CapabilityConnection>>;
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!hasPermission(user.permissions, 'admin.environment.manage')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const payload = (await request.json()) as TestPayload;
  const connections = payload.connections ?? {};
  const results = await Promise.all(
    ENVIRONMENT_CAPABILITIES.map(async (capability) => {
      const connection = connections[capability];
      if (!connection) {
        return {
          capability,
          status: 'unverified' as const,
          email: undefined,
          simulated: true,
        };
      }
      try {
        const identity = await getCapabilityAccessIdentity(connection);
        return {
          capability,
          status: 'healthy' as const,
          email: identity.email,
          simulated: identity.simulated,
          impersonated: identity.impersonated ?? false,
        };
      } catch (error) {
        return {
          capability,
          status: 'degraded' as const,
          email: connection.serviceAccount,
          simulated: false,
          error:
            error instanceof Error ? error.message : 'Capability check failed',
        };
      }
    }),
  );

  return NextResponse.json({ results });
}
