import { DevOpsWorkspacePage } from '@/components/devops/workspace-page';
import { requirePermission } from '@/features/auth/rbac/require';

export default async function AuditPage() {
  await requirePermission('audit.read');
  return <DevOpsWorkspacePage kind="audit" admin />;
}
