import 'server-only';

import { DEMO_SESSION_COOKIE } from '@/features/auth/demo/session';
import { auth } from '@/features/auth/lib/auth';
import type { EnvironmentCapability } from '@/features/devops/types';
import { env } from '@/libs/env';
import { cookies, headers } from 'next/headers';
import {
  listEncryptedCredentials,
  readEncryptedCredentials,
  writeEncryptedCredential,
} from './credential-files';
import {
  parseServiceAccountJson,
  type ServiceAccountKey,
} from './service-account-jwt';
import { decryptSecret, encryptSecret } from './secret-box';

export interface StoredServiceAccount {
  environmentId: string;
  capability: EnvironmentCapability;
  clientEmail: string;
}

interface SessionVault {
  expiresAt: number;
  keys: Map<string, ServiceAccountKey>;
}

const sessionVaults = new Map<string, SessionVault>();

function encryptionSecret(): string {
  return process.env.CREDENTIALS_ENCRYPTION_KEY || env.BETTER_AUTH_SECRET;
}

export async function saveEncryptedServiceAccount(input: {
  environmentId: string;
  capability: EnvironmentCapability;
  serviceAccountJson: string;
}): Promise<StoredServiceAccount> {
  const key = parseServiceAccountJson(input.serviceAccountJson);
  const stored = await writeEncryptedCredential({
    environmentId: input.environmentId,
    capability: input.capability,
    clientEmail: key.client_email,
    ciphertext: encryptSecret(input.serviceAccountJson, encryptionSecret()),
  });
  return {
    environmentId: stored.environmentId,
    capability: input.capability,
    clientEmail: stored.clientEmail,
  };
}

export async function listStoredServiceAccounts(
  environmentId: string,
): Promise<StoredServiceAccount[]> {
  const stored = await listEncryptedCredentials(environmentId);
  return stored.map((item) => ({
    environmentId,
    capability: item.capability as EnvironmentCapability,
    clientEmail: item.clientEmail,
  }));
}

export async function currentSessionCacheId(): Promise<{
  id: string;
  expiresAt: number;
} | null> {
  const demoEmail = (await cookies()).get(DEMO_SESSION_COOKIE)?.value;
  if (env.NEXT_PUBLIC_DEMO_MODE && demoEmail) {
    return {
      id: `demo:${demoEmail}`,
      expiresAt: Date.now() + 8 * 60 * 60 * 1000,
    };
  }

  try {
    const session = await auth.api.getSession({ headers: await headers() });
    const id = session?.session?.id;
    if (!id) return null;
    const expiresAt = session.session.expiresAt
      ? new Date(session.session.expiresAt).getTime()
      : Date.now() + 8 * 60 * 60 * 1000;
    return { id, expiresAt };
  } catch {
    return null;
  }
}

export async function unlockServiceAccountsForSession(): Promise<number> {
  const session = await currentSessionCacheId();
  if (!session) return 0;
  const payloads = await readEncryptedCredentials();
  const keys = new Map<string, ServiceAccountKey>();
  for (const ciphertext of payloads) {
    const key = parseServiceAccountJson(
      decryptSecret(ciphertext, encryptionSecret()),
    );
    keys.set(key.client_email, key);
  }
  sweepSessionVaults();
  sessionVaults.set(session.id, { expiresAt: session.expiresAt, keys });
  return keys.size;
}

export async function clearServiceAccountsForSession(): Promise<void> {
  const session = await currentSessionCacheId();
  if (session) sessionVaults.delete(session.id);
}

export async function getCachedServiceAccount(
  email: string,
): Promise<ServiceAccountKey | undefined> {
  const session = await currentSessionCacheId();
  if (!session) return undefined;
  const vault = sessionVaults.get(session.id);
  if (!vault || vault.expiresAt <= Date.now()) {
    sessionVaults.delete(session.id);
    return undefined;
  }
  return vault.keys.get(email);
}

function sweepSessionVaults(): void {
  const now = Date.now();
  for (const [id, vault] of sessionVaults) {
    if (vault.expiresAt <= now) sessionVaults.delete(id);
  }
}
