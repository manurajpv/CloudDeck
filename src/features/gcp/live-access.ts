import 'server-only';

import { hasPermission } from '@/features/auth/rbac/can';
import type { AuthPermission } from '@/features/auth/rbac/permissions';
import { getCurrentUser } from '@/features/auth/server/get-current-user';
import { grantAllows } from '@/features/devops/access-grants';
import { listAccessGrants } from '@/features/devops/access-grant-store';
import type {
  CapabilityConnection,
  EnvironmentCapability,
} from '@/features/devops/types';
import { getEnvironment } from '@/features/devops/environment-store';
import { NextResponse } from 'next/server';
import { usesSimulatedGcp } from './app-environment';
import { getCapabilityAccessIdentity } from './credentials';

export class GcpRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'GcpRequestError';
  }
}

export function connectionFromSearchParams(
  params: URLSearchParams,
): CapabilityConnection {
  const mode =
    params.get('mode') === 'impersonate' ? 'impersonate' : 'dedicated';
  const serviceAccount = params.get('serviceAccount')?.trim() ?? '';
  if (!serviceAccount) {
    throw new GcpRequestError('serviceAccount is required', 400);
  }
  return {
    mode,
    serviceAccount,
    impersonatorServiceAccount:
      params.get('impersonatorServiceAccount')?.trim() || undefined,
    status: 'unverified',
  };
}

export function gcpErrorResponse(error: unknown): NextResponse {
  if (error instanceof GcpRequestError) {
    return NextResponse.json(
      { error: error.message },
      { status: error.status },
    );
  }
  const message = error instanceof Error ? error.message : 'GCP request failed';
  return NextResponse.json({ error: message }, { status: 502 });
}

export async function authorizeLiveGcp(
  permission: AuthPermission,
): Promise<NextResponse | null> {
  if (usesSimulatedGcp()) {
    return NextResponse.json(
      { error: 'Live GCP lists are disabled in demo mode' },
      { status: 409 },
    );
  }
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!hasPermission(user.permissions, permission)) {
    return NextResponse.json({ error: 'Permission denied' }, { status: 403 });
  }
  return null;
}

export async function authorizeLiveResource(
  permission: AuthPermission,
  resource: { environmentId: string; bucketName?: string },
): Promise<NextResponse | null> {
  if (usesSimulatedGcp()) {
    return NextResponse.json(
      { error: 'Live GCP lists are disabled in demo mode' },
      { status: 409 },
    );
  }
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!resource.environmentId) {
    return NextResponse.json(
      { error: 'environmentId is required' },
      { status: 400 },
    );
  }
  if (hasPermission(user.permissions, permission)) return null;

  const environment = await getEnvironment(resource.environmentId);
  if (!environment || environment.status === 'disabled') {
    return NextResponse.json(
      { error: 'Environment not found' },
      { status: 404 },
    );
  }
  const grants = await listAccessGrants(user.email, resource.environmentId);
  const allowed = grantAllows(grants, user.email, permission, environment, {
    environmentId: environment.id,
    projectId: environment.projectId,
    bucketName: resource.bucketName,
  });
  if (!allowed) {
    return NextResponse.json({ error: 'Permission denied' }, { status: 403 });
  }
  return null;
}

export async function accessTokenForEnvironment(
  environmentId: string,
  capability: EnvironmentCapability,
): Promise<{ projectId: string; token: string }> {
  if (!environmentId) {
    throw new GcpRequestError('environmentId is required', 400);
  }
  const environment = await getEnvironment(environmentId);
  if (!environment) {
    throw new GcpRequestError('Environment not found', 404);
  }
  const connection = environment.connections[capability];
  if (!connection?.serviceAccount) {
    throw new GcpRequestError(
      `No ${capability} service account is saved for this environment`,
      404,
    );
  }
  return {
    projectId: environment.projectId,
    token: await accessTokenFor(connection),
  };
}

export async function accessTokenFor(
  connection: CapabilityConnection,
): Promise<string> {
  const identity = await getCapabilityAccessIdentity(connection);
  if (!identity.token) {
    throw new GcpRequestError(
      'No service account token is available for this tab. Upload a dedicated JSON key and sign in again, or configure the runtime caller.',
      409,
    );
  }
  return identity.token;
}

async function readGcpError(response: Response): Promise<string> {
  const body = (await response.json().catch(() => ({}))) as {
    error?: { message?: string };
  };
  return body.error?.message || `Google returned ${response.status}`;
}

export async function gcpJson<T>(url: string, token: string): Promise<T> {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new GcpRequestError(
      await readGcpError(response),
      response.status >= 400 && response.status < 600 ? response.status : 502,
    );
  }
  return (await response.json()) as T;
}

export async function gcpBinary(url: string, token: string): Promise<Response> {
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    cache: 'no-store',
  });
  if (!response.ok) {
    throw new GcpRequestError(
      await readGcpError(response),
      response.status >= 400 && response.status < 600 ? response.status : 502,
    );
  }
  return response;
}
