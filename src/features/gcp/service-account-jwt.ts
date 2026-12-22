import { createSign } from 'node:crypto';

export const CLOUD_PLATFORM_SCOPE =
  'https://www.googleapis.com/auth/cloud-platform';
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';

export interface ServiceAccountKey {
  client_email: string;
  private_key: string;
}

export function parseServiceAccountJson(raw: string): ServiceAccountKey {
  const parsed: unknown = JSON.parse(raw);
  if (
    typeof parsed !== 'object' ||
    parsed === null ||
    typeof (parsed as ServiceAccountKey).client_email !== 'string' ||
    typeof (parsed as ServiceAccountKey).private_key !== 'string'
  ) {
    throw new Error('GCP_SERVICE_ACCOUNT_JSON is not a service account key');
  }
  return parsed as ServiceAccountKey;
}

export function createServiceAccountJwt(
  key: ServiceAccountKey,
  nowSeconds = Math.floor(Date.now() / 1000),
): string {
  const header = { alg: 'RS256', typ: 'JWT' };
  const payload = {
    iss: key.client_email,
    scope: CLOUD_PLATFORM_SCOPE,
    aud: GOOGLE_TOKEN_URL,
    iat: nowSeconds,
    exp: nowSeconds + 3600,
  };
  const encoded = `${base64Url(JSON.stringify(header))}.${base64Url(JSON.stringify(payload))}`;
  const signer = createSign('RSA-SHA256');
  signer.update(encoded);
  signer.end();
  return `${encoded}.${signer.sign(key.private_key, 'base64url')}`;
}

function base64Url(value: string): string {
  return Buffer.from(value).toString('base64url');
}
