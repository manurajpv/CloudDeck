import 'server-only';

import type { CapabilityConnection } from '@/features/devops';
import { env } from '@/libs/env';
import { readFile } from 'node:fs/promises';
import { usesSimulatedGcp } from './app-environment';
import {
  CLOUD_PLATFORM_SCOPE,
  GOOGLE_TOKEN_URL,
  createServiceAccountJwt,
  parseServiceAccountJson,
  type ServiceAccountKey,
} from './service-account-jwt';
import { getCachedServiceAccount } from './service-account-vault';

const METADATA_TOKEN_URL =
  'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token';
const METADATA_EMAIL_URL =
  'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/email';

export interface GcpAccessIdentity {
  email: string;
  simulated: boolean;
  impersonated?: boolean;
  token?: string;
}

export async function getCapabilityAccessIdentity(
  connection: CapabilityConnection,
): Promise<GcpAccessIdentity> {
  if (usesSimulatedGcp()) {
    return {
      email: connection.serviceAccount,
      simulated: true,
      impersonated: connection.mode === 'impersonate',
    };
  }

  if (connection.mode === 'dedicated') {
    const cached = await getCachedServiceAccount(connection.serviceAccount);
    if (cached) {
      return identityFromKey(cached);
    }
  }

  const source = await getRuntimeAccessToken();
  const shouldImpersonate =
    connection.mode === 'impersonate' ||
    source.email !== connection.serviceAccount;

  if (!shouldImpersonate) {
    return {
      email: source.email,
      simulated: false,
      token: source.token,
    };
  }

  const token = await impersonateServiceAccount(
    source.token,
    connection.serviceAccount,
  );
  return {
    email: connection.serviceAccount,
    simulated: false,
    impersonated: true,
    token,
  };
}

async function identityFromKey(
  key: ServiceAccountKey,
): Promise<GcpAccessIdentity> {
  return {
    email: key.client_email,
    simulated: false,
    token: await exchangeJwtForAccessToken(createServiceAccountJwt(key)),
  };
}

async function getRuntimeAccessToken(): Promise<{
  email: string;
  token: string;
}> {
  const json = env.GCP_SERVICE_ACCOUNT_JSON;
  if (json) {
    const key = parseServiceAccountJson(json);
    return {
      email: key.client_email,
      token: await exchangeJwtForAccessToken(createServiceAccountJwt(key)),
    };
  }

  const credentialsPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (credentialsPath) {
    const key = parseServiceAccountJson(
      await readFile(credentialsPath, 'utf8'),
    );
    return {
      email: key.client_email,
      token: await exchangeJwtForAccessToken(createServiceAccountJwt(key)),
    };
  }

  return getMetadataIdentity();
}

async function exchangeJwtForAccessToken(assertion: string): Promise<string> {
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  const body = (await response.json()) as { access_token?: string };
  if (!response.ok || !body.access_token) {
    throw new Error('Failed to exchange the runtime service account JWT');
  }
  return body.access_token;
}

async function getMetadataIdentity(): Promise<{
  email: string;
  token: string;
}> {
  const [tokenResponse, emailResponse] = await Promise.all([
    fetch(METADATA_TOKEN_URL, {
      headers: { 'Metadata-Flavor': 'Google' },
    }),
    fetch(METADATA_EMAIL_URL, {
      headers: { 'Metadata-Flavor': 'Google' },
    }),
  ]);
  if (!tokenResponse.ok || !emailResponse.ok) {
    throw new Error(
      'No runtime service account is configured. Set GCP_SERVICE_ACCOUNT_JSON or GOOGLE_APPLICATION_CREDENTIALS.',
    );
  }
  const tokenBody = (await tokenResponse.json()) as { access_token?: string };
  const email = (await emailResponse.text()).trim();
  if (!tokenBody.access_token || !email) {
    throw new Error('The GCP metadata server did not return a usable identity');
  }
  return { email, token: tokenBody.access_token };
}

async function impersonateServiceAccount(
  sourceToken: string,
  target: string,
): Promise<string> {
  const response = await fetch(
    `https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${encodeURIComponent(target)}:generateAccessToken`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${sourceToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        scope: [CLOUD_PLATFORM_SCOPE],
        lifetime: '3600s',
      }),
    },
  );
  const body = (await response.json()) as { accessToken?: string };
  if (!response.ok || !body.accessToken) {
    throw new Error(`Could not impersonate ${target}`);
  }
  return body.accessToken;
}
