'use client';

import {
  EnvironmentBadge,
  ScopeSummary,
  SecurityCallout,
  StatusBadge,
} from '@/components/devops/dashboard-ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { persistEnvironment } from '@/features/devops/environment-client';
import {
  ENVIRONMENT_CAPABILITIES,
  ENVIRONMENT_CAPABILITY_LABELS,
  capabilityIdentityDraft,
  devOpsRepository,
  type CapabilityAuthMode,
  type CapabilityConnection,
  type DevOpsState,
  type Environment,
  type EnvironmentCapability,
} from '@/features/devops';
import {
  getAppEnvironment,
  usesGcpServiceAccounts,
  usesSimulatedGcp,
} from '@/features/gcp/app-environment';
import { Plus, RefreshCw } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { toast } from 'sonner';

function DedicatedKeyFields({
  environmentId,
  capability,
  serviceAccount,
  projectId,
  onServiceAccountChange,
}: {
  environmentId: string;
  capability: EnvironmentCapability;
  serviceAccount: string;
  projectId: string;
  onServiceAccountChange: (email: string) => void;
}) {
  const [storedEmail, setStoredEmail] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void fetch(
      `/api/gcp/credentials?environmentId=${encodeURIComponent(environmentId)}`,
      { credentials: 'same-origin' },
    )
      .then(async (response) => {
        if (!response.ok) return null;
        return (await response.json()) as {
          keys?: Array<{ capability: string; clientEmail: string }>;
        };
      })
      .then((payload) => {
        if (cancelled || !payload?.keys) return;
        const match = payload.keys.find((key) => key.capability === capability);
        setStoredEmail(match?.clientEmail ?? null);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [capability, environmentId]);

  const upload = async (file: File) => {
    const serviceAccountJson = await file.text();
    const response = await fetch('/api/gcp/credentials', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        environmentId,
        capability,
        serviceAccountJson,
      }),
    });
    const payload = (await response.json()) as {
      clientEmail?: string;
      error?: string;
    };
    if (!response.ok || !payload.clientEmail) {
      throw new Error(payload.error ?? 'Could not store the key');
    }
    setStoredEmail(payload.clientEmail);
    onServiceAccountChange(payload.clientEmail);
    await fetch('/api/gcp/credentials/session', {
      method: 'POST',
      credentials: 'same-origin',
    }).catch(() => undefined);
    toast.success('Service account key encrypted');
  };

  return (
    <div className="space-y-2">
      <Label htmlFor={`${environmentId}-${capability}-sa`}>
        Service account
      </Label>
      <Input
        id={`${environmentId}-${capability}-sa`}
        value={serviceAccount}
        onChange={(event) => onServiceAccountChange(event.target.value)}
        placeholder={`dashboard-${capability}@${projectId}.iam.gserviceaccount.com`}
      />
      <Label htmlFor={`${environmentId}-${capability}-key`}>
        Service account JSON
      </Label>
      <Input
        id={`${environmentId}-${capability}-key`}
        type="file"
        accept="application/json,.json"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (!file) return;
          void upload(file).catch((error) => toast.error(errorMessage(error)));
        }}
      />
      <p className="text-xs text-muted-foreground">
        {storedEmail
          ? `Encrypted key stored for ${storedEmail}. It is decrypted into memory when you sign in and dropped when the session ends.`
          : 'Upload the GCP JSON key. Only the encrypted copy is stored.'}
      </p>
    </div>
  );
}

function errorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : 'The simulated action failed.';
}

export function EnvironmentConfigView({
  state,
  actorId,
  environments,
  onSaved,
}: {
  state: DevOpsState;
  actorId: string;
  environments?: Environment[];
  onSaved?: () => void;
}) {
  const [name, setName] = useState('');
  const [projectId, setProjectId] = useState('');

  const add = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await persistEnvironment(actorId, {
        name,
        projectId,
        tier: 'qa',
        regions: ['us-central1'],
        zones: ['us-central1-a'],
        connections: {},
        productionApprovalRequired: false,
        status: 'degraded',
      });
      setName('');
      setProjectId('');
      onSaved?.();
      toast.success('Environment registered');
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const projectEnvironment = getAppEnvironment();

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle>Project environment</CardTitle>
              <CardDescription>
                Demo keeps the current in-browser simulation. Staging and
                production call GCP with the service accounts below.
              </CardDescription>
            </div>
            <Badge
              variant={
                projectEnvironment === 'production'
                  ? 'destructiveOutline'
                  : projectEnvironment === 'staging'
                    ? 'warningOutline'
                    : 'successOutline'
              }
              className="capitalize"
            >
              {projectEnvironment}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Set <code>NEXT_PUBLIC_APP_ENV</code> to <code>demo</code>,{' '}
            <code>staging</code>, or <code>production</code>.
            {usesSimulatedGcp()
              ? ' This deployment is demo: capability checks stay simulated.'
              : ' This deployment uses the runtime service account, then impersonates each tab identity when needed.'}
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Register environment</CardTitle>
          <CardDescription>
            Each tab can use its own service account, or a caller account that
            impersonates a capability-specific identity.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={add}
            className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]"
          >
            <Input
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Environment name"
            />
            <Input
              required
              value={projectId}
              onChange={(event) => setProjectId(event.target.value)}
              placeholder="GCP project ID"
            />
            <Button type="submit">
              <Plus className="size-4" />
              Register
            </Button>
          </form>
        </CardContent>
      </Card>
      {(environments ?? state.environments).map((environment) => (
        <EnvironmentIdentityCard
          key={environment.id}
          environment={environment}
          actorId={actorId}
          onSaved={onSaved}
        />
      ))}
    </div>
  );
}

function EnvironmentIdentityCard({
  environment,
  actorId,
  onSaved,
}: {
  environment: Environment;
  actorId: string;
  onSaved?: () => void;
}) {
  const [caller, setCaller] = useState(
    environment.defaultImpersonatorServiceAccount ?? '',
  );
  const [draft, setDraft] = useState(() =>
    capabilityIdentityDraft(environment),
  );

  useEffect(() => {
    setCaller(environment.defaultImpersonatorServiceAccount ?? '');
    setDraft(capabilityIdentityDraft(environment));
  }, [environment]);

  const updateCapability = (
    capability: EnvironmentCapability,
    patch: Partial<CapabilityConnection>,
  ) => {
    setDraft((current) => ({
      ...current,
      [capability]: { ...current[capability], ...patch },
    }));
  };

  const save = async () => {
    try {
      await persistEnvironment(actorId, {
        ...environment,
        defaultImpersonatorServiceAccount: caller.trim() || undefined,
        connections: draft,
      });
      onSaved?.();
      toast.success('Service account identities saved');
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const validate = async () => {
    const checkedAt = new Date().toISOString();
    let nextConnections = Object.fromEntries(
      ENVIRONMENT_CAPABILITIES.map((capability) => [
        capability,
        {
          ...draft[capability],
          status:
            usesSimulatedGcp() &&
            capability === 'terminal' &&
            draft[capability].status === 'unverified'
              ? 'unverified'
              : 'healthy',
          checkedAt,
        },
      ]),
    );

    if (usesGcpServiceAccounts()) {
      const response = await fetch('/api/gcp/capabilities/test', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ connections: draft }),
      });
      const payload = (await response.json()) as {
        error?: string;
        results?: Array<{
          capability: (typeof ENVIRONMENT_CAPABILITIES)[number];
          status: 'healthy' | 'degraded' | 'unverified';
        }>;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? 'Capability checks failed');
      }
      nextConnections = Object.fromEntries(
        ENVIRONMENT_CAPABILITIES.map((capability) => {
          const result = payload.results?.find(
            (item) => item.capability === capability,
          );
          return [
            capability,
            {
              ...draft[capability],
              status: result?.status ?? 'unverified',
              checkedAt,
            },
          ];
        }),
      );
    }

    await persistEnvironment(actorId, {
      ...environment,
      defaultImpersonatorServiceAccount: caller.trim() || undefined,
      connections: nextConnections,
      status: Object.values(nextConnections).some(
        (connection) => connection.status === 'degraded',
      )
        ? 'degraded'
        : 'connected',
    });
    if (usesSimulatedGcp()) {
      await devOpsRepository.recordOperation(actorId, {
        action: 'environment.validate',
        targetType: 'environment',
        targetId: environment.id,
        environmentId: environment.id,
        metadata: {
          expectedDenialsConfirmed: true,
          simulated: true,
          appEnvironment: getAppEnvironment(),
        },
      });
    }
    onSaved?.();
    toast.success(
      usesSimulatedGcp()
        ? 'Simulated capability checks completed'
        : 'GCP service account checks completed',
    );
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <CardTitle>{environment.name}</CardTitle>
            <CardDescription>{environment.projectId}</CardDescription>
          </div>
          <div className="flex items-center gap-2">
            <EnvironmentBadge tier={environment.tier} />
            <StatusBadge status={environment.status} />
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <ScopeSummary values={[...environment.regions, ...environment.zones]} />
        <SecurityCallout>
          Dedicated accounts hold tab permissions themselves. Impersonation uses
          a caller account with Token Creator on a narrower target identity.
        </SecurityCallout>
        <div className="space-y-2">
          <Label htmlFor={`${environment.id}-caller`}>
            Default caller service account
          </Label>
          <Input
            id={`${environment.id}-caller`}
            value={caller}
            onChange={(event) => {
              const next = event.target.value;
              setCaller(next);
              setDraft(
                (current) =>
                  Object.fromEntries(
                    ENVIRONMENT_CAPABILITIES.map((capability) => [
                      capability,
                      current[capability].mode === 'impersonate'
                        ? {
                            ...current[capability],
                            impersonatorServiceAccount:
                              next.trim() || undefined,
                          }
                        : current[capability],
                    ]),
                  ) as typeof current,
              );
            }}
            placeholder="clouddeck-runtime@project.iam.gserviceaccount.com"
          />
          <p className="text-xs text-muted-foreground">
            Used when a tab impersonates another service account. Leave blank to
            set a caller per tab.
          </p>
        </div>
        <div className="grid gap-3 lg:grid-cols-2">
          {ENVIRONMENT_CAPABILITIES.map((capability) => {
            const connection = draft[capability];
            return (
              <div
                key={capability}
                className="space-y-3 rounded-md border bg-muted/20 p-4"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium">
                    {ENVIRONMENT_CAPABILITY_LABELS[capability]}
                  </p>
                  <StatusBadge status={connection.status} />
                </div>
                <RadioGroup
                  value={connection.mode}
                  onValueChange={(value) => {
                    const mode = value as CapabilityAuthMode;
                    updateCapability(capability, {
                      mode,
                      impersonatorServiceAccount:
                        mode === 'impersonate'
                          ? connection.impersonatorServiceAccount ||
                            caller.trim() ||
                            undefined
                          : undefined,
                    });
                  }}
                  className="grid gap-2"
                >
                  <Label className="flex items-center gap-2 font-normal">
                    <RadioGroupItem value="dedicated" />
                    Dedicated service account
                  </Label>
                  <Label className="flex items-center gap-2 font-normal">
                    <RadioGroupItem value="impersonate" />
                    Impersonate another account
                  </Label>
                </RadioGroup>
                {connection.mode === 'dedicated' ? (
                  <DedicatedKeyFields
                    environmentId={environment.id}
                    capability={capability}
                    serviceAccount={connection.serviceAccount}
                    projectId={environment.projectId}
                    onServiceAccountChange={(serviceAccount) =>
                      updateCapability(capability, { serviceAccount })
                    }
                  />
                ) : (
                  <div className="grid gap-3">
                    <div className="space-y-2">
                      <Label htmlFor={`${environment.id}-${capability}-caller`}>
                        Caller service account
                      </Label>
                      <Input
                        id={`${environment.id}-${capability}-caller`}
                        value={connection.impersonatorServiceAccount ?? ''}
                        onChange={(event) =>
                          updateCapability(capability, {
                            impersonatorServiceAccount: event.target.value,
                          })
                        }
                        placeholder={
                          caller ||
                          `clouddeck-runtime@${environment.projectId}.iam.gserviceaccount.com`
                        }
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={`${environment.id}-${capability}-target`}>
                        Impersonate as
                      </Label>
                      <Input
                        id={`${environment.id}-${capability}-target`}
                        value={connection.serviceAccount}
                        onChange={(event) =>
                          updateCapability(capability, {
                            serviceAccount: event.target.value,
                          })
                        }
                        placeholder={`dashboard-${capability}@${environment.projectId}.iam.gserviceaccount.com`}
                      />
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button onClick={() => void save()}>Save identities</Button>
          <Button
            variant="outline"
            onClick={() =>
              void validate().catch((error) => toast.error(errorMessage(error)))
            }
          >
            <RefreshCw className="size-4" />
            Test capabilities
          </Button>
          <Button
            variant="ghost"
            onClick={() =>
              void persistEnvironment(actorId, {
                ...environment,
                defaultImpersonatorServiceAccount: caller.trim() || undefined,
                connections: draft,
                status:
                  environment.status === 'disabled' ? 'degraded' : 'disabled',
              }).then(() => {
                onSaved?.();
                toast.success('Environment status updated');
              })
            }
          >
            {environment.status === 'disabled' ? 'Enable' : 'Disable'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
