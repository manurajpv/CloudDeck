import { DevOpsWorkspacePage } from '@/components/devops/workspace-page';
import { requirePermission } from '@/features/auth/rbac/require';

export default async function RolesPage() {
  await requirePermission('admin.role.manage');
  return <DevOpsWorkspacePage kind="roles" admin />;
}
