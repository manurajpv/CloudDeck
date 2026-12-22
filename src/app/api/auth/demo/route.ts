import { DEMO_ACCOUNTS } from '@/features/auth/demo/accounts';
import { DEMO_SESSION_COOKIE } from '@/features/auth/demo/session';
import { env } from '@/libs/env';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';

function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: env.BETTER_AUTH_URL.startsWith('https://'),
    path: '/',
  };
}

export async function POST(request: Request) {
  if (!env.NEXT_PUBLIC_DEMO_MODE) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  const input = (await request.json()) as {
    email?: string;
    password?: string;
  };
  const account = DEMO_ACCOUNTS.find(
    (candidate) =>
      candidate.email === input.email && candidate.password === input.password,
  );
  if (!account) {
    return NextResponse.json(
      { error: 'Invalid demo credentials' },
      { status: 401 },
    );
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(DEMO_SESSION_COOKIE, account.email, {
    ...cookieOptions(),
    maxAge: 8 * 60 * 60,
  });
  return response;
}

export async function DELETE() {
  const cookieStore = await cookies();
  cookieStore.delete({
    name: DEMO_SESSION_COOKIE,
    path: '/',
  });

  const response = NextResponse.json({ ok: true });
  response.cookies.set(DEMO_SESSION_COOKIE, '', {
    ...cookieOptions(),
    maxAge: 0,
    expires: new Date(0),
  });
  return response;
}
