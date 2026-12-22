import { DevOpsWorkspacePage } from '@/components/devops/workspace-page';
import { requirePermission } from '@/features/auth/rbac/require';

const AdminDashboardPage = async () => {
  await requirePermission('dashboard.view:admin');
  return <DevOpsWorkspacePage kind="overview" admin />;
};

export default AdminDashboardPage;
