import { DevOpsWorkspacePage } from '@/components/devops/workspace-page';
import { requirePermission } from '@/features/auth/rbac/require';

export default async function EnvironmentsPage() {
  await requirePermission('admin.environment.manage');
  return <DevOpsWorkspacePage kind="environments" admin />;
}
