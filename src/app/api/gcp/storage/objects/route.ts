import {
  accessTokenForEnvironment,
  authorizeLiveResource,
  gcpErrorResponse,
  gcpJson,
  GcpRequestError,
} from '@/features/gcp/live-access';
import { NextResponse } from 'next/server';

interface GcsObject {
  name?: string;
  contentType?: string;
  size?: string;
  updated?: string;
  generation?: string;
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const bucket = params.get('bucket')?.trim() ?? '';
  const denied = await authorizeLiveResource('storage.object.list', {
    environmentId: params.get('environmentId')?.trim() ?? '',
    bucketName: bucket,
  });
  if (denied) return denied;

  try {
    if (!bucket) throw new GcpRequestError('bucket is required', 400);
    const { token } = await accessTokenForEnvironment(
      params.get('environmentId')?.trim() ?? '',
      'storage',
    );
    const prefix = params.get('prefix') ?? '';
    const objects: GcsObject[] = [];
    let pageToken = '';
    for (let page = 0; page < 5; page += 1) {
      const query = new URLSearchParams({ maxResults: '1000' });
      if (prefix) query.set('prefix', prefix);
      if (pageToken) query.set('pageToken', pageToken);
      const body = await gcpJson<{
        items?: GcsObject[];
        nextPageToken?: string;
      }>(
        `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}/o?${query}`,
        token,
      );
      objects.push(...(body.items ?? []));
      if (!body.nextPageToken) break;
      pageToken = body.nextPageToken;
    }
    return NextResponse.json({
      objects: objects
        .filter((object) => object.name)
        .map((object) => ({
          name: object.name as string,
          contentType: object.contentType ?? 'application/octet-stream',
          sizeBytes: Number(object.size ?? 0),
          updatedAt: object.updated ?? '',
          generation: object.generation ?? '',
        })),
    });
  } catch (error) {
    return gcpErrorResponse(error);
  }
}
