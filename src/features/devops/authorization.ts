import type { AuthPermission } from '@/features/auth/rbac/permissions';
import { permissionCovers } from './capability-grants';
import type {
  AccessRequest,
  AuthorizationDecision,
  AuthorizationResource,
  DevOpsState,
  ResourceScope,
} from './types';

const PRODUCTION_APPROVAL_PERMISSIONS = new Set<AuthPermission>([
  'k8s.pod.exec',
]);

function includesOrUnrestricted(
  values: string[] | undefined,
  value: string | undefined,
): boolean {
  return value === undefined || values === undefined || values.includes(value);
}

function labelsMatch(
  required: Record<string, string> | undefined,
  actual: Record<string, string> | undefined,
): boolean {
  if (!required) return true;
  // Environment-level checks omit resource labels. Enforce labels only when a
  // concrete resource is being authorized.
  if (actual === undefined) return true;
  return Object.entries(required).every(
    ([key, value]) => actual[key] === value,
  );
}

export function scopeMatches(
  scope: ResourceScope,
  resource: AuthorizationResource,
): boolean {
  return (
    (scope.projectId === undefined || scope.projectId === resource.projectId) &&
    includesOrUnrestricted(scope.bucketNames, resource.bucketName) &&
    includesOrUnrestricted(scope.instanceNames, resource.instanceName) &&
    labelsMatch(scope.instanceLabels, resource.instanceLabels) &&
    includesOrUnrestricted(scope.clusterNames, resource.clusterName) &&
    includesOrUnrestricted(scope.namespaces, resource.namespace) &&
    includesOrUnrestricted(scope.workloadNames, resource.workloadName) &&
    includesOrUnrestricted(scope.podNames, resource.podName) &&
    labelsMatch(scope.podLabels, resource.podLabels) &&
    includesOrUnrestricted(scope.containers, resource.container)
  );
}

function activeApproval(
  requests: readonly AccessRequest[],
  userId: string,
  permission: AuthPermission,
  resource: AuthorizationResource,
  now: Date,
): AccessRequest | undefined {
  return requests.find(
    (request) =>
      request.userId === userId &&
      request.environmentId === resource.environmentId &&
      permissionCovers(request.permission, permission) &&
      request.status === 'approved' &&
      Date.parse(request.expiresAt) > now.getTime() &&
      scopeMatches(request.scope, resource),
  );
}

export function authorize(
  state: DevOpsState,
  userId: string,
  permission: AuthPermission,
  resource: AuthorizationResource,
  now = new Date(),
): AuthorizationDecision {
  const user = state.users.find((candidate) => candidate.id === userId);
  if (!user || user.status !== 'active')
    return { allowed: false, reason: 'user-inactive' };

  const environment = state.environments.find(
    (candidate) => candidate.id === resource.environmentId,
  );
  if (!environment || environment.status === 'disabled') {
    return { allowed: false, reason: 'environment-unavailable' };
  }

  const time = now.getTime();
  const capableAssignments = state.assignments.filter((assignment) => {
    if (
      assignment.userId !== userId ||
      assignment.environmentId !== resource.environmentId ||
      assignment.status !== 'active' ||
      Date.parse(assignment.validFrom) > time ||
      (assignment.expiresAt !== undefined &&
        Date.parse(assignment.expiresAt) <= time)
    ) {
      return false;
    }
    const role = state.roles.find(
      (candidate) => candidate.id === assignment.roleId,
    );
    return (
      role?.permissions.some((granted) =>
        permissionCovers(granted, permission),
      ) ?? false
    );
  });

  if (capableAssignments.length === 0) {
    const approval = activeApproval(
      state.accessRequests,
      userId,
      permission,
      resource,
      now,
    );
    if (approval) {
      return {
        allowed: true,
        reason: 'allowed',
        accessRequestId: approval.id,
      };
    }
    return { allowed: false, reason: 'no-active-assignment' };
  }

  const assignment = capableAssignments.find((candidate) =>
    scopeMatches(candidate.scope, resource),
  );
  if (!assignment) return { allowed: false, reason: 'outside-scope' };

  if (
    environment.tier === 'production' &&
    environment.productionApprovalRequired &&
    PRODUCTION_APPROVAL_PERMISSIONS.has(permission)
  ) {
    const approval = activeApproval(
      state.accessRequests,
      userId,
      permission,
      resource,
      now,
    );
    if (!approval) {
      return {
        allowed: false,
        reason: 'production-approval-required',
        assignmentId: assignment.id,
      };
    }
    return {
      allowed: true,
      reason: 'allowed',
      assignmentId: assignment.id,
      accessRequestId: approval.id,
    };
  }

  return { allowed: true, reason: 'allowed', assignmentId: assignment.id };
}
