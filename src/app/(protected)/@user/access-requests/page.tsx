import { DevOpsWorkspacePage } from '@/components/devops/workspace-page';
import { requirePermission } from '@/features/auth/rbac/require';

export default async function AccessRequestsPage() {
  await requirePermission('dashboard.view:user');
  return <DevOpsWorkspacePage kind="access-requests" />;
}
