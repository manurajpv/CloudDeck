import type { AuthPermission } from '@/features/auth/rbac/permissions';
import { authorize } from './authorization';
import type {
  AuthorizationResource,
  DevOpsState,
  Environment,
  ResourceScope,
} from './types';

const OPEN_ENDED = '2099-01-01T00:00:00.000Z';

export interface AccessGrant {
  id: string;
  environmentId: string;
  userEmail: string;
  permission: AuthPermission;
  scope: ResourceScope;
  expiresAt?: string;
}

export function collectAccessGrants(
  state: DevOpsState,
  now = new Date(),
): AccessGrant[] {
  const time = now.getTime();
  const grants: AccessGrant[] = [];

  for (const assignment of state.assignments) {
    if (assignment.status !== 'active') continue;
    if (Date.parse(assignment.validFrom) > time) continue;
    if (
      assignment.expiresAt !== undefined &&
      Date.parse(assignment.expiresAt) <= time
    ) {
      continue;
    }
    const user = state.users.find(
      (candidate) => candidate.id === assignment.userId,
    );
    if (!user || user.status !== 'active') continue;
    const role = state.roles.find(
      (candidate) => candidate.id === assignment.roleId,
    );
    if (!role) continue;
    for (const permission of role.permissions) {
      grants.push({
        id: `${assignment.id}:${permission}`,
        environmentId: assignment.environmentId,
        userEmail: user.email.toLowerCase(),
        permission,
        scope: assignment.scope,
        expiresAt: assignment.expiresAt,
      });
    }
  }

  for (const request of state.accessRequests) {
    if (request.status !== 'approved') continue;
    if (Date.parse(request.expiresAt) <= time) continue;
    const user = state.users.find(
      (candidate) => candidate.id === request.userId,
    );
    if (!user || user.status !== 'active') continue;
    grants.push({
      id: request.id,
      environmentId: request.environmentId,
      userEmail: user.email.toLowerCase(),
      permission: request.permission,
      scope: request.scope,
      expiresAt: request.expiresAt,
    });
  }

  return grants;
}

export function grantAllows(
  grants: readonly AccessGrant[],
  email: string,
  permission: AuthPermission,
  environment: Environment,
  resource: AuthorizationResource,
  now = new Date(),
): boolean {
  const userId = email.toLowerCase();
  const state: DevOpsState = {
    users: [
      {
        id: userId,
        email: userId,
        displayName: userId,
        status: 'active',
        mfaEnabled: false,
        createdAt: now.toISOString(),
      },
    ],
    roles: [],
    assignments: [],
    environments: [environment],
    buckets: [],
    objects: [],
    vpcs: [],
    ipWhitelists: [],
    clusters: [],
    namespaces: [],
    workloads: [],
    pods: [],
    logs: [],
    accessRequests: grants
      .filter(
        (grant) =>
          grant.userEmail.toLowerCase() === userId &&
          grant.environmentId === environment.id,
      )
      .map((grant) => ({
        id: grant.id,
        userId,
        environmentId: grant.environmentId,
        permission: grant.permission,
        scope: grant.scope,
        justification: 'Stored access grant',
        status: 'approved' as const,
        requestedAt: now.toISOString(),
        expiresAt: grant.expiresAt ?? OPEN_ENDED,
      })),
    terminalSessions: [],
    auditEvents: [],
  };
  return authorize(state, userId, permission, resource, now).allowed;
}
