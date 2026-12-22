import { DevOpsWorkspacePage } from '@/components/devops/workspace-page';
import { requireUser } from '@/features/auth/rbac/require';

export default async function KubernetesPage() {
  await requireUser();
  return <DevOpsWorkspacePage kind="kubernetes" />;
}
