import { DevOpsWorkspacePage } from '@/components/devops/workspace-page';
import { requireUser } from '@/features/auth/rbac/require';

export default async function IpWhitelistPage() {
  await requireUser();
  return <DevOpsWorkspacePage kind="ip-whitelist" />;
}
