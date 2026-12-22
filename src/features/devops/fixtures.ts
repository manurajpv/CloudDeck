import { DEVOPS_ROLE_PERMISSIONS } from '@/features/auth/rbac/roles';
import type {
  DevOpsState,
  Environment,
  KubernetesPod,
  ResourceScope,
  Role,
} from './types';

const createdAt = '2026-08-15T09:00:00.000Z';

const environments: Environment[] = [
  {
    id: 'env-qa',
    name: 'QA',
    tier: 'qa',
    projectId: 'acme-platform-qa',
    regions: ['us-central1'],
    zones: ['us-central1-a', 'us-central1-b'],
    productionApprovalRequired: false,
    status: 'connected',
    connections: dedicatedConnections('qa', 'healthy'),
  },
  {
    id: 'env-staging',
    name: 'Staging',
    tier: 'staging',
    projectId: 'acme-platform-staging',
    regions: ['us-central1'],
    zones: ['us-central1-a'],
    productionApprovalRequired: false,
    status: 'connected',
    defaultImpersonatorServiceAccount:
      'clouddeck-runtime@acme-platform-staging.iam.gserviceaccount.com',
    connections: impersonatedConnections('staging', 'healthy'),
  },
  {
    id: 'env-production',
    name: 'Production',
    tier: 'production',
    projectId: 'acme-platform-prod',
    regions: ['us-central1', 'us-east1'],
    zones: ['us-central1-a', 'us-east1-b'],
    productionApprovalRequired: true,
    status: 'connected',
    defaultImpersonatorServiceAccount:
      'clouddeck-runtime@acme-platform-prod.iam.gserviceaccount.com',
    connections: {
      ...impersonatedConnections('prod', 'healthy'),
      storage: {
        mode: 'dedicated',
        serviceAccount:
          'dashboard-storage@acme-platform-prod.iam.gserviceaccount.com',
        status: 'healthy',
        checkedAt: '2026-09-01T07:30:00.000Z',
      },
    },
  },
];

function dedicatedConnections(suffix: string, status: 'healthy' | 'degraded') {
  return Object.fromEntries(
    ['storage', 'ip-whitelist', 'kubernetes', 'terminal'].map((capability) => [
      capability,
      {
        mode: 'dedicated' as const,
        serviceAccount: `dashboard-${capability}@acme-platform-${suffix}.iam.gserviceaccount.com`,
        status,
        checkedAt: '2026-09-01T07:30:00.000Z',
      },
    ]),
  ) as Environment['connections'];
}

function impersonatedConnections(
  suffix: string,
  status: 'healthy' | 'degraded',
) {
  const impersonator = `clouddeck-runtime@acme-platform-${suffix}.iam.gserviceaccount.com`;
  return Object.fromEntries(
    ['storage', 'ip-whitelist', 'kubernetes', 'terminal'].map((capability) => [
      capability,
      {
        mode: 'impersonate' as const,
        serviceAccount: `dashboard-${capability}@acme-platform-${suffix}.iam.gserviceaccount.com`,
        impersonatorServiceAccount: impersonator,
        status,
        checkedAt: '2026-09-01T07:30:00.000Z',
      },
    ]),
  ) as Environment['connections'];
}

const roleNames: Record<keyof typeof DEVOPS_ROLE_PERMISSIONS, string> = {
  'platform-administrator': 'Platform Administrator',
  'security-auditor': 'Security Auditor',
  'storage-metadata-viewer': 'Storage Metadata Viewer',
  'storage-object-reader': 'Storage Object Reader',
  'ip-whitelist-viewer': 'IP Whitelist Viewer',
  'ip-whitelist-operator': 'IP Whitelist Operator',
  'kubernetes-viewer': 'Kubernetes Viewer',
  'pod-log-reader': 'Pod Log Reader',
  'pod-terminal-operator': 'Pod Terminal Operator',
};

export function createSystemRolesForEnvironment(
  environmentId: string,
  environmentName: string,
): Role[] {
  return Object.entries(DEVOPS_ROLE_PERMISSIONS).map(([id, permissions]) => {
    const name = roleNames[id as keyof typeof roleNames];
    return {
      id: `role-${environmentId}-${id}`,
      environmentId,
      name,
      description: `Built-in ${name.toLowerCase()} role for ${environmentName}`,
      permissions: [...permissions],
      system: true,
    };
  });
}

const terminalScope: ResourceScope = {
  projectId: 'acme-platform-qa',
  clusterNames: ['qa-primary'],
  namespaces: ['payments', 'notifications'],
  podLabels: { 'access.company.io/terminal-enabled': 'true' },
  containers: ['app'],
};

function pods(environment: 'qa' | 'staging' | 'production'): KubernetesPod[] {
  return [
    {
      id: `pod-${environment}-payments-api`,
      workloadId: `workload-${environment}-payments-api`,
      name: `payments-api-7d96c8-${environment}`,
      phase: 'Running',
      nodeName: `gke-${environment}-pool-a-001`,
      containers: ['app', 'otel-agent'],
      labels: {
        app: 'payments-api',
        'access.company.io/terminal-enabled':
          environment === 'production' ? 'false' : 'true',
      },
      privileged: false,
      hostNetwork: false,
    },
  ];
}

export function createSeedState(): DevOpsState {
  const tiers = ['qa', 'staging', 'production'] as const;
  return structuredClone({
    users: [
      {
        id: 'user-admin',
        email: 'admin@test.com',
        displayName: 'Avery Platform',
        status: 'active',
        mfaEnabled: true,
        createdAt,
        lastSeenAt: '2026-09-01T08:00:00.000Z',
      },
      {
        id: 'user-operator',
        email: 'user@test.com',
        displayName: 'Jordan Operator',
        status: 'active',
        mfaEnabled: true,
        createdAt,
        lastSeenAt: '2026-08-31T15:20:00.000Z',
      },
      {
        id: 'user-auditor',
        email: 'security@acme.example',
        displayName: 'Morgan Auditor',
        status: 'invited',
        mfaEnabled: false,
        createdAt,
      },
    ],
    roles: tiers.flatMap((tier) =>
      createSystemRolesForEnvironment(
        `env-${tier}`,
        tier === 'qa' ? 'QA' : tier === 'staging' ? 'Staging' : 'Production',
      ),
    ),
    assignments: [
      ...tiers.map((tier) => ({
        id: `assignment-admin-${tier}`,
        userId: 'user-admin',
        roleId: `role-env-${tier}-platform-administrator`,
        environmentId: `env-${tier}`,
        scope: {},
        validFrom: createdAt,
        status: 'active' as const,
        createdBy: 'user-admin',
        createdAt,
      })),
      ...tiers.map((tier) => ({
        id: `assignment-storage-${tier}`,
        userId: 'user-operator',
        roleId: `role-env-${tier}-storage-object-reader`,
        environmentId: `env-${tier}`,
        scope: {
          projectId: `acme-platform-${tier === 'production' ? 'prod' : tier}`,
        },
        validFrom: createdAt,
        expiresAt: '2027-01-01T00:00:00.000Z',
        status: 'active' as const,
        createdBy: 'user-admin',
        createdAt,
      })),
      ...tiers.map((tier) => ({
        id: `assignment-ip-whitelist-${tier}`,
        userId: 'user-operator',
        roleId: `role-env-${tier}-ip-whitelist-operator`,
        environmentId: `env-${tier}`,
        scope: {
          projectId: `acme-platform-${tier === 'production' ? 'prod' : tier}`,
        },
        validFrom: createdAt,
        expiresAt: '2027-01-01T00:00:00.000Z',
        status: 'active' as const,
        createdBy: 'user-admin',
        createdAt,
      })),
      {
        id: 'assignment-qa-terminal',
        userId: 'user-operator',
        roleId: 'role-env-qa-pod-terminal-operator',
        environmentId: 'env-qa',
        scope: terminalScope,
        validFrom: createdAt,
        expiresAt: '2027-01-01T00:00:00.000Z',
        status: 'active',
        createdBy: 'user-admin',
        createdAt,
      },
      {
        id: 'assignment-prod-terminal',
        userId: 'user-operator',
        roleId: 'role-env-production-pod-terminal-operator',
        environmentId: 'env-production',
        scope: {
          projectId: 'acme-platform-prod',
          clusterNames: ['production-primary'],
          namespaces: ['payments'],
          podLabels: { 'access.company.io/terminal-enabled': 'true' },
          containers: ['app'],
        },
        validFrom: createdAt,
        expiresAt: '2027-01-01T00:00:00.000Z',
        status: 'active',
        createdBy: 'user-admin',
        createdAt,
      },
    ],
    environments,
    buckets: tiers.flatMap((tier) => [
      {
        id: `bucket-${tier}-artifacts`,
        environmentId: `env-${tier}`,
        name: `acme-${tier}-artifacts`,
        location: 'US-CENTRAL1',
        storageClass: 'STANDARD',
        objectCount: 6,
        sizeBytes: 8_192_000,
        uniformAccess: true,
      },
      {
        id: `bucket-${tier}-logs`,
        environmentId: `env-${tier}`,
        name: `acme-${tier}-logs`,
        location: 'US-CENTRAL1',
        storageClass: 'NEARLINE',
        objectCount: 3,
        sizeBytes: 112_640,
        uniformAccess: true,
      },
      {
        id: `bucket-${tier}-backups`,
        environmentId: `env-${tier}`,
        name: `acme-${tier}-backups`,
        location: 'US-EAST1',
        storageClass: tier === 'production' ? 'COLDLINE' : 'NEARLINE',
        objectCount: 2,
        sizeBytes: 125_829_120,
        uniformAccess: true,
      },
    ]),
    objects: tiers.flatMap((tier) => [
      {
        id: `object-${tier}-readme`,
        bucketId: `bucket-${tier}-artifacts`,
        name: 'README.md',
        contentType: 'text/markdown',
        sizeBytes: 186,
        updatedAt: '2026-09-01T06:42:00.000Z',
        generation: '1756708920000001',
        content: `# ${tier} artifacts\nRelease packages and configuration for ${tier}.\n`,
      },
      {
        id: `object-${tier}-manifest`,
        bucketId: `bucket-${tier}-artifacts`,
        name: 'releases/payments-api/2026.09.1/manifest.json',
        contentType: 'application/json',
        sizeBytes: 98,
        updatedAt: '2026-09-01T06:42:00.000Z',
        generation: '1756708920000002',
        content: '{"service":"payments-api","version":"2026.09.1"}\n',
      },
      {
        id: `object-${tier}-changelog`,
        bucketId: `bucket-${tier}-artifacts`,
        name: 'releases/payments-api/2026.09.1/changelog.md',
        contentType: 'text/markdown',
        sizeBytes: 64,
        updatedAt: '2026-09-01T06:44:00.000Z',
        generation: '1756708920000003',
        content: '## 2026.09.1\n- Retry webhook delivery\n',
      },
      {
        id: `object-${tier}-prior-manifest`,
        bucketId: `bucket-${tier}-artifacts`,
        name: 'releases/payments-api/2026.08.2/manifest.json',
        contentType: 'application/json',
        sizeBytes: 98,
        updatedAt: '2026-08-15T12:00:00.000Z',
        generation: '1756708920000004',
        content: '{"service":"payments-api","version":"2026.08.2"}\n',
      },
      {
        id: `object-${tier}-app-yaml`,
        bucketId: `bucket-${tier}-artifacts`,
        name: 'configs/app.yaml',
        contentType: 'text/yaml',
        sizeBytes: 52,
        updatedAt: '2026-08-20T09:10:00.000Z',
        generation: '1756708920000005',
        content: 'service: payments-api\nenv: ' + tier + '\n',
      },
      {
        id: `object-${tier}-flags`,
        bucketId: `bucket-${tier}-artifacts`,
        name: 'configs/feature-flags.json',
        contentType: 'application/json',
        sizeBytes: 28,
        updatedAt: '2026-08-21T11:00:00.000Z',
        generation: '1756708920000006',
        content: '{"retryWebhooks":true}\n',
      },
      {
        id: `object-${tier}-app-log`,
        bucketId: `bucket-${tier}-logs`,
        name: 'payments/2026-09-01/app.log',
        contentType: 'text/plain',
        sizeBytes: 42,
        updatedAt: '2026-09-01T08:15:00.000Z',
        generation: '1756708920000007',
        content: 'GET /healthz 200 3ms\nPOST /webhooks 202\n',
      },
      {
        id: `object-${tier}-access-log`,
        bucketId: `bucket-${tier}-logs`,
        name: 'payments/2026-09-01/access.log',
        contentType: 'text/plain',
        sizeBytes: 36,
        updatedAt: '2026-09-01T08:16:00.000Z',
        generation: '1756708920000008',
        content: '10.0.0.12 - webhook-worker\n',
      },
      {
        id: `object-${tier}-notify-log`,
        bucketId: `bucket-${tier}-logs`,
        name: 'notifications/2026-09-01/app.log',
        contentType: 'text/plain',
        sizeBytes: 24,
        updatedAt: '2026-09-01T08:17:00.000Z',
        generation: '1756708920000009',
        content: 'sent email receipt 204\n',
      },
      {
        id: `object-${tier}-daily-backup`,
        bucketId: `bucket-${tier}-backups`,
        name: 'daily/2026-09-01/db.dump',
        contentType: 'application/octet-stream',
        sizeBytes: 52_428_800,
        updatedAt: '2026-09-01T03:00:00.000Z',
        generation: '1756708920000010',
      },
      {
        id: `object-${tier}-weekly-backup`,
        bucketId: `bucket-${tier}-backups`,
        name: 'weekly/2026-08-31/db.dump',
        contentType: 'application/octet-stream',
        sizeBytes: 73_400_320,
        updatedAt: '2026-08-31T03:00:00.000Z',
        generation: '1756708920000011',
      },
    ]),
    vpcs: tiers.flatMap((tier) => {
      const octet = tier === 'qa' ? 10 : tier === 'staging' ? 20 : 30;
      return [
        {
          id: `vpc-${tier}-shared`,
          environmentId: `env-${tier}`,
          name: `${tier}-shared-vpc`,
          cidr: `10.${octet}.0.0/16`,
          region: 'us-central1',
          isDefault: true,
        },
        {
          id: `vpc-${tier}-services`,
          environmentId: `env-${tier}`,
          name: `${tier}-services-vpc`,
          cidr: `10.${octet + 1}.0.0/16`,
          region: 'us-central1',
          isDefault: false,
        },
      ];
    }),
    ipWhitelists: [],
    clusters: tiers.map((tier) => ({
      id: `cluster-${tier}`,
      environmentId: `env-${tier}`,
      name: `${tier}-primary`,
      location: 'us-central1',
      version: '1.33.4-gke.1234000',
      status: 'running',
    })),
    namespaces: tiers.flatMap((tier) =>
      ['payments', 'notifications'].map((name) => ({
        id: `namespace-${tier}-${name}`,
        clusterId: `cluster-${tier}`,
        name,
        status: 'active' as const,
      })),
    ),
    workloads: tiers.map((tier) => ({
      id: `workload-${tier}-payments-api`,
      namespaceId: `namespace-${tier}-payments`,
      name: 'payments-api',
      kind: 'Deployment',
      desiredReplicas: tier === 'production' ? 8 : 2,
      readyReplicas: tier === 'production' ? 8 : 2,
      labels: { app: 'payments-api', team: 'payments' },
    })),
    pods: tiers.flatMap(pods),
    logs: tiers.map((tier) => ({
      id: `log-${tier}-payments-api`,
      podId: `pod-${tier}-payments-api`,
      container: 'app',
      timestamp: '2026-09-01T08:15:32.014Z',
      level: 'info',
      message: 'GET /healthz 200 3ms',
    })),
    accessRequests: [],
    terminalSessions: [],
    auditEvents: [],
  } satisfies DevOpsState);
}
