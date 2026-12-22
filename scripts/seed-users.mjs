import { randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { hashPassword } from '@better-auth/utils/password';
import pg from 'pg';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const seederPath = path.join(root, 'seed', 'users.seeder.json');
const examplePath = path.join(root, 'seed', 'users.seeder.example.json');
const credentialIssuer = 'local:credential';

function loadUsers() {
  if (!existsSync(seederPath)) {
    copyFileSync(examplePath, seederPath);
    console.log(`Created ${path.relative(root, seederPath)} from the example.`);
  }

  const parsed = JSON.parse(readFileSync(seederPath, 'utf8'));
  if (!Array.isArray(parsed.users) || parsed.users.length === 0) {
    throw new Error(
      'seed/users.seeder.json must contain a non-empty users array.',
    );
  }

  return parsed.users.map((user) => {
    if (!user.email || !user.password || !user.role || !user.label) {
      throw new Error(
        'Each seeded user needs label, email, password, and role.',
      );
    }
    if (user.role !== 'admin' && user.role !== 'user') {
      throw new Error(`Unsupported role "${user.role}" for ${user.email}.`);
    }
    return {
      label: String(user.label),
      email: String(user.email).trim().toLowerCase(),
      password: String(user.password),
      role: user.role,
    };
  });
}

async function ensureAuthTables(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS "user" (
      "id" text PRIMARY KEY,
      "name" text NOT NULL,
      "email" text NOT NULL UNIQUE,
      "emailVerified" boolean NOT NULL DEFAULT false,
      "image" text,
      "role" text NOT NULL DEFAULT 'user',
      "createdAt" timestamptz NOT NULL DEFAULT now(),
      "updatedAt" timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS "session" (
      "id" text PRIMARY KEY,
      "expiresAt" timestamptz NOT NULL,
      "token" text NOT NULL UNIQUE,
      "createdAt" timestamptz NOT NULL DEFAULT now(),
      "updatedAt" timestamptz NOT NULL DEFAULT now(),
      "ipAddress" text,
      "userAgent" text,
      "userId" text NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS "account" (
      "id" text PRIMARY KEY,
      "accountId" text NOT NULL,
      "providerId" text NOT NULL,
      "userId" text NOT NULL REFERENCES "user" ("id") ON DELETE CASCADE,
      "issuer" text NOT NULL,
      "accessToken" text,
      "refreshToken" text,
      "idToken" text,
      "accessTokenExpiresAt" timestamptz,
      "refreshTokenExpiresAt" timestamptz,
      "scope" text,
      "password" text,
      "createdAt" timestamptz NOT NULL DEFAULT now(),
      "updatedAt" timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS "verification" (
      "id" text PRIMARY KEY,
      "identifier" text NOT NULL,
      "value" text NOT NULL,
      "expiresAt" timestamptz NOT NULL,
      "createdAt" timestamptz NOT NULL DEFAULT now(),
      "updatedAt" timestamptz NOT NULL DEFAULT now()
    );

    CREATE UNIQUE INDEX IF NOT EXISTS "account_issuer_accountId_key"
      ON "account" ("issuer", "accountId");
    CREATE INDEX IF NOT EXISTS "session_userId_idx" ON "session" ("userId");
    CREATE INDEX IF NOT EXISTS "account_userId_idx" ON "account" ("userId");
  `);

  await client.query(`
    ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "role" text NOT NULL DEFAULT 'user'
  `);
}

async function seed() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error(
      'DATABASE_URL is missing. Start Postgres with npm run db:up.',
    );
  }

  const users = loadUsers();
  const client = new pg.Client({ connectionString: databaseUrl });

  try {
    await client.connect();
    await ensureAuthTables(client);

    for (const user of users) {
      const passwordHash = await hashPassword(user.password);
      const existing = await client.query(
        `SELECT "id" FROM "user" WHERE "email" = $1`,
        [user.email],
      );
      const userId = existing.rows[0]?.id ?? randomUUID();
      const now = new Date();

      if (existing.rows[0]) {
        await client.query(
          `
            UPDATE "user"
            SET "name" = $2, "role" = $3, "emailVerified" = true, "updatedAt" = $4
            WHERE "id" = $1
          `,
          [userId, user.label, user.role, now],
        );
      } else {
        await client.query(
          `
            INSERT INTO "user" (
              "id", "name", "email", "emailVerified", "role", "createdAt", "updatedAt"
            )
            VALUES ($1, $2, $3, true, $4, $5, $5)
          `,
          [userId, user.label, user.email, user.role, now],
        );
      }

      const account = await client.query(
        `
          UPDATE "account"
          SET "password" = $1, "issuer" = $2, "accountId" = $3, "updatedAt" = $4
          WHERE "userId" = $3 AND "providerId" = 'credential'
        `,
        [passwordHash, credentialIssuer, userId, now],
      );
      if (account.rowCount === 0) {
        await client.query(
          `
            INSERT INTO "account" (
              "id", "accountId", "providerId", "userId", "issuer", "password",
              "createdAt", "updatedAt"
            )
            VALUES ($1, $2, 'credential', $2, $3, $4, $5, $5)
          `,
          [randomUUID(), userId, credentialIssuer, passwordHash, now],
        );
      }

      console.log(`Seeded ${user.role}: ${user.email}`);
    }
  } finally {
    await client.end();
  }
}

seed().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
