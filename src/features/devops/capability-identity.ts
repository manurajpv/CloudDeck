import {
  ENVIRONMENT_CAPABILITIES,
  type CapabilityAuthMode,
  type CapabilityConnection,
  type Environment,
  type EnvironmentCapability,
} from './types';

export const ENVIRONMENT_CAPABILITY_LABELS: Record<
  EnvironmentCapability,
  string
> = {
  storage: 'Storage',
  'ip-whitelist': 'IP whitelist',
  kubernetes: 'Kubernetes',
  terminal: 'Terminal',
};

export function defaultDedicatedAccount(
  projectId: string,
  capability: EnvironmentCapability,
): string {
  return `dashboard-${capability}@${projectId}.iam.gserviceaccount.com`;
}

export function defaultImpersonatorAccount(projectId: string): string {
  return `clouddeck-runtime@${projectId}.iam.gserviceaccount.com`;
}

export function normalizeCapabilityConnection(
  connection: Partial<CapabilityConnection> | undefined,
  projectId: string,
  capability: EnvironmentCapability,
): CapabilityConnection {
  const mode: CapabilityAuthMode =
    connection?.mode === 'impersonate' ? 'impersonate' : 'dedicated';
  return {
    mode,
    serviceAccount:
      connection?.serviceAccount?.trim() ||
      defaultDedicatedAccount(projectId, capability),
    impersonatorServiceAccount:
      connection?.impersonatorServiceAccount?.trim() || undefined,
    status: connection?.status ?? 'unverified',
    checkedAt: connection?.checkedAt,
  };
}

export function normalizeEnvironmentIdentities(
  environment: Environment,
): Environment {
  const connections = Object.fromEntries(
    ENVIRONMENT_CAPABILITIES.map((capability) => [
      capability,
      normalizeCapabilityConnection(
        environment.connections[capability],
        environment.projectId,
        capability,
      ),
    ]),
  ) as Environment['connections'];

  return {
    ...environment,
    defaultImpersonatorServiceAccount:
      environment.defaultImpersonatorServiceAccount?.trim() || undefined,
    connections,
  };
}

export function formatCapabilityIdentity(
  connection: CapabilityConnection,
): string {
  if (
    connection.mode === 'impersonate' &&
    connection.impersonatorServiceAccount
  ) {
    return `${connection.impersonatorServiceAccount} → ${connection.serviceAccount}`;
  }
  return connection.serviceAccount;
}

export function capabilityIdentityDraft(
  environment: Environment,
): Record<EnvironmentCapability, CapabilityConnection> {
  return Object.fromEntries(
    ENVIRONMENT_CAPABILITIES.map((capability) => [
      capability,
      normalizeCapabilityConnection(
        environment.connections[capability],
        environment.projectId,
        capability,
      ),
    ]),
  ) as Record<EnvironmentCapability, CapabilityConnection>;
}
