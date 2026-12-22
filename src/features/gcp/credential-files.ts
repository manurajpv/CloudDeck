import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const SAFE_SEGMENT = /^[A-Za-z0-9_-]+$/;

export interface StoredCredentialMeta {
  environmentId: string;
  capability: string;
  clientEmail: string;
  updatedAt: string;
}

export function credentialsDirectory(): string {
  return path.resolve(
    process.env.CREDENTIALS_DIR ||
      path.join(process.cwd(), 'data', 'service-accounts'),
  );
}

function assertSegment(value: string, label: string): string {
  if (!SAFE_SEGMENT.test(value)) {
    throw new Error(`${label} contains unsupported characters.`);
  }
  return value;
}

function environmentDirectory(environmentId: string): string {
  return path.join(
    credentialsDirectory(),
    assertSegment(environmentId, 'environmentId'),
  );
}

export async function writeEncryptedCredential(input: {
  environmentId: string;
  capability: string;
  clientEmail: string;
  ciphertext: string;
}): Promise<StoredCredentialMeta> {
  const capability = assertSegment(input.capability, 'capability');
  const directory = environmentDirectory(input.environmentId);
  const updatedAt = new Date().toISOString();
  await mkdir(directory, { recursive: true, mode: 0o700 });
  await writeFile(path.join(directory, `${capability}.enc`), input.ciphertext, {
    mode: 0o600,
  });
  const meta: StoredCredentialMeta = {
    environmentId: input.environmentId,
    capability,
    clientEmail: input.clientEmail,
    updatedAt,
  };
  await writeFile(
    path.join(directory, `${capability}.meta.json`),
    JSON.stringify(meta),
    { mode: 0o600 },
  );
  return meta;
}

export async function listEncryptedCredentials(
  environmentId: string,
): Promise<StoredCredentialMeta[]> {
  const directory = environmentDirectory(environmentId);
  let names: string[];
  try {
    names = await readdir(directory);
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
  const metas: StoredCredentialMeta[] = [];
  for (const name of names) {
    if (!name.endsWith('.meta.json')) continue;
    const raw = await readFile(path.join(directory, name), 'utf8');
    metas.push(JSON.parse(raw) as StoredCredentialMeta);
  }
  return metas;
}

export async function readEncryptedCredentials(): Promise<string[]> {
  const root = credentialsDirectory();
  let environments: string[];
  try {
    environments = await readdir(root);
  } catch (error) {
    if (isMissing(error)) return [];
    throw error;
  }
  const payloads: string[] = [];
  for (const environmentId of environments) {
    if (!SAFE_SEGMENT.test(environmentId)) continue;
    const directory = path.join(root, environmentId);
    let names: string[];
    try {
      names = await readdir(directory);
    } catch (error) {
      if (isMissing(error)) continue;
      throw error;
    }
    for (const name of names) {
      if (!name.endsWith('.enc')) continue;
      payloads.push(await readFile(path.join(directory, name), 'utf8'));
    }
  }
  return payloads;
}

function isMissing(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === 'ENOENT'
  );
}
