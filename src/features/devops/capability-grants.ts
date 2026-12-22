import type { AuthPermission } from '@/features/auth/rbac/permissions';

const IMPLIED_BY: Partial<Record<AuthPermission, readonly AuthPermission[]>> = {
  'ip-whitelist.apply': ['ip-whitelist.view'],
  'storage.object.write': [
    'storage.object.read',
    'storage.object.list',
    'storage.bucket.list',
  ],
  'storage.object.read': ['storage.object.list', 'storage.bucket.list'],
  'storage.object.list': ['storage.bucket.list'],
  'k8s.pod.exec': ['k8s.pod.logs', 'k8s.workload.view'],
  'k8s.pod.logs': ['k8s.workload.view'],
};

export function permissionsGrantedBy(
  permission: AuthPermission,
): AuthPermission[] {
  return [permission, ...(IMPLIED_BY[permission] ?? [])];
}

export function permissionCovers(
  granted: AuthPermission,
  needed: AuthPermission,
): boolean {
  return permissionsGrantedBy(granted).includes(needed);
}
