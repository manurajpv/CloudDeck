import type { AuthPermission } from '@/features/auth/rbac/permissions';

export type Id = string;
export type IsoDateTime = string;
export type EnvironmentTier = 'qa' | 'staging' | 'production';
export type EntityStatus = 'active' | 'suspended' | 'revoked';

export interface DevOpsUser {
  id: Id;
  email: string;
  displayName: string;
  status: 'invited' | 'active' | 'suspended';
  mfaEnabled: boolean;
  createdAt: IsoDateTime;
  lastSeenAt?: IsoDateTime;
}

export interface Role {
  id: Id;
  environmentId: Id;
  name: string;
  description: string;
  permissions: AuthPermission[];
  system: boolean;
}

export interface ResourceScope {
  projectId?: string;
  bucketNames?: string[];
  instanceNames?: string[];
  instanceLabels?: Record<string, string>;
  clusterNames?: string[];
  namespaces?: string[];
  workloadNames?: string[];
  podNames?: string[];
  podLabels?: Record<string, string>;
  containers?: string[];
}

export interface RoleAssignment {
  id: Id;
  userId: Id;
  roleId: Id;
  environmentId: Id;
  scope: ResourceScope;
  validFrom: IsoDateTime;
  expiresAt?: IsoDateTime;
  status: EntityStatus;
  createdBy: Id;
  createdAt: IsoDateTime;
}

export const ENVIRONMENT_CAPABILITIES = [
  'storage',
  'ip-whitelist',
  'kubernetes',
  'terminal',
] as const;

export type EnvironmentCapability = (typeof ENVIRONMENT_CAPABILITIES)[number];

export type CapabilityAuthMode = 'dedicated' | 'impersonate';

export interface CapabilityConnection {
  mode: CapabilityAuthMode;
  serviceAccount: string;
  impersonatorServiceAccount?: string;
  status: 'healthy' | 'degraded' | 'unverified';
  checkedAt?: IsoDateTime;
}

export interface Environment {
  id: Id;
  name: string;
  tier: EnvironmentTier;
  projectId: string;
  regions: string[];
  zones: string[];
  defaultImpersonatorServiceAccount?: string;
  connections: Partial<Record<EnvironmentCapability, CapabilityConnection>>;
  productionApprovalRequired: boolean;
  status: 'connected' | 'degraded' | 'disabled';
}

export interface StorageBucket {
  id: Id;
  environmentId: Id;
  name: string;
  location: string;
  storageClass: 'STANDARD' | 'NEARLINE' | 'COLDLINE' | 'ARCHIVE';
  objectCount: number;
  sizeBytes: number;
  uniformAccess: boolean;
}

export interface StorageObject {
  id: Id;
  bucketId: Id;
  name: string;
  contentType: string;
  sizeBytes: number;
  updatedAt: IsoDateTime;
  generation: string;
  content?: string;
}

export interface VpcNetwork {
  id: Id;
  environmentId: Id;
  name: string;
  cidr: string;
  region: string;
  isDefault: boolean;
}

export interface IpWhitelistEntry {
  id: Id;
  environmentId: Id;
  vpcId: Id;
  userId: Id;
  ipAddress: string;
  status: 'active' | 'revoked';
  createdAt: IsoDateTime;
}

export interface KubernetesCluster {
  id: Id;
  environmentId: Id;
  name: string;
  location: string;
  version: string;
  status: 'running' | 'reconciling' | 'error';
}

export interface KubernetesNamespace {
  id: Id;
  clusterId: Id;
  name: string;
  status: 'active' | 'terminating';
}

export interface KubernetesWorkload {
  id: Id;
  namespaceId: Id;
  name: string;
  kind: 'Deployment' | 'StatefulSet' | 'DaemonSet' | 'Job' | 'CronJob';
  desiredReplicas: number;
  readyReplicas: number;
  labels: Record<string, string>;
}

export interface KubernetesPod {
  id: Id;
  workloadId: Id;
  name: string;
  phase: 'Pending' | 'Running' | 'Succeeded' | 'Failed' | 'Unknown';
  nodeName: string;
  containers: string[];
  labels: Record<string, string>;
  privileged: boolean;
  hostNetwork: boolean;
}

export interface PodLog {
  id: Id;
  podId: Id;
  container: string;
  timestamp: IsoDateTime;
  level: 'debug' | 'info' | 'warn' | 'error';
  message: string;
}

export interface AccessRequest {
  id: Id;
  userId: Id;
  environmentId: Id;
  permission: AuthPermission;
  scope: ResourceScope;
  justification: string;
  status: 'pending' | 'approved' | 'denied' | 'cancelled' | 'expired';
  requestedAt: IsoDateTime;
  expiresAt: IsoDateTime;
  reviewedAt?: IsoDateTime;
  reviewedBy?: Id;
  reviewNote?: string;
}

export interface TerminalTarget {
  cluster: string;
  namespace: string;
  pod: string;
  container: string;
}

export interface TerminalSession {
  id: Id;
  userId: Id;
  environmentId: Id;
  target: TerminalTarget;
  justification: string;
  approvedBy?: Id;
  status: 'ready' | 'connected' | 'ended' | 'expired' | 'revoked';
  tokenHash: string;
  createdAt: IsoDateTime;
  connectedAt?: IsoDateTime;
  endedAt?: IsoDateTime;
  expiresAt: IsoDateTime;
  maximumEndsAt: IsoDateTime;
  correlationId: string;
}

export interface AuditEvent {
  id: Id;
  timestamp: IsoDateTime;
  actorId: Id;
  action: string;
  targetType: string;
  targetId: Id;
  environmentId?: Id;
  result: 'success' | 'denied' | 'failure';
  metadata: Record<string, string | number | boolean | null>;
  correlationId: string;
}

export interface DevOpsState {
  users: DevOpsUser[];
  roles: Role[];
  assignments: RoleAssignment[];
  environments: Environment[];
  buckets: StorageBucket[];
  objects: StorageObject[];
  vpcs: VpcNetwork[];
  ipWhitelists: IpWhitelistEntry[];
  clusters: KubernetesCluster[];
  namespaces: KubernetesNamespace[];
  workloads: KubernetesWorkload[];
  pods: KubernetesPod[];
  logs: PodLog[];
  accessRequests: AccessRequest[];
  terminalSessions: TerminalSession[];
  auditEvents: AuditEvent[];
}

export interface AuthorizationResource {
  environmentId: Id;
  projectId?: string;
  bucketName?: string;
  instanceName?: string;
  instanceLabels?: Record<string, string>;
  clusterName?: string;
  namespace?: string;
  workloadName?: string;
  podName?: string;
  podLabels?: Record<string, string>;
  container?: string;
}

export interface AuthorizationDecision {
  allowed: boolean;
  reason:
    | 'allowed'
    | 'user-inactive'
    | 'environment-unavailable'
    | 'no-active-assignment'
    | 'outside-scope'
    | 'production-approval-required';
  assignmentId?: Id;
  accessRequestId?: Id;
}
