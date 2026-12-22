import {
  accessTokenForEnvironment,
  authorizeLiveGcp,
  gcpErrorResponse,
  gcpJson,
} from '@/features/gcp/live-access';
import { NextResponse } from 'next/server';

interface GkeCluster {
  name?: string;
  location?: string;
  currentMasterVersion?: string;
  status?: string;
}

export async function GET(request: Request) {
  const denied = await authorizeLiveGcp('k8s.workload.view');
  if (denied) return denied;

  try {
    const params = new URL(request.url).searchParams;
    const { projectId, token } = await accessTokenForEnvironment(
      params.get('environmentId')?.trim() ?? '',
      'kubernetes',
    );
    const body = await gcpJson<{ clusters?: GkeCluster[] }>(
      `https://container.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/locations/-/clusters`,
      token,
    );
    return NextResponse.json({
      clusters: (body.clusters ?? []).map((cluster) => ({
        name: cluster.name ?? '',
        location: cluster.location ?? '',
        version: cluster.currentMasterVersion ?? '',
        status: mapClusterStatus(cluster.status),
      })),
    });
  } catch (error) {
    return gcpErrorResponse(error);
  }
}

function mapClusterStatus(status: string | undefined) {
  if (status === 'RUNNING') return 'running';
  if (status === 'RECONCILING' || status === 'PROVISIONING')
    return 'reconciling';
  return 'error';
}
