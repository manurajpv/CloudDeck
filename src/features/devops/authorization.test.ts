import { describe, expect, it } from 'vitest';
import { authorize } from './authorization';
import {
  hasAssignedPermission,
  stateWithEnvironments,
} from './effective-permissions';
import { createSeedState } from './fixtures';
import type { AccessRequest, AuthorizationResource } from './types';

const qaTerminal: AuthorizationResource = {
  environmentId: 'env-qa',
  projectId: 'acme-platform-qa',
  clusterName: 'qa-primary',
  namespace: 'payments',
  podName: 'payments-api-7d96c8-qa',
  podLabels: { 'access.company.io/terminal-enabled': 'true' },
  container: 'app',
};

describe('authorize', () => {
  it('rejects expired assignments', () => {
    const state = createSeedState();
    const assignment = state.assignments.find(
      ({ id }) => id === 'assignment-qa-terminal',
    );
    expect(assignment).toBeDefined();
    if (assignment) assignment.expiresAt = '2026-08-31T00:00:00.000Z';

    expect(
      authorize(
        state,
        'user-operator',
        'k8s.pod.exec',
        qaTerminal,
        new Date('2026-09-01T00:00:00.000Z'),
      ),
    ).toMatchObject({ allowed: false, reason: 'no-active-assignment' });
  });

  it.each(['revoked', 'suspended'] as const)(
    'rejects %s assignments',
    (status) => {
      const state = createSeedState();
      const assignment = state.assignments.find(
        ({ id }) => id === 'assignment-qa-terminal',
      );
      expect(assignment).toBeDefined();
      if (assignment) assignment.status = status;

      expect(
        authorize(
          state,
          'user-operator',
          'k8s.pod.exec',
          qaTerminal,
          new Date('2026-09-01T00:00:00.000Z'),
        ).allowed,
      ).toBe(false);
    },
  );

  it('allows environment-level Kubernetes access without pod labels', () => {
    const state = createSeedState();

    expect(
      authorize(state, 'user-operator', 'k8s.workload.view', {
        environmentId: 'env-qa',
        projectId: 'acme-platform-qa',
      }),
    ).toMatchObject({ allowed: true });
  });

  it('requires a current matching approval for privileged Production access', () => {
    const state = createSeedState();
    const resource: AuthorizationResource = {
      environmentId: 'env-production',
      projectId: 'acme-platform-prod',
      clusterName: 'production-primary',
      namespace: 'payments',
      podName: 'payments-api-7d96c8-production',
      podLabels: { 'access.company.io/terminal-enabled': 'true' },
      container: 'app',
    };
    const now = new Date('2026-09-01T00:00:00.000Z');

    expect(
      authorize(state, 'user-operator', 'k8s.pod.exec', resource, now),
    ).toMatchObject({
      allowed: false,
      reason: 'production-approval-required',
    });

    const approval: AccessRequest = {
      id: 'request-prod-terminal',
      userId: 'user-operator',
      environmentId: 'env-production',
      permission: 'k8s.pod.exec',
      scope: {
        clusterNames: ['production-primary'],
        namespaces: ['payments'],
        podLabels: { 'access.company.io/terminal-enabled': 'true' },
        containers: ['app'],
      },
      justification: 'Investigate incident INC-2048',
      status: 'approved',
      requestedAt: '2026-08-31T23:00:00.000Z',
      expiresAt: '2026-09-01T01:00:00.000Z',
      reviewedAt: '2026-08-31T23:05:00.000Z',
      reviewedBy: 'user-admin',
    };
    state.accessRequests.push(approval);

    expect(
      authorize(state, 'user-operator', 'k8s.pod.exec', resource, now),
    ).toMatchObject({
      allowed: true,
      accessRequestId: approval.id,
    });

    approval.expiresAt = now.toISOString();
    expect(
      authorize(state, 'user-operator', 'k8s.pod.exec', resource, now).allowed,
    ).toBe(false);
  });

  it('allows a capability from an approved request without a standing assignment', () => {
    const state = createSeedState();
    const auditor = state.users.find((user) => user.id === 'user-auditor');
    if (auditor) auditor.status = 'active';
    state.accessRequests.push({
      id: 'request-auditor-ip',
      userId: 'user-auditor',
      environmentId: 'env-qa',
      permission: 'ip-whitelist.apply',
      scope: { projectId: 'acme-platform-qa' },
      justification: 'Need to publish a hotfix from this network',
      status: 'approved',
      requestedAt: '2026-09-01T00:00:00.000Z',
      expiresAt: '2026-09-01T02:00:00.000Z',
      reviewedAt: '2026-09-01T00:05:00.000Z',
      reviewedBy: 'user-admin',
    });
    const now = new Date('2026-09-01T01:00:00.000Z');
    const resource = {
      environmentId: 'env-qa',
      projectId: 'acme-platform-qa',
    };

    expect(
      authorize(state, 'user-auditor', 'ip-whitelist.view', resource, now),
    ).toMatchObject({ allowed: true, accessRequestId: 'request-auditor-ip' });
    expect(
      authorize(state, 'user-auditor', 'ip-whitelist.apply', resource, now)
        .allowed,
    ).toBe(true);
  });

  it('allows storage after approval on a database environment', () => {
    const state = createSeedState();
    const databaseEnvironment = {
      ...state.environments[0]!,
      id: 'db-env',
      name: 'Real',
      projectId: 'real-project',
    };
    state.accessRequests.push({
      id: 'request-storage',
      userId: 'user-operator',
      environmentId: 'db-env',
      permission: 'storage.object.read',
      scope: { projectId: 'real-project' },
      justification: 'Need to download a build artifact',
      status: 'approved',
      requestedAt: '2026-09-01T00:00:00.000Z',
      expiresAt: '2026-09-01T02:00:00.000Z',
      reviewedAt: '2026-09-01T00:05:00.000Z',
      reviewedBy: 'user-admin',
    });
    const now = new Date('2026-09-01T01:00:00.000Z');
    const resource = { environmentId: 'db-env', projectId: 'real-project' };

    expect(
      authorize(state, 'user-operator', 'storage.bucket.list', resource, now)
        .allowed,
    ).toBe(false);

    const withDatabase = stateWithEnvironments(state, [databaseEnvironment]);
    expect(
      hasAssignedPermission(
        withDatabase,
        'user-operator',
        'storage.bucket.list',
        'db-env',
        now,
      ),
    ).toBe(true);
    expect(
      authorize(
        withDatabase,
        'user-operator',
        'storage.bucket.list',
        resource,
        now,
      ),
    ).toMatchObject({ allowed: true, accessRequestId: 'request-storage' });
  });
});
