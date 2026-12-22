import { DevOpsWorkspacePage } from '@/components/devops/workspace-page';
import { requireUser } from '@/features/auth/rbac/require';

export default async function StoragePage() {
  await requireUser();
  return <DevOpsWorkspacePage kind="storage" />;
}
