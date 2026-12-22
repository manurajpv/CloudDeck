import { DevOpsWorkspacePage } from '@/components/devops/workspace-page';
import { requirePermission } from '@/features/auth/rbac/require';

export default async function UsersPage() {
  await requirePermission('admin.user.manage');
  return <DevOpsWorkspacePage kind="users" admin />;
}
