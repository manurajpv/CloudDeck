import { describe, expect, it } from 'vitest';
import { collectAccessGrants, grantAllows } from './access-grants';
import { createSeedState } from './fixtures';

describe('access grants', () => {
  it('lets an approved storage read grant list buckets and objects', () => {
    const state = createSeedState();
    const environment = {
      ...state.environments[0]!,
      id: 'db-env',
      name: 'Real',
      projectId: 'real-project',
    };
    state.accessRequests.push({
      id: 'request-storage',
      userId: 'user-operator',
      environmentId: 'db-env',
      permission: 'storage.object.read',
      scope: { projectId: 'real-project', bucketNames: ['builds'] },
      justification: 'Need to download a build artifact',
      status: 'approved',
      requestedAt: '2026-09-01T00:00:00.000Z',
      expiresAt: '2026-09-01T02:00:00.000Z',
      reviewedAt: '2026-09-01T00:05:00.000Z',
      reviewedBy: 'user-admin',
    });
    const now = new Date('2026-09-01T01:00:00.000Z');
    const grants = collectAccessGrants(state, now).filter(
      (grant) => grant.environmentId === 'db-env',
    );

    expect(
      grantAllows(
        grants,
        'user@test.com',
        'storage.bucket.list',
        environment,
        {
          environmentId: 'db-env',
          projectId: 'real-project',
          bucketName: 'builds',
        },
        now,
      ),
    ).toBe(true);
    expect(
      grantAllows(
        grants,
        'user@test.com',
        'storage.object.list',
        environment,
        {
          environmentId: 'db-env',
          projectId: 'real-project',
          bucketName: 'builds',
        },
        now,
      ),
    ).toBe(true);
    expect(
      grantAllows(
        grants,
        'user@test.com',
        'storage.object.list',
        environment,
        {
          environmentId: 'db-env',
          projectId: 'real-project',
          bucketName: 'secrets',
        },
        now,
      ),
    ).toBe(false);
  });

  it('does not let a bucket list grant list objects', () => {
    const state = createSeedState();
    const environment = state.environments[0]!;
    const grants = collectAccessGrants(state).filter(
      (grant) =>
        grant.userEmail === 'security@acme.example' &&
        grant.permission === 'storage.bucket.list',
    );
    expect(grants).toEqual([]);
    expect(
      grantAllows(
        [
          {
            id: 'grant-buckets',
            environmentId: environment.id,
            userEmail: 'user@test.com',
            permission: 'storage.bucket.list',
            scope: { projectId: environment.projectId },
          },
        ],
        'user@test.com',
        'storage.object.list',
        environment,
        {
          environmentId: environment.id,
          projectId: environment.projectId,
          bucketName: 'logs',
        },
      ),
    ).toBe(false);
  });
});
