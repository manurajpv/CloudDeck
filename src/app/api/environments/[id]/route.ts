import { hasPermission } from '@/features/auth/rbac/can';
import { getCurrentUser } from '@/features/auth/server/get-current-user';
import {
  getEnvironment,
  saveEnvironmentRecord,
} from '@/features/devops/environment-store';
import type { Environment } from '@/features/devops/types';
import { NextResponse } from 'next/server';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { id } = await context.params;
  const environment = await getEnvironment(id);
  if (!environment) {
    return NextResponse.json(
      { error: 'Environment not found' },
      { status: 404 },
    );
  }
  return NextResponse.json({ environment });
}

export async function PUT(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!hasPermission(user.permissions, 'admin.environment.manage')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const { id } = await context.params;
  try {
    const body = (await request.json()) as Omit<Environment, 'id'>;
    const environment = await saveEnvironmentRecord({ ...body, id });
    return NextResponse.json({ environment });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : 'Could not save environment',
      },
      { status: 500 },
    );
  }
}
