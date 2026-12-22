import { createEnv } from '@t3-oss/env-nextjs';
import { z } from 'zod';

const csvEmails = z
  .string()
  .optional()
  .transform((value) =>
    (value ?? '')
      .split(',')
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean),
  );

const booleanFromString = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

const defaultAuthUrl = () => {
  if (process.env.BETTER_AUTH_URL) return process.env.BETTER_AUTH_URL;
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return 'http://localhost:6767';
};

const PLACEHOLDER_AUTH_SECRET = 'PLEASE_SET_BETTER_AUTH_SECRET_32_CHARS_MIN';

export const APP_ENVIRONMENTS = ['demo', 'staging', 'production'] as const;
export type AppEnvironment = (typeof APP_ENVIRONMENTS)[number];

export function resolveAppEnvironment(
  value = process.env.NEXT_PUBLIC_APP_ENV,
): AppEnvironment {
  if (value === 'staging' || value === 'production' || value === 'demo') {
    return value;
  }
  return 'demo';
}

export function resolveDemoModeFlag(
  appEnv = resolveAppEnvironment(),
  demoMode = process.env.NEXT_PUBLIC_DEMO_MODE,
): 'true' | 'false' {
  if (appEnv === 'staging' || appEnv === 'production') return 'false';
  return demoMode === 'false' ? 'false' : 'true';
}

const parsedEnv = createEnv({
  server: {
    BETTER_AUTH_URL: z
      .string()
      .url()
      .optional()
      .transform((value) => value ?? defaultAuthUrl()),
    BETTER_AUTH_SECRET: z
      .string()
      .min(32)
      .optional()
      .transform((value) => value ?? PLACEHOLDER_AUTH_SECRET),
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
    AUTH_ADMIN_EMAILS: csvEmails,
    SENTRY_DSN: z.string().url().optional(),
    GCP_SERVICE_ACCOUNT_JSON: z.string().optional(),
    DATABASE_URL: z.string().url().optional(),
  },
  client: {
    NEXT_PUBLIC_APP_URL: z.string().url().optional(),
    NEXT_PUBLIC_GOOGLE_AUTH_ENABLED: booleanFromString,
    NEXT_PUBLIC_APP_ENV: z
      .enum(APP_ENVIRONMENTS)
      .default('demo')
      .transform((value) => resolveAppEnvironment(value)),
    NEXT_PUBLIC_DEMO_MODE: z
      .enum(['true', 'false'])
      .default('true')
      .transform((value) => value === 'true'),
  },
  experimental__runtimeEnv: {
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_GOOGLE_AUTH_ENABLED:
      process.env.NEXT_PUBLIC_GOOGLE_AUTH_ENABLED,
    NEXT_PUBLIC_APP_ENV: resolveAppEnvironment(),
    NEXT_PUBLIC_DEMO_MODE: resolveDemoModeFlag(),
  },
  skipValidation:
    !!process.env.SKIP_ENV_VALIDATION ||
    process.env.npm_lifecycle_event === 'lint',
  emptyStringAsUndefined: true,
});

function asBoolean(value: unknown): boolean {
  return value === true || value === 'true';
}

function asEmails(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((entry) => String(entry).trim().toLowerCase())
      .filter(Boolean);
  }
  if (typeof value === 'string') {
    return value
      .split(',')
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean);
  }
  return [];
}

// skipValidation returns raw process.env strings. Coerce the values the app
// treats as booleans or lists so SSR and the browser agree.
export const env = new Proxy(parsedEnv, {
  get(target, prop, receiver) {
    const value = Reflect.get(target, prop, receiver);
    if (prop === 'NEXT_PUBLIC_GOOGLE_AUTH_ENABLED') {
      return asBoolean(value);
    }
    if (prop === 'NEXT_PUBLIC_DEMO_MODE') {
      return resolveDemoModeFlag() === 'true';
    }
    if (prop === 'NEXT_PUBLIC_APP_ENV') {
      return resolveAppEnvironment(
        typeof value === 'string' ? value : undefined,
      );
    }
    if (prop === 'AUTH_ADMIN_EMAILS') {
      return asEmails(value);
    }
    if (
      prop === 'BETTER_AUTH_URL' &&
      (typeof value !== 'string' || value.length === 0)
    ) {
      return defaultAuthUrl();
    }
    if (
      prop === 'BETTER_AUTH_SECRET' &&
      (typeof value !== 'string' || value.length < 32)
    ) {
      return PLACEHOLDER_AUTH_SECRET;
    }
    return value;
  },
});
