import { env } from '@/libs/env';
import { getDemoRoleByEmail } from '../demo/accounts';
import { DEVOPS_PERMISSIONS } from './permissions';
import type { AuthPermission, DevOpsPermission, UserRole } from './permissions';

const ROLE_PERMISSIONS = {
  user: ['dashboard.view:user'],
  admin: ['dashboard.view:user', 'dashboard.view:admin', ...DEVOPS_PERMISSIONS],
} as const satisfies Record<UserRole, readonly AuthPermission[]>;

export function getPermissionsForRole(role: UserRole): AuthPermission[] {
  return [...ROLE_PERMISSIONS[role]];
}

export const DEVOPS_ROLE_PERMISSIONS = {
  'platform-administrator': DEVOPS_PERMISSIONS,
  'security-auditor': ['audit.read'],
  'storage-metadata-viewer': ['storage.bucket.list', 'storage.object.list'],
  'storage-object-reader': [
    'storage.bucket.list',
    'storage.object.list',
    'storage.object.read',
    'storage.object.write',
  ],
  'ip-whitelist-viewer': ['ip-whitelist.view'],
  'ip-whitelist-operator': ['ip-whitelist.view', 'ip-whitelist.apply'],
  'kubernetes-viewer': ['k8s.workload.view'],
  'pod-log-reader': ['k8s.workload.view', 'k8s.pod.logs'],
  'pod-terminal-operator': [
    'k8s.workload.view',
    'k8s.pod.logs',
    'k8s.pod.exec',
  ],
} as const satisfies Record<string, readonly DevOpsPermission[]>;

export type DevOpsRoleKey = keyof typeof DEVOPS_ROLE_PERMISSIONS;

export function getRoleFromEmail(
  email: string | null | undefined,
  adminEmails: readonly string[],
): UserRole {
  if (!email) return 'user';
  const normalized = email.toLowerCase();
  if (adminEmails.includes(normalized)) return 'admin';
  if (env.NEXT_PUBLIC_DEMO_MODE) {
    return getDemoRoleByEmail(normalized) ?? 'user';
  }
  return 'user';
}
