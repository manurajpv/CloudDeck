import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import type { ResourceScope } from '../features/devops/types';

export const environments = pgTable('environments', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  tier: text('tier', { enum: ['qa', 'staging', 'production'] }).notNull(),
  projectId: text('project_id').notNull(),
  regions: text('regions')
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  zones: text('zones')
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  defaultImpersonatorServiceAccount: text(
    'default_impersonator_service_account',
  ),
  productionApprovalRequired: boolean('production_approval_required')
    .notNull()
    .default(false),
  status: text('status', {
    enum: ['connected', 'degraded', 'disabled'],
  }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const environmentConnections = pgTable(
  'environment_connections',
  {
    environmentId: text('environment_id')
      .notNull()
      .references(() => environments.id, { onDelete: 'cascade' }),
    capability: text('capability', {
      enum: ['storage', 'ip-whitelist', 'kubernetes', 'terminal'],
    }).notNull(),
    mode: text('mode', { enum: ['dedicated', 'impersonate'] }).notNull(),
    serviceAccount: text('service_account').notNull(),
    impersonatorServiceAccount: text('impersonator_service_account'),
    status: text('status', {
      enum: ['healthy', 'degraded', 'unverified'],
    }).notNull(),
    checkedAt: timestamp('checked_at', { withTimezone: true }),
  },
  (table) => [primaryKey({ columns: [table.environmentId, table.capability] })],
);

export const environmentAccessGrants = pgTable('environment_access_grants', {
  id: text('id').primaryKey(),
  environmentId: text('environment_id').notNull(),
  userEmail: text('user_email').notNull(),
  permission: text('permission').notNull(),
  scope: jsonb('scope').$type<ResourceScope>().notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }),
});

export const environmentsRelations = relations(environments, ({ many }) => ({
  connections: many(environmentConnections),
}));

export const environmentConnectionsRelations = relations(
  environmentConnections,
  ({ one }) => ({
    environment: one(environments, {
      fields: [environmentConnections.environmentId],
      references: [environments.id],
    }),
  }),
);
