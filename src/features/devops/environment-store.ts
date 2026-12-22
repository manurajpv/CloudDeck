import 'server-only';

import { getDb } from '@/db/client';
import { environmentConnections, environments } from '@/db/schema';
import { normalizeEnvironmentIdentities } from '@/features/devops/capability-identity';
import {
  ENVIRONMENT_CAPABILITIES,
  type CapabilityConnection,
  type Environment,
} from '@/features/devops/types';
import { eq } from 'drizzle-orm';

function toEnvironment(
  row: typeof environments.$inferSelect,
  connections: (typeof environmentConnections.$inferSelect)[],
): Environment {
  return normalizeEnvironmentIdentities({
    id: row.id,
    name: row.name,
    tier: row.tier,
    projectId: row.projectId,
    regions: row.regions,
    zones: row.zones,
    defaultImpersonatorServiceAccount:
      row.defaultImpersonatorServiceAccount ?? undefined,
    productionApprovalRequired: row.productionApprovalRequired,
    status: row.status,
    connections: Object.fromEntries(
      connections.map((connection) => [
        connection.capability,
        {
          mode: connection.mode,
          serviceAccount: connection.serviceAccount,
          impersonatorServiceAccount:
            connection.impersonatorServiceAccount ?? undefined,
          status: connection.status,
          checkedAt: connection.checkedAt?.toISOString(),
        } satisfies CapabilityConnection,
      ]),
    ),
  });
}

export async function listEnvironments(): Promise<Environment[]> {
  const db = getDb();
  const rows = await db.query.environments.findMany({
    orderBy: (table, { asc }) => [asc(table.name)],
    with: { connections: true },
  });
  return rows.map((row) => toEnvironment(row, row.connections));
}

export async function getEnvironment(
  id: string,
): Promise<Environment | undefined> {
  const db = getDb();
  const row = await db.query.environments.findFirst({
    where: eq(environments.id, id),
    with: { connections: true },
  });
  if (!row) return undefined;
  return toEnvironment(row, row.connections);
}

export async function saveEnvironmentRecord(
  environment: Omit<Environment, 'id'> & { id?: string },
): Promise<Environment> {
  const id = environment.id ?? globalThis.crypto.randomUUID();
  const normalized = normalizeEnvironmentIdentities({ ...environment, id });
  const db = getDb();
  await db.transaction(async (tx) => {
    await tx
      .insert(environments)
      .values({
        id: normalized.id,
        name: normalized.name,
        tier: normalized.tier,
        projectId: normalized.projectId,
        regions: normalized.regions,
        zones: normalized.zones,
        defaultImpersonatorServiceAccount:
          normalized.defaultImpersonatorServiceAccount ?? null,
        productionApprovalRequired: normalized.productionApprovalRequired,
        status: normalized.status,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: environments.id,
        set: {
          name: normalized.name,
          tier: normalized.tier,
          projectId: normalized.projectId,
          regions: normalized.regions,
          zones: normalized.zones,
          defaultImpersonatorServiceAccount:
            normalized.defaultImpersonatorServiceAccount ?? null,
          productionApprovalRequired: normalized.productionApprovalRequired,
          status: normalized.status,
          updatedAt: new Date(),
        },
      });

    for (const capability of ENVIRONMENT_CAPABILITIES) {
      const connection = normalized.connections[capability];
      if (!connection) continue;
      await tx
        .insert(environmentConnections)
        .values({
          environmentId: normalized.id,
          capability,
          mode: connection.mode,
          serviceAccount: connection.serviceAccount,
          impersonatorServiceAccount:
            connection.impersonatorServiceAccount ?? null,
          status: connection.status,
          checkedAt: connection.checkedAt
            ? new Date(connection.checkedAt)
            : null,
        })
        .onConflictDoUpdate({
          target: [
            environmentConnections.environmentId,
            environmentConnections.capability,
          ],
          set: {
            mode: connection.mode,
            serviceAccount: connection.serviceAccount,
            impersonatorServiceAccount:
              connection.impersonatorServiceAccount ?? null,
            status: connection.status,
            checkedAt: connection.checkedAt
              ? new Date(connection.checkedAt)
              : null,
          },
        });
    }
  });
  return normalized;
}
