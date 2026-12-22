import { describe, expect, it } from 'vitest';
import {
  DEVOPS_STORAGE_KEY,
  DevOpsMockRepository,
  DevOpsRepositoryError,
} from './repository';

class MemoryStorage {
  private readonly values = new Map<string, string>();

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value);
  }
}

function setup() {
  let now = new Date('2026-09-01T00:00:00.000Z');
  let id = 0;
  const storage = new MemoryStorage();
  const repository = new DevOpsMockRepository({
    storage,
    now: () => now,
    id: () => `generated-${++id}`,
    token: () => 'one-time-terminal-token',
  });
  return {
    repository,
    advanceBy(milliseconds: number) {
      now = new Date(now.getTime() + milliseconds);
    },
    persisted: () => storage.getItem(DEVOPS_STORAGE_KEY),
  };
}

const terminalInput = {
  userId: 'user-operator',
  environmentId: 'env-qa',
  target: {
    cluster: 'qa-primary',
    namespace: 'payments',
    pod: 'payments-api-7d96c8-qa',
    container: 'app',
  },
  justification: 'Debug QA payment callback failures',
};

describe('DevOpsMockRepository terminal sessions', () => {
  it('stores only the hash and permits exactly one token connection', async () => {
    const { repository, persisted } = setup();
    const { session, token } =
      await repository.createTerminalSession(terminalInput);

    expect(token).toBe('one-time-terminal-token');
    expect(session.tokenHash).not.toContain(token);
    expect(persisted()).not.toContain(token);

    const connected = await repository.consumeTerminalToken(token);
    expect(connected.status).toBe('connected');
    await expect(repository.consumeTerminalToken(token)).rejects.toMatchObject({
      code: 'invalid-token',
    });

    expect(
      repository
        .getSnapshot()
        .auditEvents.filter(({ action }) => action.startsWith('terminal.'))
        .map(({ action, result }) => [action, result]),
    ).toEqual([
      ['terminal.create', 'success'],
      ['terminal.connect', 'success'],
    ]);
  });

  it('expires an unused token at the activation deadline and audits denial', async () => {
    const { repository, advanceBy } = setup();
    const { session, token } = await repository.createTerminalSession({
      ...terminalInput,
      ttlMs: 1_000,
    });
    advanceBy(1_000);

    await expect(repository.consumeTerminalToken(token)).rejects.toBeInstanceOf(
      DevOpsRepositoryError,
    );
    expect(
      repository
        .getSnapshot()
        .terminalSessions.find(({ id }) => id === session.id)?.status,
    ).toBe('expired');
    expect(repository.getSnapshot().auditEvents.at(-1)).toMatchObject({
      action: 'terminal.connect',
      result: 'denied',
      metadata: { reason: 'expired-token' },
    });
  });
});

describe('DevOpsMockRepository role assignment', () => {
  it('assigns and revokes a role for a user', async () => {
    const { repository } = setup();
    const assignment = await repository.saveAssignment('user-admin', {
      userId: 'user-auditor',
      roleId: 'role-env-qa-security-auditor',
      environmentId: 'env-qa',
      scope: { projectId: 'acme-platform-qa' },
      validFrom: '2026-09-01T00:00:00.000Z',
      status: 'active',
    });
    expect(assignment.userId).toBe('user-auditor');
    const revoked = await repository.revokeAssignment(
      'user-admin',
      assignment.id,
    );
    expect(revoked.status).toBe('revoked');
  });

  it('rejects assigning a role outside its environment', async () => {
    const { repository } = setup();
    await expect(
      repository.saveAssignment('user-admin', {
        userId: 'user-auditor',
        roleId: 'role-env-qa-security-auditor',
        environmentId: 'env-production',
        scope: {},
        validFrom: '2026-09-01T00:00:00.000Z',
        status: 'active',
      }),
    ).rejects.toMatchObject({ code: 'conflict' });
  });
});

describe('DevOpsMockRepository IP whitelist', () => {
  it('lets an operator whitelist their IP on the default VPC', async () => {
    const { repository } = setup();
    const entry = await repository.whitelistIp('user-operator', {
      environmentId: 'env-qa',
      ipAddress: '203.0.113.10',
    });
    expect(entry.vpcId).toBe('vpc-qa-shared');
    expect(entry.ipAddress).toBe('203.0.113.10');
    expect(entry.status).toBe('active');
    const again = await repository.whitelistIp('user-operator', {
      environmentId: 'env-qa',
      ipAddress: '203.0.113.10',
    });
    expect(again.id).toBe(entry.id);
  });

  it('lets an admin target a specific VPC', async () => {
    const { repository } = setup();
    const entry = await repository.whitelistIp('user-admin', {
      environmentId: 'env-qa',
      vpcId: 'vpc-qa-services',
      ipAddress: '198.51.100.22',
    });
    expect(entry.vpcId).toBe('vpc-qa-services');
  });

  it('rejects an invalid address', async () => {
    const { repository } = setup();
    await expect(
      repository.whitelistIp('user-operator', {
        environmentId: 'env-qa',
        ipAddress: 'not-an-ip',
      }),
    ).rejects.toBeInstanceOf(DevOpsRepositoryError);
  });
});

describe('DevOpsMockRepository storage', () => {
  it('creates a folder prefix and uploads a file into it', async () => {
    const { repository } = setup();
    await repository.createFolder(
      'user-operator',
      'bucket-qa-artifacts',
      'scratch',
    );
    const uploaded = await repository.uploadObject(
      'user-operator',
      'bucket-qa-artifacts',
      {
        name: 'scratch/notes.txt',
        contentType: 'text/plain',
        sizeBytes: 5,
        content: 'hello',
      },
    );
    const downloaded = await repository.downloadObject(
      'user-operator',
      uploaded.id,
    );
    expect(downloaded.content).toBe('hello');
    expect(
      repository
        .getSnapshot()
        .objects.some((object) => object.name === 'scratch/'),
    ).toBe(true);
  });
});
