import { DevOpsWorkspacePage } from '@/components/devops/workspace-page';
import { requirePermission } from '@/features/auth/rbac/require';

export default async function StoragePage() {
  await requirePermission('storage.bucket.list');
  return <DevOpsWorkspacePage kind="storage" admin />;
}
