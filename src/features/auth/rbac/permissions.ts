export type UserRole = 'admin' | 'user';

export const DEVOPS_PERMISSIONS = [
  'storage.bucket.list',
  'storage.object.list',
  'storage.object.read',
  'storage.object.write',
  'ip-whitelist.view',
  'ip-whitelist.apply',
  'k8s.workload.view',
  'k8s.pod.logs',
  'k8s.pod.exec',
  'admin.user.manage',
  'admin.role.manage',
  'admin.environment.manage',
  'admin.access-request.review',
  'audit.read',
] as const;

export type DevOpsPermission = (typeof DEVOPS_PERMISSIONS)[number];

export type AuthPermission =
  | 'dashboard.view:user'
  | 'dashboard.view:admin'
  | DevOpsPermission;
