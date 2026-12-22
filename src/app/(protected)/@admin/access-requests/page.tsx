import { DevOpsWorkspacePage } from '@/components/devops/workspace-page';
import { requirePermission } from '@/features/auth/rbac/require';

export default async function AccessRequestsPage() {
  await requirePermission('admin.access-request.review');
  return <DevOpsWorkspacePage kind="access-requests" admin />;
}
