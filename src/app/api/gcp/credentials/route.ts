import { hasPermission } from '@/features/auth/rbac/can';
import { getCurrentUser } from '@/features/auth/server/get-current-user';
import { ENVIRONMENT_CAPABILITIES } from '@/features/devops/types';
import {
  listStoredServiceAccounts,
  saveEncryptedServiceAccount,
} from '@/features/gcp/service-account-vault';
import { NextResponse } from 'next/server';

function isCapability(
  value: string,
): value is (typeof ENVIRONMENT_CAPABILITIES)[number] {
  return (ENVIRONMENT_CAPABILITIES as readonly string[]).includes(value);
}

async function requireAdmin() {
  const user = await getCurrentUser();
  if (!user) {
    return {
      error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }),
    };
  }
  if (!hasPermission(user.permissions, 'admin.environment.manage')) {
    return {
      error: NextResponse.json({ error: 'Forbidden' }, { status: 403 }),
    };
  }
  return { user };
}

export async function GET(request: Request) {
  const authResult = await requireAdmin();
  if (authResult.error) return authResult.error;
  const environmentId = new URL(request.url).searchParams.get('environmentId');
  if (!environmentId) {
    return NextResponse.json(
      { error: 'environmentId is required' },
      { status: 400 },
    );
  }
  const keys = await listStoredServiceAccounts(environmentId);
  return NextResponse.json({
    keys: keys.map((key) => ({
      capability: key.capability,
      clientEmail: key.clientEmail,
    })),
  });
}

export async function POST(request: Request) {
  const authResult = await requireAdmin();
  if (authResult.error) return authResult.error;
  const body = (await request.json()) as {
    environmentId?: string;
    capability?: string;
    serviceAccountJson?: string;
  };
  if (
    !body.environmentId ||
    !body.capability ||
    !isCapability(body.capability) ||
    !body.serviceAccountJson
  ) {
    return NextResponse.json(
      {
        error: 'environmentId, capability, and serviceAccountJson are required',
      },
      { status: 400 },
    );
  }
  if (body.serviceAccountJson.length > 64_000) {
    return NextResponse.json(
      { error: 'Key file is too large' },
      { status: 400 },
    );
  }
  try {
    const stored = await saveEncryptedServiceAccount({
      environmentId: body.environmentId,
      capability: body.capability,
      serviceAccountJson: body.serviceAccountJson,
    });
    return NextResponse.json({ clientEmail: stored.clientEmail });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Could not store the service account key',
      },
      { status: 400 },
    );
  }
}
