'use client';

import {
  AccessDenied,
  EnvironmentSelector,
  ProductionNotice,
  ScopeSummary,
  SecurityCallout,
  RuntimeBanner,
  StatCard,
  StatusBadge,
} from '@/components/devops/dashboard-ui';
import { EnvironmentConfigView } from '@/components/devops/environment-config';
import { IpWhitelistView } from '@/components/devops/ip-whitelist';
import { RolesManager } from '@/components/devops/roles-manager';
import { StorageExplorer } from '@/components/devops/storage-explorer';
import { PageHeader, PageLayout } from '@/components/shared/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/features/auth/hooks/auth-provider';
import { DEVOPS_PERMISSIONS } from '@/features/auth/rbac/permissions';
import type { DevOpsPermission } from '@/features/auth/rbac/permissions';
import type { AuthPermission } from '@/features/auth/rbac/permissions';
import {
  alignRoleAssignments,
  authorize,
  devOpsRepository,
  formatCapabilityIdentity,
  getAssignedEnvironmentIds,
  hasAssignedPermission,
  stateWithEnvironments,
  useDevOpsState,
  type Environment,
  type KubernetesCluster,
} from '@/features/devops';
import { collectAccessGrants } from '@/features/devops/access-grants';
import { usesDatabaseEnvironments } from '@/features/devops/environment-client';
import { useDatabaseEnvironments } from '@/features/devops/use-database-environments';
import { usesGcpServiceAccounts } from '@/features/gcp/app-environment';
import { liveResourceQuery, readLiveJson } from '@/features/gcp/live-query';
import {
  Activity,
  Cloud,
  Database,
  FileText,
  KeyRound,
  Plus,
  RotateCcw,
  ShieldPlus,
  TerminalSquare,
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { toast } from 'sonner';

export type DevOpsPageKind =
  | 'overview'
  | 'storage'
  | 'ip-whitelist'
  | 'kubernetes'
  | 'access-requests'
  | 'users'
  | 'roles'
  | 'environments'
  | 'audit';

const PAGE_COPY: Record<
  DevOpsPageKind,
  { title: string; description: string }
> = {
  overview: {
    title: 'Operations overview',
    description:
      'Environment health, cloud inventory, privileged access, and recent activity.',
  },
  storage: {
    title: 'Cloud Storage',
    description:
      'Search environment buckets and browse objects like a file explorer.',
  },
  'ip-whitelist': {
    title: 'IP whitelist',
    description: 'Allow your public IP through environment VPC firewalls.',
  },
  kubernetes: {
    title: 'Kubernetes',
    description:
      'Explore workloads, read pod logs, and request controlled container terminals.',
  },
  'access-requests': {
    title: 'Access requests',
    description:
      'Request time-bound privileges and review Production approvals.',
  },
  users: {
    title: 'Users',
    description: 'Invite identities and control local dashboard access.',
  },
  roles: {
    title: 'Roles and assignments',
    description:
      'Define roles for the selected environment and assign them to specific users.',
  },
  environments: {
    title: 'Environments',
    description:
      'Register projects and assign a dedicated or impersonated service account per tab.',
  },
  audit: {
    title: 'Audit trail',
    description:
      'Review correlated administrative and resource operation events.',
  },
};

const PAGE_PERMISSION: Partial<Record<DevOpsPageKind, AuthPermission>> = {
  storage: 'storage.bucket.list',
  'ip-whitelist': 'ip-whitelist.view',
  kubernetes: 'k8s.workload.view',
};

function formatDate(value?: string) {
  return value ? new Date(value).toLocaleString() : '—';
}

function errorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : 'The simulated action failed.';
}

export function DevOpsWorkspacePage({
  kind,
  admin = false,
}: {
  kind: DevOpsPageKind;
  admin?: boolean;
}) {
  const state = useDevOpsState();
  const databaseEnvironments = usesDatabaseEnvironments();
  const storedEnvironments = useDatabaseEnvironments(databaseEnvironments);
  const permissionState = useMemo(() => {
    if (!databaseEnvironments) return state;
    return alignRoleAssignments(
      stateWithEnvironments(state, storedEnvironments.environments),
      storedEnvironments.environments,
    );
  }, [databaseEnvironments, state, storedEnvironments.environments]);
  const { user } = useAuth();
  const router = useRouter();
  const actor = state.users.find(
    (candidate) => candidate.email.toLowerCase() === user?.email.toLowerCase(),
  );
  const assignedEnvironmentIds = actor
    ? getAssignedEnvironmentIds(permissionState, actor.id)
    : [];
  const sourceEnvironments = databaseEnvironments
    ? storedEnvironments.environments
    : state.environments;
  const availableEnvironments = admin
    ? sourceEnvironments
    : sourceEnvironments.filter((item) =>
        assignedEnvironmentIds.includes(item.id),
      );
  const [environmentId, setEnvironmentId] = useState(
    () => availableEnvironments[0]?.id ?? 'env-qa',
  );
  const environment =
    availableEnvironments.find((candidate) => candidate.id === environmentId) ??
    availableEnvironments[0] ??
    state.environments[0];
  const requiredPermission = PAGE_PERMISSION[kind];
  const canOpenPage =
    admin ||
    !requiredPermission ||
    Boolean(
      actor &&
      hasAssignedPermission(permissionState, actor.id, requiredPermission),
    );
  const canUseEnvironment =
    admin ||
    !requiredPermission ||
    Boolean(
      actor &&
      environment &&
      authorize(permissionState, actor.id, requiredPermission, {
        environmentId: environment.id,
        projectId: environment.projectId,
      }).allowed,
    );

  useEffect(() => {
    if (admin || availableEnvironments.length === 0) return;
    if (!availableEnvironments.some((item) => item.id === environmentId)) {
      const next = availableEnvironments[0]?.id;
      if (next) setEnvironmentId(next);
    }
  }, [admin, availableEnvironments, environmentId]);

  useEffect(() => {
    if (!databaseEnvironments || storedEnvironments.environments.length === 0) {
      return;
    }
    devOpsRepository.ensureSystemRoles(storedEnvironments.environments);
  }, [databaseEnvironments, storedEnvironments.environments]);

  useEffect(() => {
    if (!admin || !databaseEnvironments) return;
    const grants = collectAccessGrants(permissionState);
    void fetch('/api/access-grants', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ grants }),
    });
  }, [admin, databaseEnvironments, permissionState]);

  useEffect(() => {
    if (databaseEnvironments && storedEnvironments.loading) return;
    if (!canOpenPage) router.replace('/unauthorized');
  }, [canOpenPage, databaseEnvironments, router, storedEnvironments.loading]);

  if (databaseEnvironments && storedEnvironments.loading) return null;
  if (!canOpenPage) return null;
  if (!environment && kind !== 'environments') {
    return (
      <PageLayout>
        <PageHeader
          title={PAGE_COPY[kind].title}
          subtitle={
            storedEnvironments.error ??
            'No environments are saved in the database yet.'
          }
        />
      </PageLayout>
    );
  }

  const copy = PAGE_COPY[kind];
  const showEnvironment = !['users', 'audit'].includes(kind);
  const actorId = actor?.id ?? '';

  return (
    <PageLayout>
      <PageHeader
        title={copy.title}
        subtitle={copy.description}
        actions={
          showEnvironment && environment && availableEnvironments.length ? (
            <EnvironmentSelector
              environments={availableEnvironments}
              value={environment.id}
              onValueChange={setEnvironmentId}
            />
          ) : undefined
        }
      />
      <RuntimeBanner />
      {showEnvironment && environment ? (
        <ProductionNotice visible={environment.tier === 'production'} />
      ) : null}
      {!admin && showEnvironment && availableEnvironments.length === 0 ? (
        <AccessDenied description="No environment roles are assigned to your account. Request access or ask an administrator to assign a role." />
      ) : null}
      {kind === 'overview' && environment ? (
        <Overview
          state={permissionState}
          environment={environment}
          actorId={actorId}
          admin={admin}
        />
      ) : null}
      {kind === 'storage' && environment ? (
        canUseEnvironment ? (
          <StorageExplorer
            state={permissionState}
            environment={environment}
            actorId={actorId}
          />
        ) : (
          <AccessDenied description="Your assigned roles do not include Cloud Storage in this environment." />
        )
      ) : null}
      {kind === 'ip-whitelist' && environment ? (
        canUseEnvironment ? (
          <IpWhitelistView
            environment={environment}
            actorId={actorId}
            admin={admin}
          />
        ) : (
          <AccessDenied description="Your assigned roles do not include IP whitelist in this environment." />
        )
      ) : null}
      {kind === 'kubernetes' && environment ? (
        canUseEnvironment ? (
          <KubernetesView
            state={permissionState}
            environment={environment}
            actorId={actorId}
          />
        ) : (
          <AccessDenied description="Your assigned roles do not include Kubernetes in this environment." />
        )
      ) : null}
      {kind === 'access-requests' && environment ? (
        <AccessRequestsView
          state={state}
          environment={environment}
          actorId={actorId}
          admin={admin}
        />
      ) : null}
      {kind === 'users' ? (
        <UsersView
          state={permissionState}
          environments={sourceEnvironments}
          actorId={actorId}
        />
      ) : null}
      {kind === 'roles' && environment ? (
        <RolesManager environment={environment} actorId={actorId} />
      ) : null}
      {kind === 'environments' ? (
        <EnvironmentConfigView
          state={state}
          actorId={actorId}
          environments={
            databaseEnvironments ? storedEnvironments.environments : undefined
          }
          onSaved={
            databaseEnvironments
              ? () => void storedEnvironments.reload()
              : undefined
          }
        />
      ) : null}
      {kind === 'audit' ? <AuditView state={state} /> : null}
    </PageLayout>
  );
}

type State = ReturnType<typeof useDevOpsState>;

function Overview({
  state,
  environment,
  actorId,
  admin,
}: {
  state: State;
  environment: Environment;
  actorId: string;
  admin: boolean;
}) {
  const listed = state.ipWhitelists.filter(
    (item) => item.environmentId === environment.id && item.status === 'active',
  );
  const clusters = state.clusters.filter(
    (item) => item.environmentId === environment.id,
  );
  const pending = state.accessRequests.filter(
    (item) =>
      item.environmentId === environment.id && item.status === 'pending',
  );
  const recent = state.auditEvents.slice(-5).reverse();

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Environment"
          value={environment.name}
          detail={environment.projectId}
          icon={<Cloud className="size-5" />}
        />
        {admin ||
        hasAssignedPermission(
          state,
          actorId,
          'storage.bucket.list',
          environment.id,
        ) ? (
          <StatCard
            label="Storage buckets"
            value={
              state.buckets.filter(
                (bucket) => bucket.environmentId === environment.id,
              ).length
            }
            detail="Uniform access enforced"
            icon={<Database className="size-5" />}
          />
        ) : null}
        {admin ||
        hasAssignedPermission(
          state,
          actorId,
          'ip-whitelist.view',
          environment.id,
        ) ? (
          <StatCard
            label="Whitelisted IPs"
            value={listed.length}
            detail={`${state.vpcs.filter((vpc) => vpc.environmentId === environment.id).length} VPCs`}
            icon={<ShieldPlus className="size-5" />}
          />
        ) : null}
        <StatCard
          label="Pending approvals"
          value={pending.length}
          detail={`${clusters.length} cluster connected`}
          icon={<KeyRound className="size-5" />}
        />
      </div>
      <div className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Capability health</CardTitle>
            <CardDescription>
              Dedicated or impersonated service accounts per tab
            </CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2">
            {Object.entries(environment.connections)
              .filter(([capability]) => {
                if (admin) return true;
                if (capability === 'storage')
                  return hasAssignedPermission(
                    state,
                    actorId,
                    'storage.bucket.list',
                    environment.id,
                  );
                if (capability === 'ip-whitelist')
                  return hasAssignedPermission(
                    state,
                    actorId,
                    'ip-whitelist.view',
                    environment.id,
                  );
                if (capability === 'kubernetes')
                  return hasAssignedPermission(
                    state,
                    actorId,
                    'k8s.workload.view',
                    environment.id,
                  );
                if (capability === 'terminal')
                  return hasAssignedPermission(
                    state,
                    actorId,
                    'k8s.pod.exec',
                    environment.id,
                  );
                return false;
              })
              .map(([capability, connection]) => (
                <div
                  key={capability}
                  className="rounded-md border bg-muted/20 p-3"
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="font-medium capitalize">
                      {capability.replaceAll('-', ' ')}
                    </span>
                    <StatusBadge status={connection?.status ?? 'unverified'} />
                  </div>
                  <p className="truncate text-xs text-muted-foreground">
                    {connection
                      ? formatCapabilityIdentity(connection)
                      : 'Not configured'}
                  </p>
                </div>
              ))}
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Recent activity</CardTitle>
            <CardDescription>Newest mock audit events</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {recent.length ? (
              recent.map((event) => (
                <div key={event.id} className="flex items-start gap-3 text-sm">
                  <Activity className="mt-0.5 size-4 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{event.action}</p>
                    <p className="text-xs text-muted-foreground">
                      {formatDate(event.timestamp)}
                    </p>
                  </div>
                  <StatusBadge status={event.result} />
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">
                Run a simulated operation to create an event.
              </p>
            )}
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                void devOpsRepository
                  .reset(actorId)
                  .then(() => toast.success('Demo data reset'));
              }}
            >
              <RotateCcw className="size-4" />
              Reset demo
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function KubernetesView({
  state,
  environment,
  actorId,
}: {
  state: State;
  environment: Environment;
  actorId: string;
}) {
  const live = usesGcpServiceAccounts();
  const [liveClusters, setLiveClusters] = useState<KubernetesCluster[]>([]);
  const [liveError, setLiveError] = useState<string>();
  const [clusterId, setClusterId] = useState<string>();
  const clusters = live
    ? liveClusters
    : state.clusters.filter(
        (candidate) => candidate.environmentId === environment.id,
      );
  const cluster =
    clusters.find((candidate) => candidate.id === clusterId) ?? clusters[0];
  const namespaces = live
    ? []
    : state.namespaces.filter(
        (candidate) => candidate.clusterId === cluster?.id,
      );
  const [namespaceId, setNamespaceId] = useState<string>();
  const namespace =
    namespaces.find((candidate) => candidate.id === namespaceId) ??
    namespaces[0];
  const workloads = state.workloads.filter(
    (candidate) => candidate.namespaceId === namespace?.id,
  );
  const workloadIds = new Set(workloads.map((workload) => workload.id));
  const pods = state.pods.filter((pod) => workloadIds.has(pod.workloadId));
  const [selectedPodId, setSelectedPodId] = useState<string>();
  const pod =
    pods.find((candidate) => candidate.id === selectedPodId) ?? pods[0];
  const logs = state.logs.filter((log) => log.podId === pod?.id);
  const [justification, setJustification] = useState('');
  const [terminal, setTerminal] = useState<{
    id: string;
    output: string[];
  }>();
  const [command, setCommand] = useState('');
  const canReadLogs = hasAssignedPermission(
    state,
    actorId,
    'k8s.pod.logs',
    environment.id,
  );
  const canExec = hasAssignedPermission(
    state,
    actorId,
    'k8s.pod.exec',
    environment.id,
  );

  useEffect(() => {
    if (!live) return;
    const controller = new AbortController();
    const params = liveResourceQuery(environment.id);
    void fetch(`/api/gcp/clusters?${params}`, {
      credentials: 'same-origin',
      signal: controller.signal,
    })
      .then((response) =>
        readLiveJson<{
          clusters: Array<{
            name: string;
            location: string;
            version: string;
            status: KubernetesCluster['status'];
          }>;
        }>(response),
      )
      .then((payload) => {
        setLiveError(undefined);
        setLiveClusters(
          payload.clusters.map((item) => ({
            id: `${item.location}/${item.name}`,
            environmentId: environment.id,
            name: item.name,
            location: item.location,
            version: item.version,
            status: item.status,
          })),
        );
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError')
          return;
        setLiveClusters([]);
        setLiveError(
          error instanceof Error ? error.message : 'Could not list clusters',
        );
      });
    return () => controller.abort();
  }, [
    environment.connections.kubernetes,
    environment.id,
    environment.projectId,
    live,
  ]);

  const openTerminal = async () => {
    if (!cluster || !namespace || !pod) return;
    if (namespace.name === 'kube-system' || pod.privileged || pod.hostNetwork) {
      toast.error('Protected or unsafe pod denied');
      return;
    }
    if (justification.trim().length < 10) {
      toast.error('Provide a meaningful justification');
      return;
    }
    try {
      const container = pod.containers[0];
      if (!container) return;
      const created = await devOpsRepository.createTerminalSession({
        userId: actorId,
        environmentId: environment.id,
        target: {
          cluster: cluster.name,
          namespace: namespace.name,
          pod: pod.name,
          container,
        },
        justification,
      });
      await devOpsRepository.consumeTerminalToken(created.token);
      setTerminal({
        id: created.session.id,
        output: [
          `Connected to ${namespace.name}/${pod.name} (${container})`,
          'SIMULATION ONLY — no Kubernetes exec connection exists.',
          '$ ',
        ],
      });
      toast.success('One-time terminal token consumed');
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const submitCommand = (event: FormEvent) => {
    event.preventDefault();
    if (!command.trim() || !terminal) return;
    const canned =
      command.trim() === 'whoami'
        ? 'app'
        : command.trim() === 'pwd'
          ? '/workspace'
          : command.trim() === 'ls'
            ? 'app  config  tmp'
            : `mock-shell: ${command}: simulated output only`;
    setTerminal({
      ...terminal,
      output: [...terminal.output, `$ ${command}`, canned],
    });
    setCommand('');
  };

  const revoke = async () => {
    if (!terminal) return;
    await devOpsRepository.revokeTerminalSession(actorId, terminal.id);
    setTerminal(undefined);
    toast.success('Terminal session revoked');
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>{cluster?.name ?? 'No cluster'}</CardTitle>
            <CardDescription>
              {cluster?.location} · Kubernetes {cluster?.version}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {liveError ? (
              <p className="text-sm text-destructive">{liveError}</p>
            ) : null}
            {live && clusters.length > 1 ? (
              <Select value={cluster?.id} onValueChange={setClusterId}>
                <SelectTrigger aria-label="Cluster">
                  <SelectValue placeholder="Cluster" />
                </SelectTrigger>
                <SelectContent>
                  {clusters.map((item) => (
                    <SelectItem key={item.id} value={item.id}>
                      {item.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
            {live && !clusters.length && !liveError ? (
              <p className="text-sm text-muted-foreground">
                No GKE clusters in this project.
              </p>
            ) : null}
            <Select value={namespace?.id} onValueChange={setNamespaceId}>
              <SelectTrigger>
                <SelectValue placeholder="Namespace" />
              </SelectTrigger>
              <SelectContent>
                {namespaces.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {workloads.map((workload) => (
              <div key={workload.id} className="rounded-md border p-3">
                <div className="flex items-center justify-between">
                  <span className="font-medium">{workload.name}</span>
                  <Badge variant="outline">{workload.kind}</Badge>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {workload.readyReplicas}/{workload.desiredReplicas} ready
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Pods and containers</CardTitle>
            <CardDescription>
              {live
                ? 'Workloads, pods, and logs stay empty until a cluster API is connected.'
                : 'Select a pod to inspect logs and terminal policy.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {pods.map((item) => (
              <button
                type="button"
                key={item.id}
                onClick={() => setSelectedPodId(item.id)}
                className="flex w-full flex-col gap-2 rounded-md border p-3 text-left hover:bg-muted/50 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="font-medium">{item.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {item.nodeName} · {item.containers.join(', ')}
                  </p>
                </div>
                <div className="flex gap-2">
                  <StatusBadge status={item.phase} />
                  <Badge
                    variant={
                      item.labels['access.company.io/terminal-enabled'] ===
                      'true'
                        ? 'successOutline'
                        : 'destructiveOutline'
                    }
                  >
                    terminal{' '}
                    {item.labels['access.company.io/terminal-enabled'] ===
                    'true'
                      ? 'enabled'
                      : 'denied'}
                  </Badge>
                </div>
              </button>
            ))}
          </CardContent>
        </Card>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Pod logs</CardTitle>
            <CardDescription>{pod?.name}</CardDescription>
          </CardHeader>
          <CardContent>
            {canReadLogs ? (
              <div className="min-h-48 rounded-md bg-slate-950 p-4 font-mono text-xs text-slate-100">
                {logs.map((log) => (
                  <p key={log.id}>
                    <span className="text-slate-500">{log.timestamp}</span>{' '}
                    <span className="text-emerald-400">{log.level}</span>{' '}
                    {log.message}
                  </p>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                Your role does not include pod log access in this environment.
              </p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <TerminalSquare className="size-5" />
              Controlled terminal
            </CardTitle>
            <CardDescription>
              One-time token, scoped target, and revocation controls
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {!canExec ? (
              <p className="text-sm text-muted-foreground">
                Your role does not include container terminal access in this
                environment.
              </p>
            ) : terminal ? (
              <>
                <div className="h-48 overflow-auto rounded-md bg-slate-950 p-4 font-mono text-xs text-slate-100">
                  {terminal.output.map((line, index) => (
                    <p key={`${line}-${index}`}>{line}</p>
                  ))}
                </div>
                <form onSubmit={submitCommand} className="flex gap-2">
                  <Input
                    value={command}
                    onChange={(event) => setCommand(event.target.value)}
                    placeholder="Try whoami, pwd, or ls"
                    className="font-mono"
                  />
                  <Button type="submit">Send</Button>
                  <Button type="button" variant="destructive" onClick={revoke}>
                    Revoke
                  </Button>
                </form>
              </>
            ) : (
              <>
                <Textarea
                  value={justification}
                  onChange={(event) => setJustification(event.target.value)}
                  placeholder="Why do you need terminal access?"
                />
                <SecurityCallout>
                  Privileged, host-networked, protected, or unlabeled pods are
                  denied before token creation.
                </SecurityCallout>
                <Button onClick={() => void openTerminal()} disabled={!pod}>
                  <TerminalSquare className="size-4" />
                  Open simulated terminal
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function AccessRequestsView({
  state,
  environment,
  actorId,
  admin,
}: {
  state: State;
  environment: Environment;
  actorId: string;
  admin: boolean;
}) {
  const [permission, setPermission] =
    useState<DevOpsPermission>('k8s.pod.exec');
  const [justification, setJustification] = useState('');
  const requests = admin
    ? state.accessRequests
    : state.accessRequests.filter((request) => request.userId === actorId);

  const request = async (event: FormEvent) => {
    event.preventDefault();
    if (justification.trim().length < 10) {
      toast.error('Provide at least 10 characters of justification');
      return;
    }
    await devOpsRepository.requestAccess(actorId, {
      environmentId: environment.id,
      permission,
      justification,
      scope: { projectId: environment.projectId },
      expiresAt: new Date(Date.now() + 60 * 60_000).toISOString(),
    });
    setJustification('');
    toast.success('Access request submitted');
  };

  const review = async (id: string, decision: 'approved' | 'denied') => {
    try {
      await devOpsRepository.reviewAccessRequest(
        actorId,
        id,
        decision,
        'Reviewed in interactive MVP',
      );
      toast.success(`Request ${decision}`);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const revoke = async (id: string) => {
    try {
      await devOpsRepository.revokeAccessRequest(actorId, id);
      toast.success(admin ? 'Access revoked' : 'Request cancelled');
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card>
        <CardHeader>
          <CardTitle>New request</CardTitle>
          <CardDescription>
            Privileges expire automatically after one hour.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={request} className="space-y-3">
            <Select
              value={permission}
              onValueChange={(value) =>
                setPermission(value as DevOpsPermission)
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {DEVOPS_PERMISSIONS.filter(
                  (item) => !item.startsWith('admin.'),
                ).map((item) => (
                  <SelectItem key={item} value={item}>
                    {item}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Textarea
              value={justification}
              onChange={(event) => setJustification(event.target.value)}
              placeholder="Business justification"
            />
            <ScopeSummary values={[environment.projectId, environment.name]} />
            <Button type="submit" className="w-full">
              Submit request
            </Button>
          </form>
        </CardContent>
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader>
          <CardTitle>{admin ? 'Approval queue' : 'My requests'}</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Capability</TableHead>
                <TableHead>User</TableHead>
                <TableHead>Expires</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {requests.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="font-medium">
                    {item.permission}
                  </TableCell>
                  <TableCell>
                    {state.users.find((user) => user.id === item.userId)
                      ?.displayName ?? item.userId}
                  </TableCell>
                  <TableCell>{formatDate(item.expiresAt)}</TableCell>
                  <TableCell>
                    <StatusBadge status={item.status} />
                  </TableCell>
                  <TableCell>
                    <div className="flex gap-1">
                      {admin && item.status === 'pending' ? (
                        <>
                          <Button
                            size="sm"
                            onClick={() => void review(item.id, 'approved')}
                          >
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void review(item.id, 'denied')}
                          >
                            Deny
                          </Button>
                        </>
                      ) : null}
                      {['pending', 'approved'].includes(item.status) ? (
                        <Button
                          size="sm"
                          variant="destructive"
                          onClick={() => void revoke(item.id)}
                        >
                          {admin ? 'Revoke' : 'Cancel'}
                        </Button>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {!requests.length ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              No access requests yet.
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

function UsersView({
  state,
  environments,
  actorId,
}: {
  state: State;
  environments: Environment[];
  actorId: string;
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [assignUserId, setAssignUserId] = useState<string>();
  const [roleId, setRoleId] = useState('');
  const [environmentId, setEnvironmentId] = useState(environments[0]?.id ?? '');

  const assignUser = state.users.find((item) => item.id === assignUserId);

  const invite = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await devOpsRepository.inviteUser(actorId, {
        displayName: name,
        email,
      });
      setName('');
      setEmail('');
      toast.success('Invitation created');
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const assignRole = async (event: FormEvent) => {
    event.preventDefault();
    if (!assignUserId || !roleId || !environmentId) return;
    const environment = environments.find((item) => item.id === environmentId);
    const role = state.roles.find(
      (item) => item.id === roleId && item.environmentId === environmentId,
    );
    try {
      await devOpsRepository.saveAssignment(actorId, {
        userId: assignUserId,
        roleId,
        environmentId,
        scope: environment ? { projectId: environment.projectId } : {},
        validFrom: new Date().toISOString(),
        expiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
        status: 'active',
      });
      toast.success(
        `${role?.name ?? 'Role'} assigned in ${environment?.name ?? 'environment'}`,
      );
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Invite identity</CardTitle>
          <CardDescription>
            Creates a local profile only; passwords are never stored.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={invite}
            className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]"
          >
            <Input
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Display name"
            />
            <Input
              required
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="name@company.com"
            />
            <Button type="submit">
              <Plus className="size-4" />
              Invite
            </Button>
          </form>
        </CardContent>
      </Card>
      <Card>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead>Roles</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Action</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {state.users.map((item) => {
                const assignments = state.assignments.filter(
                  (assignment) =>
                    assignment.userId === item.id &&
                    assignment.status === 'active',
                );
                return (
                  <TableRow key={item.id}>
                    <TableCell>
                      <p className="font-medium">{item.displayName}</p>
                      <p className="text-xs text-muted-foreground">
                        {item.email}
                      </p>
                    </TableCell>
                    <TableCell>
                      <div className="flex max-w-md flex-wrap gap-1.5">
                        {assignments.length ? (
                          assignments.map((assignment) => {
                            const role = state.roles.find(
                              (candidate) => candidate.id === assignment.roleId,
                            );
                            const environment = environments.find(
                              (candidate) =>
                                candidate.id === assignment.environmentId,
                            );
                            return (
                              <Badge
                                key={assignment.id}
                                variant="outline"
                                className="font-normal"
                              >
                                {role?.name ?? assignment.roleId}
                                {environment ? ` · ${environment.name}` : ''}
                              </Badge>
                            );
                          })
                        ) : (
                          <span className="text-xs text-muted-foreground">
                            No assignments
                          </span>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={item.status} />
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            const nextEnvironmentId = environments[0]?.id ?? '';
                            setAssignUserId(item.id);
                            setEnvironmentId(nextEnvironmentId);
                            setRoleId(
                              state.roles.find(
                                (role) =>
                                  role.environmentId === nextEnvironmentId,
                              )?.id ?? '',
                            );
                          }}
                        >
                          Assign role
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={item.id === actorId}
                          onClick={() =>
                            void devOpsRepository
                              .setUserStatus(
                                actorId,
                                item.id,
                                item.status === 'suspended'
                                  ? 'active'
                                  : 'suspended',
                              )
                              .then(() => toast.success('User status updated'))
                          }
                        >
                          {item.status === 'suspended' ? 'Activate' : 'Suspend'}
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <Dialog
        open={Boolean(assignUser)}
        onOpenChange={(open) => {
          if (!open) setAssignUserId(undefined);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Assign a role</DialogTitle>
            <DialogDescription>
              {assignUser
                ? `Grant ${assignUser.displayName} a role that exists in the selected environment. Assignments expire after 30 days.`
                : ''}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={assignRole} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="assign-environment">Environment</Label>
              <Select
                value={environmentId}
                onValueChange={(value) => {
                  setEnvironmentId(value);
                  setRoleId(
                    state.roles.find((role) => role.environmentId === value)
                      ?.id ?? '',
                  );
                }}
              >
                <SelectTrigger id="assign-environment">
                  <SelectValue placeholder="Select an environment" />
                </SelectTrigger>
                <SelectContent>
                  {environments.map((environment) => (
                    <SelectItem key={environment.id} value={environment.id}>
                      {environment.name} · {environment.projectId}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="assign-role">Role in this environment</Label>
              <Select value={roleId} onValueChange={setRoleId}>
                <SelectTrigger id="assign-role">
                  <SelectValue placeholder="Select a role" />
                </SelectTrigger>
                <SelectContent>
                  {state.roles
                    .filter((role) => role.environmentId === environmentId)
                    .map((role) => (
                      <SelectItem key={role.id} value={role.id}>
                        {role.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
            </div>
            {assignUser ? (
              <div className="space-y-2">
                <p className="text-sm font-medium">Current assignments</p>
                <div className="space-y-2">
                  {state.assignments
                    .filter(
                      (assignment) =>
                        assignment.userId === assignUser.id &&
                        assignment.status === 'active',
                    )
                    .map((assignment) => {
                      const role = state.roles.find(
                        (candidate) => candidate.id === assignment.roleId,
                      );
                      const environment =
                        environments.find(
                          (candidate) =>
                            candidate.id === assignment.environmentId,
                        ) ??
                        state.environments.find(
                          (candidate) =>
                            candidate.id === assignment.environmentId,
                        );
                      return (
                        <div
                          key={assignment.id}
                          className="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm"
                        >
                          <span>
                            {role?.name ?? assignment.roleId} ·{' '}
                            {environment?.name ?? assignment.environmentId}
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            onClick={() =>
                              void devOpsRepository
                                .revokeAssignment(actorId, assignment.id)
                                .then(() => toast.success('Assignment revoked'))
                                .catch((error: unknown) =>
                                  toast.error(errorMessage(error)),
                                )
                            }
                          >
                            Revoke
                          </Button>
                        </div>
                      );
                    })}
                </div>
              </div>
            ) : null}
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAssignUserId(undefined)}
              >
                Cancel
              </Button>
              <Button type="submit">Assign role</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function AuditView({ state }: { state: State }) {
  const [query, setQuery] = useState('');
  const events = useMemo(
    () =>
      [...state.auditEvents]
        .reverse()
        .filter((event) =>
          `${event.action} ${event.actorId} ${event.targetId} ${event.correlationId}`
            .toLowerCase()
            .includes(query.toLowerCase()),
        ),
    [query, state.auditEvents],
  );

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>Application events</CardTitle>
            <CardDescription>
              Metadata excludes credentials and sensitive object content.
            </CardDescription>
          </div>
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter action, actor, target, correlation"
            className="sm:w-80"
          />
        </div>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Time</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Actor</TableHead>
              <TableHead>Target</TableHead>
              <TableHead>Result</TableHead>
              <TableHead>Correlation</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {events.map((event) => (
              <TableRow key={event.id}>
                <TableCell>{formatDate(event.timestamp)}</TableCell>
                <TableCell className="font-medium">{event.action}</TableCell>
                <TableCell>
                  {state.users.find((user) => user.id === event.actorId)
                    ?.displayName ?? event.actorId}
                </TableCell>
                <TableCell>
                  {event.targetType}:{event.targetId}
                </TableCell>
                <TableCell>
                  <StatusBadge status={event.result} />
                </TableCell>
                <TableCell className="max-w-40 truncate font-mono text-xs">
                  {event.correlationId}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {!events.length ? (
          <div className="flex flex-col items-center gap-2 py-12 text-muted-foreground">
            <FileText className="size-8" />
            <p className="text-sm">No matching audit events.</p>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
