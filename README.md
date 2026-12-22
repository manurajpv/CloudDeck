# CloudDeck

CloudDeck is a DevOps dashboard for developers and operators. It gives scoped, time-bound access to Google Cloud Storage, VPC networks, and GKE clusters, with role assignments, access requests, and an audit trail.

The app runs on Next.js 16 (App Router) at [http://localhost:6767](http://localhost:6767). Authentication uses Better Auth with email and password, and optional Google sign-in.

## Features

### Environments and GCP connections

Administrators register environments with a GCP project, tier (`qa`, `staging`, or `production`), regions, and zones. Each environment has four capability tabs:

- Storage
- IP whitelist
- Kubernetes
- Terminal

Each tab can use a dedicated service account, or a caller account that impersonates a capability-specific identity. Capability checks can be run from the Environments page.

### Storage

Users browse GCS buckets and objects for the environments they are assigned. Object listing and object download are separate permissions. In staging and production, bucket lists, object lists, and downloads come from Google Cloud Storage. Uploads and new folders stay disabled in those modes.

### IP whitelist

Operators see their public IP and request a whitelist on an assigned VPC. Administrators choose the VPC. In staging and production, the VPC list is loaded from the environment project.

### Kubernetes

In demo mode, the Kubernetes page shows simulated clusters, namespaces, workloads, pods, logs, and terminal policy. In staging and production, the cluster list is loaded from GKE. Workloads, pods, and logs stay empty until a cluster API is connected.

### Access control

- Better Auth roles: `admin` has every DevOps permission; `user` starts with dashboard access only.
- DevOps roles cover storage metadata, object reads, IP whitelist, Kubernetes views, pod logs, and terminals.
- Assignments are scoped to an environment and can expire, suspend, or be revoked.
- Users request time-bound access. Administrators review the queue, including production approvals.
- Admin pages sync active grants to Postgres so live GCP list and download APIs can enforce them.

### Audit

Administrative actions and resource operations are recorded on the Audit page.

### Application modes

`NEXT_PUBLIC_APP_ENV` selects the data source:

| Value        | Behavior                                                                     |
| ------------ | ---------------------------------------------------------------------------- |
| `demo`       | In-browser simulation with fixture environments, buckets, VPCs, and clusters |
| `staging`    | Live GCP lists using saved environments and service accounts                 |
| `production` | Same live GCP path as staging                                                |

Staging and production force `NEXT_PUBLIC_DEMO_MODE` off. Demo mode keeps the quick-fill login panel.

## Data storage

| Data                                                          | Where it lives                                                                                                |
| ------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| Users, sessions, and accounts                                 | Postgres (Better Auth tables)                                                                                 |
| Environments and capability connections                       | Postgres, when the app is not in demo mode                                                                    |
| Access grants used by live GCP APIs                           | Postgres `environment_access_grants`                                                                          |
| Dedicated service account JSON                                | AES-256-GCM files under `data/service-accounts/` (gitignored). Private keys are never returned to the browser |
| Roles, assignments, access requests, audit, and demo fixtures | Browser `localStorage` (`jit.devops.mock-state.v5`)                                                           |

On login, the server decrypts stored service account keys into a session cache. Logout clears that cache. Encryption uses `CREDENTIALS_ENCRYPTION_KEY`, or `BETTER_AUTH_SECRET` when the dedicated key is unset.

Live GCP routes take an `environmentId` (plus bucket and object name when needed). The server loads the project and service account from the database.

## Prerequisites

- Node.js **22.12** or later
- npm
- Docker, for Postgres

## Quick start

1. Clone the repository and install dependencies:

   ```bash
   git clone git@github.com:manurajpv/JustInTime.git
   cd JustInTime
   npm install
   ```

2. Copy the example environment file and set a Better Auth secret of at least 32 characters:

   ```bash
   cp .env.example .env
   ```

3. Start Postgres, apply migrations, and seed users:

   ```bash
   npm run db:up
   npm run db:migrate
   npm run db:seed
   ```

   `db:seed` copies `seed/users.seeder.example.json` to `seed/users.seeder.json` on first run. Edit that gitignored file before seeding if you want different emails or passwords. The example accounts are:

   | Role  | Email               | Password    |
   | ----- | ------------------- | ----------- |
   | Admin | `admin@example.com` | `change-me` |
   | User  | `user@example.com`  | `change-me` |

4. For live GCP, set `NEXT_PUBLIC_APP_ENV` to `staging` or `production`, then provide a runtime caller with `GCP_SERVICE_ACCOUNT_JSON` or `GOOGLE_APPLICATION_CREDENTIALS`. Dedicated tab keys are uploaded from the Environments page after sign-in.

5. Start the development server:

   ```bash
   npm run dev
   ```

Open [http://localhost:6767](http://localhost:6767).

### Demo login

When `NEXT_PUBLIC_APP_ENV=demo` and `NEXT_PUBLIC_DEMO_MODE=true`, the login screen includes a quick-fill panel:

| Role  | Email            | Password   |
| ----- | ---------------- | ---------- |
| User  | `user@test.com`  | `12345678` |
| Admin | `admin@test.com` | `12345678` |

## Docker

Postgres only, for `npm run dev` on the host:

```bash
npm run db:up
```

App plus Postgres:

```bash
cp .env.example .env
docker compose up --build
```

Compose publishes the app on port `6767`, points `DATABASE_URL` at the `db` service, and mounts `./data/service-accounts` into the container.

Standalone image:

```bash
docker build -t clouddeck .
docker run --rm --env-file .env -p 6767:6767 clouddeck
```

The container still needs a reachable `DATABASE_URL` and a writable credentials directory.

## Configuration

Every variable is documented in [`.env.example`](.env.example) and validated by `src/libs/env.ts`.

| Variable                          | Purpose                                                                                         |
| --------------------------------- | ----------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_APP_ENV`             | `demo`, `staging`, or `production`                                                              |
| `NEXT_PUBLIC_DEMO_MODE`           | Demo login panel. Forced off in staging and production                                          |
| `DATABASE_URL`                    | Postgres connection string                                                                      |
| `BETTER_AUTH_SECRET`              | Session signing. Also encrypts service account files when `CREDENTIALS_ENCRYPTION_KEY` is unset |
| `CREDENTIALS_ENCRYPTION_KEY`      | Optional dedicated key for encrypted service account files                                      |
| `CREDENTIALS_DIR`                 | Directory for encrypted keys. Defaults to `data/service-accounts`                               |
| `GCP_SERVICE_ACCOUNT_JSON`        | Runtime caller JSON for staging and production                                                  |
| `GOOGLE_APPLICATION_CREDENTIALS`  | Path to a runtime caller key file                                                               |
| `AUTH_ADMIN_EMAILS`               | Comma-separated emails treated as Better Auth admins                                            |
| `NEXT_PUBLIC_GOOGLE_AUTH_ENABLED` | Shows the Google sign-in button when Google OAuth is configured                                 |

Site metadata lives in [`src/features/site/site.config.json`](src/features/site/site.config.json).

## Project structure

```
.
├── drizzle/                  Drizzle SQL migrations
├── seed/                     User seeder example (local seeder files are gitignored)
├── scripts/seed-users.mjs    Writes Better Auth users from the seeder file
├── src/
│   ├── app/
│   │   ├── (auth)/           Login, register, password reset
│   │   ├── (protected)/      Role-based dashboard, storage, IP whitelist,
│   │   │                     Kubernetes, access requests, users, roles,
│   │   │                     environments, audit, profile, settings
│   │   └── api/              Auth, health, environments, access grants,
│   │                         GCP credentials, storage, networks, clusters
│   ├── components/devops/    Storage explorer, whitelist, Kubernetes, environments
│   ├── db/                   Drizzle schema and client
│   └── features/
│       ├── auth/             Better Auth, demo accounts, RBAC
│       ├── devops/           Environments, permissions, grants, mock state
│       └── gcp/              Live GCP access, encrypted credential files
├── docker-compose.yml        App and Postgres 16
└── drizzle.config.ts
```

## Scripts

| Command               | Description                                          |
| --------------------- | ---------------------------------------------------- |
| `npm run dev`         | Start the dev server on port 6767                    |
| `npm run build`       | Production build                                     |
| `npm run start`       | Start the production server on port 6767             |
| `npm run db:up`       | Start the Compose Postgres service                   |
| `npm run db:down`     | Stop the Compose Postgres service                    |
| `npm run db:generate` | Generate a Drizzle migration from `src/db/schema.ts` |
| `npm run db:migrate`  | Apply Drizzle migrations                             |
| `npm run db:seed`     | Seed Better Auth users from `seed/users.seeder.json` |
| `npm run typecheck`   | `tsc --noEmit`                                       |
| `npm run lint`        | Oxlint and Oxfmt check                               |
| `npm run lint:fix`    | Auto-fix with Oxlint and Oxfmt                       |
| `npm run knip`        | Detect unused files, exports, and dependencies       |
| `npm run check`       | Typecheck, lint, Knip, and unit tests                |
| `npm run test`        | Vitest                                               |
| `npm run e2e`         | Playwright                                           |

Lefthook runs lint on pre-commit and `npm run check` on pre-push.

## License

MIT [LICENSE](LICENSE)
