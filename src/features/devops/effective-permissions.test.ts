import { describe, expect, it } from 'vitest';
import { authorize } from './authorization';
import {
  alignRoleAssignments,
  getAssignedPermissions,
  hasAssignedPermission,
  stateWithEnvironments,
} from './effective-permissions';
import { createSeedState, createSystemRolesForEnvironment } from './fixtures';

describe('effective permissions', () => {
  it('unions permissions from active assignments', () => {
    const state = createSeedState();
    const permissions = getAssignedPermissions(state, 'user-operator');
    expect(permissions).toContain('storage.bucket.list');
    expect(permissions).toContain('ip-whitelist.apply');
    expect(permissions).toContain('k8s.pod.exec');
    expect(permissions).not.toContain('admin.user.manage');
  });

  it('scopes permissions to one environment', () => {
    const state = createSeedState();
    expect(
      hasAssignedPermission(state, 'user-operator', 'k8s.pod.exec', 'env-qa'),
    ).toBe(true);
    expect(
      hasAssignedPermission(
        state,
        'user-operator',
        'k8s.pod.exec',
        'env-staging',
      ),
    ).toBe(false);
  });

  it('returns nothing for a user with no assignments', () => {
    const state = createSeedState();
    expect(getAssignedPermissions(state, 'user-auditor')).toEqual([]);
  });

  it('treats an approved access request as permission to open the page', () => {
    const state = createSeedState();
    const auditor = state.users.find((user) => user.id === 'user-auditor');
    if (auditor) auditor.status = 'active';
    state.accessRequests.push({
      id: 'request-ip-whitelist',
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

    expect(
      hasAssignedPermission(
        state,
        'user-auditor',
        'ip-whitelist.view',
        'env-qa',
        now,
      ),
    ).toBe(true);
    expect(
      hasAssignedPermission(
        state,
        'user-auditor',
        'ip-whitelist.apply',
        'env-qa',
        now,
      ),
    ).toBe(true);
    expect(
      hasAssignedPermission(
        state,
        'user-auditor',
        'ip-whitelist.view',
        'env-production',
        now,
      ),
    ).toBe(false);
  });

  it('applies a demo storage role to the saved project', () => {
    const state = createSeedState();
    const project = {
      ...state.environments[0]!,
      id: 'db-project',
      name: 'Live',
      projectId: 'real-project',
    };
    state.roles.push(
      ...createSystemRolesForEnvironment(project.id, project.name),
    );
    const aligned = alignRoleAssignments(
      stateWithEnvironments(state, [project]),
      [project],
    );

    expect(
      authorize(aligned, 'user-operator', 'storage.bucket.list', {
        environmentId: project.id,
        projectId: project.projectId,
      }).allowed,
    ).toBe(true);
    expect(
      authorize(aligned, 'user-operator', 'storage.object.list', {
        environmentId: project.id,
        projectId: project.projectId,
      }).allowed,
    ).toBe(true);
  });
});
