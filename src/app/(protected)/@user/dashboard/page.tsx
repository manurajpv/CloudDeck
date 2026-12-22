import { DevOpsWorkspacePage } from '@/components/devops/workspace-page';
import { requirePermission } from '@/features/auth/rbac/require';

const UserDashboardPage = async () => {
  await requirePermission('dashboard.view:user');
  return <DevOpsWorkspacePage kind="overview" />;
};

export default UserDashboardPage;
