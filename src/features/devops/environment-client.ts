import { env } from '@/libs/env';
import { devOpsRepository } from './repository';
import type { Environment } from './types';

export function usesDatabaseEnvironments(): boolean {
  return !env.NEXT_PUBLIC_DEMO_MODE;
}

export async function persistEnvironment(
  actorId: string,
  environment: Omit<Environment, 'id'> & { id?: string },
): Promise<Environment> {
  if (!usesDatabaseEnvironments()) {
    return devOpsRepository.saveEnvironment(actorId, environment);
  }
  const response = await fetch(
    environment.id
      ? `/api/environments/${environment.id}`
      : '/api/environments',
    {
      method: environment.id ? 'PUT' : 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(environment),
    },
  );
  const payload = (await response.json()) as {
    environment?: Environment;
    error?: string;
  };
  if (!response.ok || !payload.environment) {
    throw new Error(payload.error ?? 'Could not save environment');
  }
  return payload.environment;
}
