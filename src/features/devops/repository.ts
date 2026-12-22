import type { AuthPermission } from '@/features/auth/rbac/permissions';
import { authorize } from './authorization';
import { normalizeEnvironmentIdentities } from './capability-identity';
import { createSeedState, createSystemRolesForEnvironment } from './fixtures';
import type {
  AccessRequest,
  AuditEvent,
  DevOpsState,
  IpWhitelistEntry,
  DevOpsUser,
  Environment,
  ResourceScope,
  Role,
  RoleAssignment,
  StorageObject,
  TerminalSession,
  TerminalTarget,
} from './types';

export const DEVOPS_STORAGE_KEY = 'jit.devops.mock-state.v5';

export class DevOpsRepositoryError extends Error {
  constructor(
    message: string,
    readonly code:
      | 'not-found'
      | 'forbidden'
      | 'conflict'
      | 'invalid-token'
      | 'expired-token',
  ) {
    super(message);
    this.name = 'DevOpsRepositoryError';
  }
}

export interface RepositoryOptions {
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  now?: () => Date;
  id?: () => string;
  token?: () => string;
}

export interface CreateTerminalSessionInput {
  userId: string;
  environmentId: string;
  target: TerminalTarget;
  justification: string;
  ttlMs?: number;
  maximumLifetimeMs?: number;
}

export interface CreatedTerminalSession {
  session: TerminalSession;
  token: string;
}

function defaultStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

function isState(value: unknown): value is DevOpsState {
  return (
    typeof value === 'object' &&
    value !== null &&
    Array.isArray((value as Partial<DevOpsState>).users) &&
    Array.isArray((value as Partial<DevOpsState>).environments) &&
    Array.isArray((value as Partial<DevOpsState>).vpcs) &&
    Array.isArray((value as Partial<DevOpsState>).ipWhitelists) &&
    Array.isArray((value as Partial<DevOpsState>).auditEvents)
  );
}

async function hashToken(token: string): Promise<string> {
  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest(
      'SHA-256',
      new TextEncoder().encode(token),
    );
    return Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, '0'),
    ).join('');
  }
  // Test/legacy-browser fallback; production implementations must always use a cryptographic digest.
  let hash = 2166136261;
  for (const character of token) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return `mock-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

export class DevOpsMockRepository {
  private state: DevOpsState;
  private readonly listeners = new Set<() => void>();
  private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  private readonly clock: () => Date;
  private readonly makeId: () => string;
  private readonly makeToken: () => string;

  constructor(options: RepositoryOptions = {}) {
    this.storage =
      options.storage === undefined ? defaultStorage() : options.storage;
    this.clock = options.now ?? (() => new Date());
    this.makeId = options.id ?? (() => globalThis.crypto.randomUUID());
    this.makeToken =
      options.token ??
      (() =>
        `${globalThis.crypto.randomUUID()}-${globalThis.crypto.randomUUID()}`);
    this.state = this.load();
  }

  getSnapshot = (): DevOpsState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private load(): DevOpsState {
    const raw = this.storage?.getItem(DEVOPS_STORAGE_KEY);
    if (!raw) return createSeedState();
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!isState(parsed)) return createSeedState();
      return {
        ...parsed,
        environments: parsed.environments.map(normalizeEnvironmentIdentities),
      };
    } catch {
      return createSeedState();
    }
  }

  private commit(next: DevOpsState): void {
    this.state = next;
    try {
      this.storage?.setItem(DEVOPS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // A full or unavailable localStorage must not make the in-memory demo unusable.
    }
    this.listeners.forEach((listener) => listener());
  }

  private audit(
    state: DevOpsState,
    actorId: string,
    action: string,
    targetType: string,
    targetId: string,
    result: AuditEvent['result'],
    options: {
      environmentId?: string;
      correlationId?: string;
      metadata?: AuditEvent['metadata'];
    } = {},
  ): DevOpsState {
    const event: AuditEvent = {
      id: this.makeId(),
      timestamp: this.clock().toISOString(),
      actorId,
      action,
      targetType,
      targetId,
      result,
      metadata: options.metadata ?? {},
      correlationId: options.correlationId ?? this.makeId(),
      ...(options.environmentId
        ? { environmentId: options.environmentId }
        : {}),
    };
    return { ...state, auditEvents: [...state.auditEvents, event] };
  }

  private hasAdminPermission(
    actorId: string,
    permission: AuthPermission,
  ): boolean {
    const now = this.clock().getTime();
    return this.state.assignments.some((assignment) => {
      const role = this.state.roles.find(
        (candidate) => candidate.id === assignment.roleId,
      );
      return (
        assignment.userId === actorId &&
        assignment.status === 'active' &&
        Date.parse(assignment.validFrom) <= now &&
        (assignment.expiresAt === undefined ||
          Date.parse(assignment.expiresAt) > now) &&
        (role?.permissions.includes(permission) ?? false)
      );
    });
  }

  private requireAdmin(actorId: string, permission: AuthPermission): void {
    if (!this.hasAdminPermission(actorId, permission)) {
      throw new DevOpsRepositoryError(`Missing ${permission}`, 'forbidden');
    }
  }

  async inviteUser(
    actorId: string,
    input: Pick<DevOpsUser, 'email' | 'displayName'>,
  ): Promise<DevOpsUser> {
    this.requireAdmin(actorId, 'admin.user.manage');
    if (
      this.state.users.some(
        (user) => user.email.toLowerCase() === input.email.toLowerCase(),
      )
    ) {
      throw new DevOpsRepositoryError(
        'A user with this email already exists',
        'conflict',
      );
    }
    const user: DevOpsUser = {
      id: this.makeId(),
      email: input.email.trim().toLowerCase(),
      displayName: input.displayName.trim(),
      status: 'invited',
      mfaEnabled: false,
      createdAt: this.clock().toISOString(),
    };
    const next = { ...this.state, users: [...this.state.users, user] };
    this.commit(
      this.audit(next, actorId, 'user.invite', 'user', user.id, 'success'),
    );
    return user;
  }

  async setUserStatus(
    actorId: string,
    userId: string,
    status: DevOpsUser['status'],
  ): Promise<DevOpsUser> {
    this.requireAdmin(actorId, 'admin.user.manage');
    const user = this.state.users.find((candidate) => candidate.id === userId);
    if (!user) throw new DevOpsRepositoryError('User not found', 'not-found');
    const updated = { ...user, status };
    const next = {
      ...this.state,
      users: this.state.users.map((candidate) =>
        candidate.id === userId ? updated : candidate,
      ),
    };
    this.commit(
      this.audit(
        next,
        actorId,
        'user.status.update',
        'user',
        userId,
        'success',
        {
          metadata: { status },
        },
      ),
    );
    return updated;
  }

  ensureSystemRoles(environments: readonly Environment[]): void {
    const missing = environments.flatMap((environment) =>
      createSystemRolesForEnvironment(environment.id, environment.name).filter(
        (role) => !this.state.roles.some((existing) => existing.id === role.id),
      ),
    );
    if (missing.length === 0) return;
    this.commit({ ...this.state, roles: [...this.state.roles, ...missing] });
  }

  async saveRole(
    actorId: string,
    role: Omit<Role, 'id'> & { id?: string },
  ): Promise<Role> {
    this.requireAdmin(actorId, 'admin.role.manage');
    if (
      !this.state.environments.some(
        (environment) => environment.id === role.environmentId,
      )
    ) {
      throw new DevOpsRepositoryError('Environment not found', 'not-found');
    }
    const saved: Role = { ...role, id: role.id ?? this.makeId() };
    const exists = this.state.roles.some(
      (candidate) => candidate.id === saved.id,
    );
    const roles = exists
      ? this.state.roles.map((candidate) =>
          candidate.id === saved.id ? saved : candidate,
        )
      : [...this.state.roles, saved];
    this.commit(
      this.audit(
        { ...this.state, roles },
        actorId,
        exists ? 'role.update' : 'role.create',
        'role',
        saved.id,
        'success',
        { environmentId: saved.environmentId },
      ),
    );
    return saved;
  }

  async deleteRole(actorId: string, roleId: string): Promise<void> {
    this.requireAdmin(actorId, 'admin.role.manage');
    const role = this.state.roles.find((candidate) => candidate.id === roleId);
    if (!role) throw new DevOpsRepositoryError('Role not found', 'not-found');
    if (
      role.system ||
      this.state.assignments.some((assignment) => assignment.roleId === roleId)
    ) {
      throw new DevOpsRepositoryError(
        'System or assigned roles cannot be deleted',
        'conflict',
      );
    }
    const next = {
      ...this.state,
      roles: this.state.roles.filter((candidate) => candidate.id !== roleId),
    };
    this.commit(
      this.audit(next, actorId, 'role.delete', 'role', roleId, 'success'),
    );
  }

  async saveAssignment(
    actorId: string,
    assignment: Omit<RoleAssignment, 'id' | 'createdAt' | 'createdBy'> & {
      id?: string;
    },
  ): Promise<RoleAssignment> {
    this.requireAdmin(actorId, 'admin.role.manage');
    const role = this.state.roles.find(
      (candidate) => candidate.id === assignment.roleId,
    );
    if (!role) throw new DevOpsRepositoryError('Role not found', 'not-found');
    if (role.environmentId !== assignment.environmentId) {
      throw new DevOpsRepositoryError(
        'Roles can only be assigned in their environment',
        'conflict',
      );
    }
    const duplicate = this.state.assignments.find(
      (candidate) =>
        !assignment.id &&
        candidate.userId === assignment.userId &&
        candidate.roleId === assignment.roleId &&
        candidate.environmentId === assignment.environmentId &&
        candidate.status === 'active',
    );
    if (duplicate) return duplicate;

    const saved: RoleAssignment = {
      ...assignment,
      id: assignment.id ?? this.makeId(),
      createdAt: this.clock().toISOString(),
      createdBy: actorId,
    };
    const exists = this.state.assignments.some(
      (candidate) => candidate.id === saved.id,
    );
    const assignments = exists
      ? this.state.assignments.map((candidate) =>
          candidate.id === saved.id ? saved : candidate,
        )
      : [...this.state.assignments, saved];
    this.commit(
      this.audit(
        { ...this.state, assignments },
        actorId,
        exists ? 'assignment.update' : 'assignment.create',
        'role-assignment',
        saved.id,
        'success',
        { environmentId: saved.environmentId },
      ),
    );
    return saved;
  }

  async revokeAssignment(
    actorId: string,
    assignmentId: string,
  ): Promise<RoleAssignment> {
    this.requireAdmin(actorId, 'admin.role.manage');
    const assignment = this.state.assignments.find(
      (candidate) => candidate.id === assignmentId,
    );
    if (!assignment)
      throw new DevOpsRepositoryError('Assignment not found', 'not-found');
    const updated = { ...assignment, status: 'revoked' as const };
    const next = {
      ...this.state,
      assignments: this.state.assignments.map((candidate) =>
        candidate.id === assignmentId ? updated : candidate,
      ),
    };
    this.commit(
      this.audit(
        next,
        actorId,
        'assignment.revoke',
        'role-assignment',
        assignmentId,
        'success',
        { environmentId: assignment.environmentId },
      ),
    );
    return updated;
  }

  async saveEnvironment(
    actorId: string,
    environment: Omit<Environment, 'id'> & { id?: string },
  ): Promise<Environment> {
    this.requireAdmin(actorId, 'admin.environment.manage');
    const saved: Environment = normalizeEnvironmentIdentities({
      ...environment,
      id: environment.id ?? this.makeId(),
    });
    const exists = this.state.environments.some(
      (candidate) => candidate.id === saved.id,
    );
    const environments = exists
      ? this.state.environments.map((candidate) =>
          candidate.id === saved.id ? saved : candidate,
        )
      : [...this.state.environments, saved];
    const roles = exists
      ? this.state.roles
      : [
          ...this.state.roles,
          ...createSystemRolesForEnvironment(saved.id, saved.name),
        ];
    this.commit(
      this.audit(
        { ...this.state, environments, roles },
        actorId,
        exists ? 'environment.update' : 'environment.create',
        'environment',
        saved.id,
        'success',
        { environmentId: saved.id },
      ),
    );
    return saved;
  }

  async requestAccess(
    actorId: string,
    input: {
      environmentId: string;
      permission: AuthPermission;
      scope: ResourceScope;
      justification: string;
      expiresAt: string;
    },
  ): Promise<AccessRequest> {
    if (actorId !== this.state.users.find((user) => user.id === actorId)?.id) {
      throw new DevOpsRepositoryError('User not found', 'not-found');
    }
    const request: AccessRequest = {
      id: this.makeId(),
      userId: actorId,
      status: 'pending',
      requestedAt: this.clock().toISOString(),
      ...input,
    };
    const next = {
      ...this.state,
      accessRequests: [...this.state.accessRequests, request],
    };
    this.commit(
      this.audit(
        next,
        actorId,
        'access-request.create',
        'access-request',
        request.id,
        'success',
        {
          environmentId: request.environmentId,
          metadata: { permission: request.permission },
        },
      ),
    );
    return request;
  }

  async reviewAccessRequest(
    actorId: string,
    requestId: string,
    decision: 'approved' | 'denied',
    reviewNote = '',
  ): Promise<AccessRequest> {
    this.requireAdmin(actorId, 'admin.access-request.review');
    const request = this.state.accessRequests.find(
      (candidate) => candidate.id === requestId,
    );
    if (!request)
      throw new DevOpsRepositoryError('Access request not found', 'not-found');
    if (request.status !== 'pending') {
      throw new DevOpsRepositoryError(
        'Access request was already reviewed',
        'conflict',
      );
    }
    const updated: AccessRequest = {
      ...request,
      status: decision,
      reviewedAt: this.clock().toISOString(),
      reviewedBy: actorId,
      reviewNote,
    };
    const next = {
      ...this.state,
      accessRequests: this.state.accessRequests.map((candidate) =>
        candidate.id === requestId ? updated : candidate,
      ),
    };
    this.commit(
      this.audit(
        next,
        actorId,
        `access-request.${decision}`,
        'access-request',
        requestId,
        'success',
        {
          environmentId: request.environmentId,
        },
      ),
    );
    return updated;
  }

  async revokeAccessRequest(
    actorId: string,
    requestId: string,
  ): Promise<AccessRequest> {
    const request = this.state.accessRequests.find(
      (candidate) => candidate.id === requestId,
    );
    if (!request)
      throw new DevOpsRepositoryError('Access request not found', 'not-found');
    const canReview = this.hasAdminPermission(
      actorId,
      'admin.access-request.review',
    );
    if (actorId !== request.userId && !canReview) {
      throw new DevOpsRepositoryError(
        'Cannot revoke this access request',
        'forbidden',
      );
    }
    if (!['pending', 'approved'].includes(request.status)) {
      throw new DevOpsRepositoryError(
        'Access request is no longer active',
        'conflict',
      );
    }
    const updated: AccessRequest = {
      ...request,
      status: 'cancelled',
      reviewedAt: this.clock().toISOString(),
      reviewedBy: actorId,
      reviewNote: canReview ? 'Revoked by administrator' : 'Cancelled by user',
    };
    const next = {
      ...this.state,
      accessRequests: this.state.accessRequests.map((candidate) =>
        candidate.id === requestId ? updated : candidate,
      ),
    };
    this.commit(
      this.audit(
        next,
        actorId,
        'access-request.revoke',
        'access-request',
        requestId,
        'success',
        { environmentId: request.environmentId },
      ),
    );
    return updated;
  }

  async whitelistIp(
    actorId: string,
    input: {
      environmentId: string;
      ipAddress: string;
      vpcId?: string;
    },
  ): Promise<IpWhitelistEntry> {
    const environment = this.state.environments.find(
      (candidate) => candidate.id === input.environmentId,
    );
    if (!environment)
      throw new DevOpsRepositoryError('Environment not found', 'not-found');

    const ipAddress = input.ipAddress.trim();
    if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(ipAddress)) {
      throw new DevOpsRepositoryError(
        'A valid IPv4 address is required',
        'conflict',
      );
    }

    const vpc = input.vpcId
      ? this.state.vpcs.find(
          (candidate) =>
            candidate.id === input.vpcId &&
            candidate.environmentId === input.environmentId,
        )
      : this.state.vpcs.find(
          (candidate) =>
            candidate.environmentId === input.environmentId &&
            candidate.isDefault,
        );
    if (!vpc) throw new DevOpsRepositoryError('VPC not found', 'not-found');

    const decision = authorize(
      this.state,
      actorId,
      'ip-whitelist.apply',
      {
        environmentId: environment.id,
        projectId: environment.projectId,
      },
      this.clock(),
    );
    if (!decision.allowed) {
      this.commit(
        this.audit(
          this.state,
          actorId,
          'ip-whitelist.apply',
          'vpc',
          vpc.id,
          'denied',
          {
            environmentId: environment.id,
            metadata: { reason: decision.reason, ipAddress, vpc: vpc.name },
          },
        ),
      );
      throw new DevOpsRepositoryError(decision.reason, 'forbidden');
    }

    const existing = this.state.ipWhitelists.find(
      (entry) =>
        entry.environmentId === environment.id &&
        entry.vpcId === vpc.id &&
        entry.userId === actorId &&
        entry.ipAddress === ipAddress &&
        entry.status === 'active',
    );
    if (existing) return existing;

    const entry: IpWhitelistEntry = {
      id: this.makeId(),
      environmentId: environment.id,
      vpcId: vpc.id,
      userId: actorId,
      ipAddress,
      status: 'active',
      createdAt: this.clock().toISOString(),
    };
    const next = {
      ...this.state,
      ipWhitelists: [...this.state.ipWhitelists, entry],
    };
    this.commit(
      this.audit(
        next,
        actorId,
        'ip-whitelist.apply',
        'vpc',
        vpc.id,
        'success',
        {
          environmentId: environment.id,
          metadata: {
            assignmentId: decision.assignmentId ?? '',
            ipAddress,
            vpc: vpc.name,
          },
        },
      ),
    );
    return entry;
  }

  async createTerminalSession(
    input: CreateTerminalSessionInput,
  ): Promise<CreatedTerminalSession> {
    const cluster = this.state.clusters.find(
      (candidate) =>
        candidate.environmentId === input.environmentId &&
        candidate.name === input.target.cluster,
    );
    const namespace = this.state.namespaces.find(
      (candidate) =>
        candidate.clusterId === cluster?.id &&
        candidate.name === input.target.namespace,
    );
    const workload = this.state.workloads.find(
      (candidate) => candidate.namespaceId === namespace?.id,
    );
    const pod = this.state.pods.find(
      (candidate) =>
        candidate.workloadId === workload?.id &&
        candidate.name === input.target.pod,
    );
    if (
      !cluster ||
      !namespace ||
      !workload ||
      !pod ||
      !pod.containers.includes(input.target.container)
    ) {
      throw new DevOpsRepositoryError('Terminal target not found', 'not-found');
    }
    if (pod.privileged || pod.hostNetwork) {
      throw new DevOpsRepositoryError(
        'Unsafe pods cannot be opened',
        'forbidden',
      );
    }
    const environment = this.state.environments.find(
      (candidate) => candidate.id === input.environmentId,
    );
    const decision = authorize(
      this.state,
      input.userId,
      'k8s.pod.exec',
      {
        environmentId: input.environmentId,
        projectId: environment?.projectId,
        clusterName: cluster.name,
        namespace: namespace.name,
        workloadName: workload.name,
        podName: pod.name,
        podLabels: pod.labels,
        container: input.target.container,
      },
      this.clock(),
    );
    if (!decision.allowed) {
      this.commit(
        this.audit(
          this.state,
          input.userId,
          'terminal.create',
          'pod',
          pod.id,
          'denied',
          {
            environmentId: input.environmentId,
            metadata: { reason: decision.reason },
          },
        ),
      );
      throw new DevOpsRepositoryError(decision.reason, 'forbidden');
    }

    const token = this.makeToken();
    const now = this.clock();
    const correlationId = this.makeId();
    const session: TerminalSession = {
      id: this.makeId(),
      userId: input.userId,
      environmentId: input.environmentId,
      target: input.target,
      justification: input.justification,
      approvedBy: decision.accessRequestId
        ? this.state.accessRequests.find(
            (request) => request.id === decision.accessRequestId,
          )?.reviewedBy
        : undefined,
      status: 'ready',
      tokenHash: await hashToken(token),
      createdAt: now.toISOString(),
      expiresAt: new Date(
        now.getTime() + (input.ttlMs ?? 5 * 60_000),
      ).toISOString(),
      maximumEndsAt: new Date(
        now.getTime() + (input.maximumLifetimeMs ?? 30 * 60_000),
      ).toISOString(),
      correlationId,
    };
    const next = {
      ...this.state,
      terminalSessions: [...this.state.terminalSessions, session],
    };
    this.commit(
      this.audit(
        next,
        input.userId,
        'terminal.create',
        'terminal-session',
        session.id,
        'success',
        {
          environmentId: input.environmentId,
          correlationId,
          metadata: {
            cluster: input.target.cluster,
            namespace: input.target.namespace,
          },
        },
      ),
    );
    return { session, token };
  }

  async consumeTerminalToken(token: string): Promise<TerminalSession> {
    const tokenHash = await hashToken(token);
    const session = this.state.terminalSessions.find(
      (candidate) => candidate.tokenHash === tokenHash,
    );
    if (!session || session.status !== 'ready') {
      throw new DevOpsRepositoryError(
        'Terminal token is invalid or already used',
        'invalid-token',
      );
    }
    const now = this.clock();
    if (Date.parse(session.expiresAt) <= now.getTime()) {
      const expired: TerminalSession = {
        ...session,
        status: 'expired',
        endedAt: now.toISOString(),
      };
      const next = {
        ...this.state,
        terminalSessions: this.state.terminalSessions.map((candidate) =>
          candidate.id === session.id ? expired : candidate,
        ),
      };
      this.commit(
        this.audit(
          next,
          session.userId,
          'terminal.connect',
          'terminal-session',
          session.id,
          'denied',
          {
            environmentId: session.environmentId,
            correlationId: session.correlationId,
            metadata: { reason: 'expired-token' },
          },
        ),
      );
      throw new DevOpsRepositoryError(
        'Terminal token has expired',
        'expired-token',
      );
    }
    const connected: TerminalSession = {
      ...session,
      status: 'connected',
      connectedAt: now.toISOString(),
    };
    const next = {
      ...this.state,
      terminalSessions: this.state.terminalSessions.map((candidate) =>
        candidate.id === session.id ? connected : candidate,
      ),
    };
    this.commit(
      this.audit(
        next,
        session.userId,
        'terminal.connect',
        'terminal-session',
        session.id,
        'success',
        {
          environmentId: session.environmentId,
          correlationId: session.correlationId,
        },
      ),
    );
    return connected;
  }

  async revokeTerminalSession(
    actorId: string,
    sessionId: string,
  ): Promise<TerminalSession> {
    const session = this.state.terminalSessions.find(
      (candidate) => candidate.id === sessionId,
    );
    if (!session)
      throw new DevOpsRepositoryError(
        'Terminal session not found',
        'not-found',
      );
    if (
      actorId !== session.userId &&
      !this.hasAdminPermission(actorId, 'admin.access-request.review')
    ) {
      throw new DevOpsRepositoryError(
        'Cannot revoke this terminal session',
        'forbidden',
      );
    }
    const revoked: TerminalSession = {
      ...session,
      status: 'revoked',
      endedAt: this.clock().toISOString(),
    };
    const next = {
      ...this.state,
      terminalSessions: this.state.terminalSessions.map((candidate) =>
        candidate.id === sessionId ? revoked : candidate,
      ),
    };
    this.commit(
      this.audit(
        next,
        actorId,
        'terminal.revoke',
        'terminal-session',
        sessionId,
        'success',
        {
          environmentId: session.environmentId,
          correlationId: session.correlationId,
        },
      ),
    );
    return revoked;
  }

  async createFolder(
    actorId: string,
    bucketId: string,
    folderName: string,
    prefix = '',
  ): Promise<StorageObject> {
    const normalized = folderName
      .trim()
      .replace(/^\/+|\/+$/g, '')
      .replace(/\.\./g, '');
    if (!normalized) {
      throw new DevOpsRepositoryError('Folder name is required', 'conflict');
    }
    return this.uploadObject(actorId, bucketId, {
      name: `${prefix}${normalized}/`,
      contentType: 'application/x-directory',
      sizeBytes: 0,
    });
  }

  async uploadObject(
    actorId: string,
    bucketId: string,
    input: {
      name: string;
      contentType: string;
      sizeBytes: number;
      content?: string;
    },
  ): Promise<StorageObject> {
    const bucket = this.state.buckets.find(
      (candidate) => candidate.id === bucketId,
    );
    if (!bucket)
      throw new DevOpsRepositoryError('Bucket not found', 'not-found');
    const environment = this.state.environments.find(
      (candidate) => candidate.id === bucket.environmentId,
    );
    const decision = authorize(
      this.state,
      actorId,
      'storage.object.write',
      {
        environmentId: bucket.environmentId,
        projectId: environment?.projectId,
        bucketName: bucket.name,
      },
      this.clock(),
    );
    if (!decision.allowed) {
      this.commit(
        this.audit(
          this.state,
          actorId,
          'storage.object.upload',
          'bucket',
          bucketId,
          'denied',
          {
            environmentId: bucket.environmentId,
            metadata: { reason: decision.reason },
          },
        ),
      );
      throw new DevOpsRepositoryError(decision.reason, 'forbidden');
    }
    const object: StorageObject = {
      id: this.makeId(),
      bucketId,
      name: input.name.replace(/^\/+/, ''),
      contentType: input.contentType,
      sizeBytes: input.sizeBytes,
      updatedAt: this.clock().toISOString(),
      generation: String(this.clock().getTime()),
      ...(input.content ? { content: input.content } : {}),
    };
    const objects = [
      ...this.state.objects.filter(
        (candidate) =>
          !(candidate.bucketId === bucketId && candidate.name === object.name),
      ),
      object,
    ];
    const next = {
      ...this.state,
      objects,
      buckets: this.state.buckets.map((candidate) =>
        candidate.id === bucketId
          ? {
              ...candidate,
              objectCount: objects.filter((item) => item.bucketId === bucketId)
                .length,
              sizeBytes: objects
                .filter((item) => item.bucketId === bucketId)
                .reduce((total, item) => total + item.sizeBytes, 0),
            }
          : candidate,
      ),
    };
    this.commit(
      this.audit(
        next,
        actorId,
        object.name.endsWith('/')
          ? 'storage.folder.create'
          : 'storage.object.upload',
        'object',
        object.id,
        'success',
        {
          environmentId: bucket.environmentId,
          metadata: { name: object.name },
        },
      ),
    );
    return object;
  }

  async downloadObject(
    actorId: string,
    objectId: string,
  ): Promise<StorageObject> {
    const object = this.state.objects.find(
      (candidate) => candidate.id === objectId,
    );
    if (!object)
      throw new DevOpsRepositoryError('Object not found', 'not-found');
    const bucket = this.state.buckets.find(
      (candidate) => candidate.id === object.bucketId,
    );
    if (!bucket)
      throw new DevOpsRepositoryError('Bucket not found', 'not-found');
    const environment = this.state.environments.find(
      (candidate) => candidate.id === bucket.environmentId,
    );
    const decision = authorize(
      this.state,
      actorId,
      'storage.object.read',
      {
        environmentId: bucket.environmentId,
        projectId: environment?.projectId,
        bucketName: bucket.name,
      },
      this.clock(),
    );
    this.commit(
      this.audit(
        this.state,
        actorId,
        'storage.object.download',
        'object',
        objectId,
        decision.allowed ? 'success' : 'denied',
        {
          environmentId: bucket.environmentId,
          metadata: {
            reason: decision.reason,
            name: object.name,
            simulated: true,
          },
        },
      ),
    );
    if (!decision.allowed) {
      throw new DevOpsRepositoryError(decision.reason, 'forbidden');
    }
    return object;
  }

  async recordOperation(
    actorId: string,
    input: {
      action: string;
      targetType: string;
      targetId: string;
      environmentId?: string;
      result?: AuditEvent['result'];
      metadata?: AuditEvent['metadata'];
    },
  ): Promise<void> {
    this.commit(
      this.audit(
        this.state,
        actorId,
        input.action,
        input.targetType,
        input.targetId,
        input.result ?? 'success',
        {
          ...(input.environmentId
            ? { environmentId: input.environmentId }
            : {}),
          ...(input.metadata ? { metadata: input.metadata } : {}),
        },
      ),
    );
  }

  async reset(actorId: string): Promise<void> {
    const seeded = createSeedState();
    this.commit(
      this.audit(
        seeded,
        actorId,
        'repository.reset',
        'repository',
        'devops',
        'success',
      ),
    );
  }
}

export const devOpsRepository = new DevOpsMockRepository();
