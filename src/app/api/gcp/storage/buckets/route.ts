import { hasPermission } from '@/features/auth/rbac/can';
import { getCurrentUser } from '@/features/auth/server/get-current-user';
import { grantAllows } from '@/features/devops/access-grants';
import { listAccessGrants } from '@/features/devops/access-grant-store';
import { getEnvironment } from '@/features/devops/environment-store';
import {
  accessTokenForEnvironment,
  authorizeLiveResource,
  gcpErrorResponse,
  gcpJson,
} from '@/features/gcp/live-access';
import { NextResponse } from 'next/server';

interface GcsBucket {
  name?: string;
  location?: string;
  storageClass?: string;
}

export async function GET(request: Request) {
  const environmentId =
    new URL(request.url).searchParams.get('environmentId')?.trim() ?? '';
  const denied = await authorizeLiveResource('storage.bucket.list', {
    environmentId,
  });
  if (denied) return denied;

  try {
    const user = await getCurrentUser();
    const { projectId, token } = await accessTokenForEnvironment(
      environmentId,
      'storage',
    );
    const body = await gcpJson<{ items?: GcsBucket[] }>(
      `https://storage.googleapis.com/storage/v1/b?project=${encodeURIComponent(projectId)}`,
      token,
    );
    let buckets = (body.items ?? []).map((bucket) => ({
      name: bucket.name ?? '',
      location: bucket.location ?? '',
      storageClass: bucket.storageClass ?? 'STANDARD',
    }));
    if (user && !hasPermission(user.permissions, 'storage.bucket.list')) {
      const environment = await getEnvironment(environmentId);
      const grants = environment
        ? await listAccessGrants(user.email, environmentId)
        : [];
      buckets = buckets.filter(
        (bucket) =>
          environment &&
          grantAllows(grants, user.email, 'storage.bucket.list', environment, {
            environmentId,
            projectId: environment.projectId,
            bucketName: bucket.name,
          }),
      );
    }
    return NextResponse.json({ buckets });
  } catch (error) {
    return gcpErrorResponse(error);
  }
}
