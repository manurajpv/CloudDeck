'use client';

import { Badge } from '@/components/ui/badge';
import {
  Card,
  CardContent,
  CardDescription,
  CardTitle,
} from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { Environment } from '@/features/devops';
import {
  getAppEnvironment,
  usesSimulatedGcp,
} from '@/features/gcp/app-environment';
import {
  AlertTriangle,
  Cloud,
  FlaskConical,
  ShieldOff,
  ShieldCheck,
} from 'lucide-react';
import type { ReactNode } from 'react';

export function SimulationBanner() {
  return (
    <div className="flex items-start gap-3 rounded-md border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
      <FlaskConical className="mt-0.5 size-4 shrink-0 text-warning" />
      <div>
        <p className="font-medium">Interactive simulation</p>
        <p className="text-muted-foreground">
          Data and operations stay in this browser. No Google Cloud or
          Kubernetes resources are contacted.
        </p>
      </div>
    </div>
  );
}

export function LiveGcpBanner() {
  const environment = getAppEnvironment();
  return (
    <div className="flex items-start gap-3 rounded-md border border-primary/40 bg-primary/10 px-4 py-3 text-sm">
      <Cloud className="mt-0.5 size-4 shrink-0 text-primary" />
      <div>
        <p className="font-medium capitalize">{environment} GCP access</p>
        <p className="text-muted-foreground">
          Storage, IP whitelist, Kubernetes, and terminal calls use the service
          accounts configured for each tab.
        </p>
      </div>
    </div>
  );
}

export function RuntimeBanner() {
  return usesSimulatedGcp() ? <SimulationBanner /> : <LiveGcpBanner />;
}

export function EnvironmentSelector({
  environments,
  value,
  onValueChange,
}: {
  environments: Environment[];
  value: string;
  onValueChange: (value: string) => void;
}) {
  return (
    <Select value={value} onValueChange={onValueChange}>
      <SelectTrigger className="w-full sm:w-52" aria-label="Environment">
        <SelectValue placeholder="Choose environment" />
      </SelectTrigger>
      <SelectContent>
        {environments.map((environment) => (
          <SelectItem key={environment.id} value={environment.id}>
            {environment.name} · {environment.projectId}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function EnvironmentBadge({ tier }: { tier: Environment['tier'] }) {
  const variant =
    tier === 'production'
      ? 'destructiveOutline'
      : tier === 'staging'
        ? 'warningOutline'
        : 'successOutline';
  return <Badge variant={variant}>{tier.toUpperCase()}</Badge>;
}

export function StatusBadge({ status }: { status: string }) {
  const normalized = status.toLowerCase();
  const variant = [
    'active',
    'connected',
    'healthy',
    'running',
    'approved',
    'success',
  ].some((value) => normalized.includes(value))
    ? 'successOutline'
    : ['pending', 'invited', 'degraded', 'ready', 'stopped'].some((value) =>
          normalized.includes(value),
        )
      ? 'warningOutline'
      : ['denied', 'revoked', 'disabled', 'failed', 'failure'].some((value) =>
            normalized.includes(value),
          )
        ? 'destructiveOutline'
        : 'outline';
  return <Badge variant={variant}>{status}</Badge>;
}

export function StatCard({
  label,
  value,
  detail,
  icon,
}: {
  label: string;
  value: ReactNode;
  detail?: string;
  icon?: ReactNode;
}) {
  return (
    <Card className="overflow-hidden py-0">
      <div className="flex flex-col">
        <div className="flex items-center gap-2.5 bg-primary/10 px-6 py-4 text-primary">
          {icon ? <div className="shrink-0 [&_svg]:size-4">{icon}</div> : null}
          <span className="text-sm font-medium">{label}</span>
        </div>
        <div className="flex flex-col gap-1.5 px-6 py-4">
          <CardTitle className="text-3xl">{value}</CardTitle>
          {detail ? (
            <CardDescription className="text-xs">{detail}</CardDescription>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

export function ProductionNotice({ visible }: { visible: boolean }) {
  if (!visible) return null;
  return (
    <div className="flex items-start gap-3 rounded-md border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm">
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
      <div>
        <p className="font-medium">Production controls apply</p>
        <p className="text-muted-foreground">
          Privileged actions require an approved, unexpired access request.
        </p>
      </div>
    </div>
  );
}

export function ScopeSummary({
  values,
}: {
  values: Array<string | undefined>;
}) {
  const filtered = values.filter(Boolean);
  return (
    <div className="flex flex-wrap gap-1">
      {filtered.length ? (
        filtered.map((value) => (
          <Badge key={value} variant="outline">
            {value}
          </Badge>
        ))
      ) : (
        <span className="text-xs text-muted-foreground">All configured</span>
      )}
    </div>
  );
}

export function AccessDenied({
  title = 'You do not have access',
  description,
}: {
  title?: string;
  description: string;
}) {
  return (
    <Card>
      <CardContent className="flex items-start gap-3 py-8">
        <ShieldOff className="mt-0.5 size-5 shrink-0 text-destructive" />
        <div className="space-y-1">
          <p className="font-medium">{title}</p>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
      </CardContent>
    </Card>
  );
}

export function SecurityCallout({ children }: { children: ReactNode }) {
  return (
    <div className="flex gap-2 rounded-md border bg-muted/40 p-3 text-sm text-muted-foreground">
      <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
      <div>{children}</div>
    </div>
  );
}
