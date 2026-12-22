import { DevOpsWorkspacePage } from '@/components/devops/workspace-page';
import { requirePermission } from '@/features/auth/rbac/require';

export default async function KubernetesPage() {
  await requirePermission('k8s.workload.view');
  return <DevOpsWorkspacePage kind="kubernetes" admin />;
}
