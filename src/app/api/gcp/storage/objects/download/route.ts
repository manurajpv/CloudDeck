import { objectFileName } from '@/features/devops/storage';
import {
  accessTokenForEnvironment,
  authorizeLiveResource,
  gcpBinary,
  gcpErrorResponse,
  GcpRequestError,
} from '@/features/gcp/live-access';
import { NextResponse } from 'next/server';

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const bucket = params.get('bucket')?.trim() ?? '';
  const denied = await authorizeLiveResource('storage.object.read', {
    environmentId: params.get('environmentId')?.trim() ?? '',
    bucketName: bucket,
  });
  if (denied) return denied;

  try {
    const name = params.get('name')?.trim();
    if (!bucket) throw new GcpRequestError('bucket is required', 400);
    if (!name) throw new GcpRequestError('name is required', 400);
    const { token } = await accessTokenForEnvironment(
      params.get('environmentId')?.trim() ?? '',
      'storage',
    );
    const upstream = await gcpBinary(
      `https://storage.googleapis.com/storage/v1/b/${encodeURIComponent(bucket)}/o/${encodeURIComponent(name)}?alt=media`,
      token,
    );
    const headers = new Headers();
    const contentType = upstream.headers.get('content-type');
    const contentLength = upstream.headers.get('content-length');
    if (contentType) headers.set('Content-Type', contentType);
    if (contentLength) headers.set('Content-Length', contentLength);
    headers.set('Cache-Control', 'no-store');
    headers.set('Content-Disposition', attachmentDisposition(name));
    return new NextResponse(upstream.body, { headers });
  } catch (error) {
    return gcpErrorResponse(error);
  }
}

function attachmentDisposition(name: string): string {
  const filename = objectFileName(name).replace(/[\r\n"]/g, '') || 'download';
  return `attachment; filename="${filename}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}
