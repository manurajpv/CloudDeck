import { describe, expect, it } from 'vitest';
import {
  formatCapabilityIdentity,
  normalizeCapabilityConnection,
  normalizeEnvironmentIdentities,
} from './capability-identity';
import type { Environment } from './types';

describe('capability identity', () => {
  it('treats missing mode as a dedicated service account', () => {
    const connection = normalizeCapabilityConnection(
      {
        serviceAccount: 'storage@acme-platform-qa.iam.gserviceaccount.com',
        status: 'healthy',
      },
      'acme-platform-qa',
      'storage',
    );
    expect(connection.mode).toBe('dedicated');
    expect(formatCapabilityIdentity(connection)).toBe(
      'storage@acme-platform-qa.iam.gserviceaccount.com',
    );
  });

  it('formats impersonation as caller to target', () => {
    const connection = normalizeCapabilityConnection(
      {
        mode: 'impersonate',
        serviceAccount: 'k8s@acme-platform-qa.iam.gserviceaccount.com',
        impersonatorServiceAccount:
          'runtime@acme-platform-qa.iam.gserviceaccount.com',
        status: 'healthy',
      },
      'acme-platform-qa',
      'kubernetes',
    );
    expect(formatCapabilityIdentity(connection)).toBe(
      'runtime@acme-platform-qa.iam.gserviceaccount.com → k8s@acme-platform-qa.iam.gserviceaccount.com',
    );
  });

  it('fills missing capability identities when an environment is saved', () => {
    const environment = normalizeEnvironmentIdentities({
      id: 'env-demo',
      name: 'Demo',
      tier: 'qa',
      projectId: 'demo-project',
      regions: ['us-central1'],
      zones: ['us-central1-a'],
      connections: {},
      productionApprovalRequired: false,
      status: 'degraded',
    } satisfies Environment);
    expect(environment.connections.storage?.mode).toBe('dedicated');
    expect(environment.connections.storage?.serviceAccount).toContain(
      'dashboard-storage@demo-project',
    );
    expect(environment.connections['ip-whitelist']?.serviceAccount).toContain(
      'dashboard-ip-whitelist@demo-project',
    );
  });
});
