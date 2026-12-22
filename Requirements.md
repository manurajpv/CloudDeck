# DevOps Access Dashboard

A security-focused Next.js dashboard for providing controlled access to Google Cloud and Kubernetes resources across QA, Staging, and Production.

The application gives administrators a central place to configure environments, invite users, assign scoped roles, and audit activity. Authorized users can browse Cloud Storage buckets, inspect Compute Engine instances, view Kubernetes workloads and logs, and—when explicitly permitted—open a short-lived terminal inside selected containers.

> **Important:** Pod terminal access uses the Kubernetes `pods/exec` API. It is not SSH and does not require an SSH server inside the container.

## Contents

- [Goals](#goals)
- [Assumptions](#assumptions)
- [Architecture](#architecture)
- [Authentication](#authentication)
- [Authorization model](#authorization-model)
- [GCP environment integration](#gcp-environment-integration)
- [Cloud Storage access](#cloud-storage-access)
- [Compute Engine access](#compute-engine-access)
- [Kubernetes access](#kubernetes-access)
- [Pod terminal design](#pod-terminal-design)
- [Data model](#data-model)
- [API design](#api-design)
- [Audit and security controls](#audit-and-security-controls)
- [Suggested project structure](#suggested-project-structure)
- [Implementation phases](#implementation-phases)
- [Testing strategy](#testing-strategy)
- [Deployment](#deployment)
- [References](#references)

## Goals

- Manage dashboard users and roles from an administrator interface.
- Support independent QA, Staging, and Production GCP projects.
- Grant permissions by capability and resource scope.
- Let authorized users browse buckets and objects.
- Let authorized users view and operate selected VMs.
- Show clusters, namespaces, workloads, pods, containers, and logs.
- Provide controlled browser-based terminal access to selected pods.
- Use short-lived Google Cloud credentials instead of service-account keys.
- Record all administrative and resource operations.
- Apply stricter access controls to Production.

## Assumptions

- Kubernetes workloads run in GKE, or self-managed clusters can be registered with a GKE Fleet.
- The dashboard is deployed in a dedicated GCP project such as `platform-tools`.
- QA, Staging, and Production remain separate GCP projects.
- Users normally authenticate through a company identity provider.
- Infrastructure-level IAM and Kubernetes RBAC are provisioned through Terraform or another controlled deployment pipeline.

## Architecture

```mermaid
flowchart TB
    U[Dashboard user] --> SSO[SSO and MFA]
    SSO --> WEB[Next.js dashboard]
    WEB --> AUTHZ[Authorization service]
    AUTHZ --> DB[(Cloud SQL PostgreSQL)]
    AUTHZ --> BROKER[Action broker]
    AUTHZ --> TERM[Terminal gateway]
    BROKER --> GCP[Short-lived GCP identity]
    GCP --> STORAGE[Cloud Storage]
    GCP --> COMPUTE[Compute Engine]
    GCP --> GKE[GKE and Connect Gateway]
    TERM --> GKE
    WEB --> AUDIT[Audit pipeline]
    BROKER --> AUDIT
    TERM --> AUDIT
```

### Components

| Component | Responsibility |
|---|---|
| Next.js dashboard | UI, admin screens, normal APIs, sessions and server-side authorization |
| Authorization service | Evaluates permission, environment, scope, expiry and approval requirements |
| PostgreSQL/Cloud SQL | Stores users, roles, assignments, environments, sessions and audit metadata |
| Action broker | Obtains short-lived credentials and calls Google Cloud APIs |
| Terminal gateway | Provides WebSocket-to-Kubernetes exec streaming |
| GKE Fleet/Connect Gateway | Provides consistent multi-project cluster discovery and connectivity |
| Audit pipeline | Correlates application, Google Cloud and Kubernetes audit events |

Keep the terminal gateway separate from ordinary Next.js API routes because terminal connections are long-running, bidirectional streams.

## Authentication

### User authentication

Preferred options:

1. Google Workspace or Cloud Identity through OIDC for internal employees.
2. Google Cloud Identity Platform for invited users who do not have company identities.

Use Auth.js or an equivalent OIDC-compatible session layer in Next.js. Require MFA at the identity provider and use secure, HTTP-only, same-site session cookies.

The admin operation called **Create user** should normally invite an identity and create a local profile. The application should not store passwords.

### Workload authentication

Do not upload or store service-account JSON keys.

Recommended flow:

1. Run the application with an attached service account in `platform-tools`.
2. Create capability-specific service accounts in each environment project.
3. Allow the dashboard workload to impersonate only those service accounts.
4. Generate short-lived access tokens when an operation is authorized.
5. Never persist generated tokens.

If the application runs outside Google Cloud, use Workload Identity Federation before service-account impersonation.

## Authorization model

Application roles should contain explicit permissions. Do not expose arbitrary Google Cloud roles in the admin interface.

### Suggested permissions

| Permission | Description |
|---|---|
| `storage.bucket.list` | List buckets and bucket metadata |
| `storage.object.list` | List object names and metadata |
| `storage.object.read` | Read or download object contents |
| `compute.instance.view` | View VM details and state |
| `compute.instance.operate` | Start, stop or reset allowed VMs |
| `k8s.workload.view` | View namespaces, deployments, pods and containers |
| `k8s.pod.logs` | Read pod logs |
| `k8s.pod.exec` | Open a terminal in an allowed container |
| `admin.user.manage` | Invite, activate and deactivate users |
| `admin.role.manage` | Create roles and assign scoped access |
| `admin.environment.manage` | Register and validate environments |
| `audit.read` | Read application audit events |

### Suggested roles

- Platform Administrator
- Security Auditor
- Storage Metadata Viewer
- Storage Object Reader
- VM Viewer
- VM Operator
- Kubernetes Viewer
- Pod Log Reader
- QA Pod Terminal Operator
- Staging Pod Terminal Operator
- Production Pod Terminal Operator

### Resource scope

Every role assignment should include a scope:

```text
User
  -> Role
    -> Environment
      -> Project
        -> Bucket, VM selector, cluster, namespace or pod selector
```

Example scope:

```json
{
  "projectId": "qa-project",
  "cluster": "qa-cluster",
  "namespaces": ["payments", "notifications"],
  "podLabels": {
    "access.company.io/terminal-enabled": "true"
  }
}
```

Assignments should support `valid_from`, `expires_at`, suspension and revocation.

## GCP environment integration

Create capability service accounts independently for every environment:

```text
qa-project
  dashboard-storage-reader@
  dashboard-compute-viewer@
  dashboard-compute-operator@
  dashboard-gke-reader@
  dashboard-pod-terminal@

staging-project
  equivalent service accounts

production-project
  equivalent service accounts with stricter grants
```

Use Terraform to create IAM bindings and Kubernetes roles. The application administrator should register existing configuration rather than grant itself project- or organization-wide IAM administration.

The environment configuration UI should collect:

- Environment name and classification.
- GCP project ID.
- Regions and zones allowed by the dashboard.
- GKE fleet membership or cluster reference.
- Capability service-account emails.
- Allowed bucket patterns.
- Allowed VM labels.
- Allowed namespaces and pod labels.
- Production approval requirements.

Provide a **Test connection** operation that tests capabilities independently and confirms expected denials.

## Cloud Storage access

Keep these capabilities separate:

- `storage.buckets.list`: list buckets in a project.
- `storage.objects.list`: list objects in a bucket.
- `storage.objects.get`: read object data.

A metadata viewer should not automatically be able to download objects. Prefer uniform bucket-level access and scope permissions to explicit buckets when possible.

## Compute Engine access

Separate viewing from mutation:

- VM viewers can list instances and read status.
- VM operators can perform an allowlisted set such as start, stop and reset.
- Creating, deleting, changing metadata, modifying service accounts and injecting SSH keys require different permissions and should not be included by default.

Use a custom IAM role for VM operations rather than granting a broad instance-administrator role. Restrict accessible VMs by environment and labels in the application policy.

## Kubernetes access

Register clusters with a GKE Fleet and use the Connect Gateway for consistent access across projects and networks.

Use Kubernetes RBAC for namespace-level defense in depth. A reader role can grant access to pods and logs without granting exec:

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: dashboard-pod-reader
  namespace: payments
rules:
  - apiGroups: [""]
    resources: ["pods"]
    verbs: ["get", "list", "watch"]
  - apiGroups: [""]
    resources: ["pods/log"]
    verbs: ["get"]
```

Create a different role for terminal access:

```yaml
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: dashboard-pod-terminal
  namespace: payments
rules:
  - apiGroups: [""]
    resources: ["pods"]
    verbs: ["get", "list"]
  - apiGroups: [""]
    resources: ["pods/exec"]
    verbs: ["create"]
```

Bind these roles only to the matching capability identity and namespace. Avoid wildcard resources, wildcard verbs and broad `ClusterRoleBinding` objects.

## Pod terminal design

### Request flow

1. User selects environment, cluster, namespace, pod and container.
2. Server verifies the authenticated session.
3. Authorization checks `k8s.pod.exec` against the complete resource scope.
4. Policy verifies namespace, pod labels, container and pod security attributes.
5. Production may require MFA reauthentication, justification and approval.
6. Server creates a short-lived, one-time terminal session token.
7. Browser connects to the terminal gateway using WebSocket and `xterm.js`.
8. Gateway opens `/bin/sh` or `/bin/bash` through the Kubernetes exec API.
9. Gateway streams stdin, stdout, stderr and terminal resize events.
10. Session closes on revocation, idle timeout or maximum lifetime.

### Recommended defaults

- Token activation window: 5 minutes.
- Idle timeout: 15 minutes.
- Maximum session lifetime: 30–60 minutes.
- One WebSocket connection per token.
- No arbitrary command submitted through the URL.
- Disable file copy and port forwarding unless separately authorized.
- Deny `kube-system`, platform and security namespaces.
- Deny privileged, host-networked or host-mounted pods by default.
- Require an opt-in pod label such as `access.company.io/terminal-enabled=true`.
- Keep Production terminal access disabled unless explicitly assigned.

Treat terminal access as privileged code execution. A shell can expose mounted secrets, workload identity tokens and network-accessible services.

## Data model

Core tables:

```text
users
roles
permissions
role_permissions
role_assignments
environments
gcp_connections
clusters
resource_scopes
access_requests
terminal_sessions
audit_events
```

Important fields:

### `role_assignments`

```text
id
user_id
role_id
environment_id
resource_scope_id
valid_from
expires_at
status
created_by
created_at
```

### `terminal_sessions`

```text
id
user_id
environment_id
cluster
namespace
pod
container
justification
approved_by
status
token_hash
created_at
connected_at
ended_at
expires_at
correlation_id
```

Store only a hash of the one-time terminal token.

## API design

```text
POST   /api/admin/users/invite
GET    /api/admin/users
PATCH  /api/admin/users/{id}

GET    /api/admin/roles
POST   /api/admin/roles
POST   /api/admin/assignments
DELETE /api/admin/assignments/{id}

GET    /api/admin/environments
POST   /api/admin/environments
POST   /api/admin/environments/{id}/validate

GET    /api/environments
GET    /api/environments/{id}/buckets
GET    /api/environments/{id}/buckets/{bucket}/objects
GET    /api/environments/{id}/instances
POST   /api/environments/{id}/instances/{instance}/start
POST   /api/environments/{id}/instances/{instance}/stop

GET    /api/environments/{id}/clusters
GET    /api/environments/{id}/clusters/{cluster}/namespaces
GET    /api/environments/{id}/clusters/{cluster}/pods
GET    /api/environments/{id}/clusters/{cluster}/pods/{pod}/logs

POST   /api/terminal/sessions
POST   /api/terminal/sessions/{id}/approve
POST   /api/terminal/sessions/{id}/revoke
WSS    /terminal/sessions/{token}
```

Every backend operation must call one centralized authorization function:

```ts
await authorize(user, "k8s.pod.exec", {
  environmentId,
  cluster,
  namespace,
  pod,
  container,
});
```

Never trust a project ID, namespace or resource name solely because it came from the browser. Resolve and validate it against the authorized environment configuration.

## Audit and security controls

Record the following for every meaningful operation:

- User identity.
- Permission and role assignment used.
- Environment and resource identifiers.
- Requested action and result.
- Justification and approval information.
- Source IP and relevant session/device metadata.
- Start time, end time and duration.
- Correlation ID.
- Impersonated Google Cloud service account.
- Error code without leaking credentials or sensitive object data.

Application events should be correlated with Cloud Audit Logs and GKE audit logs.

Kubernetes audit logs identify an exec request but do not provide a complete terminal transcript. If full session recording is required, implement it in the terminal gateway with encryption, strict access controls and limited retention. Terminal output may contain secrets.

Additional controls:

- CSRF protection for state-changing requests.
- Secure HTTP headers and restrictive Content Security Policy.
- Rate limits on authentication, validation and terminal endpoints.
- MFA reauthentication for privileged Production actions.
- Confirmation and idempotency keys for VM mutations.
- Immediate revocation of active terminal sessions.
- Alerts for Production terminal starts and repeated authorization denials.
- Separate platform administrators from Production approvers.
- Append-only audit export with defined retention.

## Suggested project structure

```text
apps/
  dashboard/                 # Next.js application
  terminal-gateway/          # Node.js or FastAPI WebSocket service

packages/
  auth/                      # User authentication and sessions
  authorization/             # Permission and scope evaluation
  database/                  # Schema, migrations and repositories
  gcp-connectors/            # Storage and Compute clients
  kubernetes-connector/      # Fleet discovery, logs and exec client
  audit/                     # Structured audit event library
  contracts/                 # Shared API schemas and types

infra/
  terraform/
    platform-tools/
    environments/
      qa/
      staging/
      production/
  kubernetes/
    rbac/
    terminal-gateway/
```

## Implementation phases

### Phase 1: Foundation

- Configure SSO and MFA.
- Create the database schema.
- Implement admin/user separation.
- Add structured audit events.
- Bootstrap environment service accounts with Terraform.

### Phase 2: Read-only MVP

- Register environments.
- Add connection validation.
- List buckets and object metadata.
- List VM inventory.
- Show Kubernetes workloads, pods and logs.

### Phase 3: Scoped authorization

- Add custom roles and permissions.
- Add environment and resource scopes.
- Add expiry and revocation.
- Build authorization unit and integration tests.

### Phase 4: Controlled VM actions

- Add start and stop operations.
- Require confirmation and idempotency.
- Validate allowlisted labels and zones.
- Record full audit metadata.

### Phase 5: QA terminal

- Build the WebSocket terminal gateway.
- Integrate `xterm.js`.
- Implement Kubernetes exec streaming.
- Add namespace and pod-label restrictions.
- Add idle timeout and session revocation.

### Phase 6: Production hardening

- Add access requests and approvals.
- Add MFA reauthentication.
- Add time-limited Production assignments.
- Add security alerts and audit export.
- Complete threat modelling and penetration testing.

### Phase 7: Production rollout

- Enable read-only access first.
- Enable one privileged capability at a time.
- Review denied operations and audit coverage.
- Test emergency revocation and incident procedures.

A production-ready initial version is approximately 6–9 weeks for one or two engineers, depending on existing identity, Terraform and GKE Fleet configuration.

## Testing strategy

### Unit tests

- Permission evaluation for allowed and denied actions.
- Environment, namespace, bucket and VM-label scopes.
- Expired, suspended and revoked assignments.
- Production approval requirements.
- Terminal token expiry and one-time use.

### Integration tests

- Service-account impersonation in a dedicated test project.
- Bucket listing without object download permission.
- VM viewing without lifecycle permission.
- Kubernetes pod listing without exec permission.
- Exec permission restricted to an allowed namespace.
- Connection validation reporting both success and expected denial.

### Security tests

- Horizontal privilege escalation between environments.
- Project ID and namespace tampering.
- WebSocket token reuse.
- Command and shell-argument injection.
- CSRF and session fixation.
- Revocation of an active terminal.
- Access to protected namespaces and privileged pods.
- Audit correlation across application and cloud logs.

## Deployment

Recommended baseline:

- Next.js dashboard: Cloud Run or GKE in `platform-tools`.
- Terminal gateway: private GKE service or a WebSocket-capable managed service with private connectivity.
- Database: private Cloud SQL for PostgreSQL.
- Cache/session coordination: Memorystore/Redis only if required.
- Secrets: Secret Manager for third-party credentials; not for service-account JSON keys.
- Cluster connectivity: GKE Fleet and Connect Gateway.
- Logging: Cloud Logging with export to a protected long-retention destination.

Use separate runtime identities, configuration and deployment approvals for the dashboard and terminal gateway.

## References

- [Google Cloud service-account impersonation](https://docs.cloud.google.com/iam/docs/service-account-impersonation)
- [GKE Connect Gateway](https://docs.cloud.google.com/kubernetes-engine/enterprise/multicluster-management/gateway)
- [GKE role-based access control](https://docs.cloud.google.com/kubernetes-engine/docs/how-to/role-based-access-control)
- [Kubernetes RBAC authorization](https://kubernetes.io/docs/reference/access-authn-authz/rbac/)
- [Cloud Storage IAM permissions](https://docs.cloud.google.com/storage/docs/access-control/iam-permissions)
- [Compute Engine roles and permissions](https://docs.cloud.google.com/iam/docs/roles-permissions/compute)
- [GKE audit logging](https://docs.cloud.google.com/kubernetes-engine/docs/how-to/audit-logging)

