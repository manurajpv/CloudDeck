import {
  accessTokenForEnvironment,
  authorizeLiveGcp,
  gcpErrorResponse,
  gcpJson,
} from '@/features/gcp/live-access';
import { NextResponse } from 'next/server';

interface ComputeNetwork {
  id?: string;
  name?: string;
  IPv4Range?: string;
  autoCreateSubnetworks?: boolean;
}

export async function GET(request: Request) {
  const denied = await authorizeLiveGcp('ip-whitelist.view');
  if (denied) return denied;

  try {
    const params = new URL(request.url).searchParams;
    const { projectId, token } = await accessTokenForEnvironment(
      params.get('environmentId')?.trim() ?? '',
      'ip-whitelist',
    );
    const body = await gcpJson<{ items?: ComputeNetwork[] }>(
      `https://compute.googleapis.com/compute/v1/projects/${encodeURIComponent(projectId)}/global/networks`,
      token,
    );
    return NextResponse.json({
      networks: (body.items ?? []).map((network) => ({
        id: network.id ?? network.name ?? '',
        name: network.name ?? '',
        cidr:
          network.IPv4Range || (network.autoCreateSubnetworks ? 'auto' : ''),
        region: 'global',
        isDefault: network.name === 'default',
      })),
    });
  } catch (error) {
    return gcpErrorResponse(error);
  }
}
