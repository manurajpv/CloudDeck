import type { AuthPermission } from '@/features/auth/rbac/permissions';
import { permissionsGrantedBy } from './capability-grants';
import type {
  AccessRequest,
  DevOpsState,
  Environment,
  RoleAssignment,
} from './types';

function getApprovedRequests(
  state: DevOpsState,
  userId: string,
  now: Date,
): AccessRequest[] {
  const time = now.getTime();
  const user = state.users.find((candidate) => candidate.id === userId);
  if (!user || user.status !== 'active') return [];

  return state.accessRequests.filter((request) => {
    if (
      request.userId !== userId ||
      request.status !== 'approved' ||
      Date.parse(request.expiresAt) <= time
    ) {
      return false;
    }
    const environment = state.environments.find(
      (candidate) => candidate.id === request.environmentId,
    );
    return Boolean(environment && environment.status !== 'disabled');
  });
}

export function stateWithEnvironments(
  state: DevOpsState,
  environments: readonly Environment[],
): DevOpsState {
  if (environments.length === 0) return state;
  const byId = new Map(
    state.environments.map((environment) => [environment.id, environment]),
  );
  for (const environment of environments) byId.set(environment.id, environment);
  return { ...state, environments: [...byId.values()] };
}

const FIXTURE_ROLE_ID = /^role-env-(?:qa|staging|production)-(.+)$/;

export function alignRoleAssignments(
  state: DevOpsState,
  environments: readonly Environment[],
): DevOpsState {
  const target = environments.length === 1 ? environments[0] : undefined;
  if (!target) return state;
  const assignments = state.assignments.map((assignment) => {
    if (assignment.environmentId === target.id) return assignment;
    const suffix = FIXTURE_ROLE_ID.exec(assignment.roleId)?.[1];
    if (!suffix) return assignment;
    const roleId = `role-${target.id}-${suffix}`;
    if (!state.roles.some((role) => role.id === roleId)) return assignment;
    return {
      ...assignment,
      environmentId: target.id,
      roleId,
      scope: { ...assignment.scope, projectId: target.projectId },
    };
  });
  const changed = assignments.some(
    (assignment, index) => assignment !== state.assignments[index],
  );
  return changed ? { ...state, assignments } : state;
}

export function getActiveAssignments(
  state: DevOpsState,
  userId: string,
  now = new Date(),
): RoleAssignment[] {
  const time = now.getTime();
  const user = state.users.find((candidate) => candidate.id === userId);
  if (!user || user.status !== 'active') return [];

  return state.assignments.filter((assignment) => {
    if (
      assignment.userId !== userId ||
      assignment.status !== 'active' ||
      Date.parse(assignment.validFrom) > time ||
      (assignment.expiresAt !== undefined &&
        Date.parse(assignment.expiresAt) <= time)
    ) {
      return false;
    }
    const environment = state.environments.find(
      (candidate) => candidate.id === assignment.environmentId,
    );
    return Boolean(environment && environment.status !== 'disabled');
  });
}

export function getAssignedPermissions(
  state: DevOpsState,
  userId: string,
  environmentId?: string,
  now = new Date(),
): AuthPermission[] {
  const permissions = new Set<AuthPermission>();
  for (const assignment of getActiveAssignments(state, userId, now)) {
    if (environmentId && assignment.environmentId !== environmentId) continue;
    const role = state.roles.find(
      (candidate) => candidate.id === assignment.roleId,
    );
    role?.permissions.forEach((permission) => {
      permissionsGrantedBy(permission).forEach((granted) =>
        permissions.add(granted),
      );
    });
  }
  for (const request of getApprovedRequests(state, userId, now)) {
    if (environmentId && request.environmentId !== environmentId) continue;
    permissionsGrantedBy(request.permission).forEach((permission) =>
      permissions.add(permission),
    );
  }
  return [...permissions];
}

export function hasAssignedPermission(
  state: DevOpsState,
  userId: string,
  permission: AuthPermission,
  environmentId?: string,
  now = new Date(),
): boolean {
  return getAssignedPermissions(state, userId, environmentId, now).includes(
    permission,
  );
}

export function getAssignedEnvironmentIds(
  state: DevOpsState,
  userId: string,
  now = new Date(),
): string[] {
  return [
    ...new Set([
      ...getActiveAssignments(state, userId, now).map(
        (assignment) => assignment.environmentId,
      ),
      ...getApprovedRequests(state, userId, now).map(
        (request) => request.environmentId,
      ),
    ]),
  ];
}
