import { getCurrentUser } from '@/features/auth/server/get-current-user';
import {
  clearServiceAccountsForSession,
  unlockServiceAccountsForSession,
} from '@/features/gcp/service-account-vault';
import { NextResponse } from 'next/server';

export async function POST() {
  const user = await getCurrentUser();
  if (!user) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const count = await unlockServiceAccountsForSession();
    return NextResponse.json({ unlocked: count });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'Could not unlock service account keys',
      },
      { status: 500 },
    );
  }
}

export async function DELETE() {
  await clearServiceAccountsForSession();
  return NextResponse.json({ cleared: true });
}
