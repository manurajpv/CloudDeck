import { DevOpsWorkspacePage } from '@/components/devops/workspace-page';
import { requirePermission } from '@/features/auth/rbac/require';

export default async function IpWhitelistPage() {
  await requirePermission('ip-whitelist.view');
  return <DevOpsWorkspacePage kind="ip-whitelist" admin />;
}
