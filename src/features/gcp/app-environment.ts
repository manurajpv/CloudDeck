import { env, type AppEnvironment } from '@/libs/env';

export type { AppEnvironment };

export function getAppEnvironment(): AppEnvironment {
  return env.NEXT_PUBLIC_APP_ENV;
}

export function usesSimulatedGcp(): boolean {
  return getAppEnvironment() === 'demo';
}

export function usesGcpServiceAccounts(): boolean {
  return !usesSimulatedGcp();
}
