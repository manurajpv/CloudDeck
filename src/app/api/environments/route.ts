import { hasPermission } from '@/features/auth/rbac/can';
import { getCurrentUser } from '@/features/auth/server/get-current-user';
import {
  listEnvironments,
  saveEnvironmentRecord,
} from '@/features/devops/environment-store';
import type { Environment } from '@/features/devops/types';
import { NextResponse } from 'next/server';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const environments = await listEnvironments();
    return NextResponse.json({ environments });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Could not list environments',
      },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  if (!hasPermission(user.permissions, 'admin.environment.manage')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  try {
    const body = (await request.json()) as Omit<Environment, 'id'> & {
      id?: string;
    };
    if (!body.name?.trim() || !body.projectId?.trim()) {
      return NextResponse.json(
        { error: 'name and projectId are required' },
        { status: 400 },
      );
    }
    const environment = await saveEnvironmentRecord(body);
    return NextResponse.json({ environment }, { status: 201 });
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
