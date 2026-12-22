'use client';

import { SecurityCallout } from '@/components/devops/dashboard-ui';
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { devOpsRepository, useDevOpsState } from '@/features/devops';
import type { Environment, VpcNetwork } from '@/features/devops';
import { usesGcpServiceAccounts } from '@/features/gcp/app-environment';
import { liveResourceQuery, readLiveJson } from '@/features/gcp/live-query';
import { Globe, ShieldPlus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { toast } from 'sonner';

const FALLBACK_IP = '203.0.113.42';

function errorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : 'The simulated action failed.';
}

function usePublicIp() {
  const [ip, setIp] = useState<string>();
  const [status, setStatus] = useState<'loading' | 'ready' | 'fallback'>(
    'loading',
  );

  useEffect(() => {
    const controller = new AbortController();
    void fetch('https://api.ipify.org?format=json', {
      signal: controller.signal,
    })
      .then(async (response) => {
        if (!response.ok) throw new Error('lookup failed');
        const payload = (await response.json()) as { ip?: string };
        if (!payload.ip) throw new Error('lookup failed');
        setIp(payload.ip);
        setStatus('ready');
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError')
          return;
        setIp(FALLBACK_IP);
        setStatus('fallback');
      });
    return () => controller.abort();
  }, []);

  return { ip, status };
}

export function IpWhitelistView({
  environment,
  actorId,
  admin,
}: {
  environment: Environment;
  actorId: string;
  admin: boolean;
}) {
  const state = useDevOpsState();
  const live = usesGcpServiceAccounts();
  const { ip, status } = usePublicIp();
  const [liveVpcs, setLiveVpcs] = useState<VpcNetwork[]>([]);
  const [liveError, setLiveError] = useState<string>();
  const vpcs = useMemo(
    () =>
      live
        ? liveVpcs
        : state.vpcs.filter((vpc) => vpc.environmentId === environment.id),
    [environment.id, live, liveVpcs, state.vpcs],
  );
  const defaultVpc = vpcs.find((vpc) => vpc.isDefault) ?? vpcs[0];
  const [selectedVpcId, setSelectedVpcId] = useState<string>();
  const selectedVpc =
    vpcs.find((vpc) => vpc.id === selectedVpcId) ?? defaultVpc;
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (!live) return;
    const controller = new AbortController();
    const params = liveResourceQuery(environment.id);
    void fetch(`/api/gcp/networks?${params}`, {
      credentials: 'same-origin',
      signal: controller.signal,
    })
      .then((response) =>
        readLiveJson<{
          networks: Array<{
            id: string;
            name: string;
            cidr: string;
            region: string;
            isDefault: boolean;
          }>;
        }>(response),
      )
      .then((payload) => {
        setLiveError(undefined);
        setLiveVpcs(
          payload.networks.map((network) => ({
            ...network,
            environmentId: environment.id,
          })),
        );
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError')
          return;
        setLiveVpcs([]);
        setLiveError(errorMessage(error));
      });
    return () => controller.abort();
  }, [environment.connections, environment.id, environment.projectId, live]);

  const entries = useMemo(() => {
    const scoped = state.ipWhitelists.filter(
      (entry) =>
        entry.environmentId === environment.id && entry.status === 'active',
    );
    if (admin) {
      return scoped.filter((entry) =>
        selectedVpc ? entry.vpcId === selectedVpc.id : true,
      );
    }
    return scoped.filter((entry) => entry.userId === actorId);
  }, [admin, actorId, environment.id, selectedVpc, state.ipWhitelists]);

  const alreadyListed = Boolean(
    ip &&
    selectedVpc &&
    state.ipWhitelists.some(
      (entry) =>
        entry.environmentId === environment.id &&
        entry.vpcId === selectedVpc.id &&
        entry.userId === actorId &&
        entry.ipAddress === ip &&
        entry.status === 'active',
    ),
  );

  const whitelist = async () => {
    if (!ip) return;
    setPending(true);
    try {
      await devOpsRepository.whitelistIp(actorId, {
        environmentId: environment.id,
        ipAddress: ip,
        vpcId: admin ? selectedVpc?.id : undefined,
      });
      toast.success(
        admin && selectedVpc
          ? `${ip} whitelisted on ${selectedVpc.name}`
          : `${ip} submitted for whitelist`,
      );
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className={`grid gap-4 ${admin ? 'lg:grid-cols-2' : ''}`}>
        {admin ? (
          <Card>
            <CardHeader>
              <CardTitle>VPCs in {environment.name}</CardTitle>
              <CardDescription>
                Choose the VPC firewall that should accept this whitelist.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {liveError ? (
                <p className="py-4 text-sm text-destructive">{liveError}</p>
              ) : null}
              {vpcs.map((vpc) => (
                <VpcOption
                  key={vpc.id}
                  vpc={vpc}
                  selected={vpc.id === selectedVpc?.id}
                  onSelect={() => setSelectedVpcId(vpc.id)}
                />
              ))}
            </CardContent>
          </Card>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle>Your public IP</CardTitle>
            <CardDescription>
              {admin
                ? 'Whitelist this address on the selected VPC.'
                : `Request whitelist of your current IP in ${environment.name}.`}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-3 rounded-md border bg-muted/20 px-4 py-3">
              <Globe className="size-5 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="font-mono text-lg font-semibold tracking-tight">
                  {ip ?? 'Detecting…'}
                </p>
                <p className="text-xs text-muted-foreground">
                  {status === 'fallback'
                    ? 'Lookup unavailable — using a documentation IPv4 for the demo.'
                    : status === 'loading'
                      ? 'Resolving your public address'
                      : alreadyListed
                        ? admin && selectedVpc
                          ? `Already allowed on ${selectedVpc.name}`
                          : 'Already whitelisted in this environment'
                        : 'Detected from this browser session'}
                </p>
              </div>
              {alreadyListed ? (
                <Badge variant="successOutline">Listed</Badge>
              ) : null}
            </div>
            <Button
              disabled={
                !ip || pending || alreadyListed || (admin && !selectedVpc)
              }
              onClick={() => void whitelist()}
            >
              <ShieldPlus className="size-4" />
              {alreadyListed ? 'Already whitelisted' : 'Whitelist this IP'}
            </Button>
            <SecurityCallout>
              {live
                ? 'VPC networks are loaded from Google Cloud. Whitelist rows are still stored in this app.'
                : 'This records a simulated firewall allow for the current public IP. No cloud APIs are called.'}
            </SecurityCallout>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>
            {admin ? 'Active entries on this VPC' : 'Your whitelist entries'}
          </CardTitle>
          <CardDescription>
            {admin
              ? selectedVpc
                ? `Addresses currently allowed on ${selectedVpc.name}`
                : 'Select a VPC to review entries'
              : 'Only your own addresses are visible'}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {entries.length ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>IP</TableHead>
                  {admin ? <TableHead>User</TableHead> : null}
                  <TableHead>VPC</TableHead>
                  <TableHead>Added</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((entry) => {
                  const vpc = state.vpcs.find(
                    (candidate) => candidate.id === entry.vpcId,
                  );
                  const owner = state.users.find(
                    (candidate) => candidate.id === entry.userId,
                  );
                  return (
                    <TableRow key={entry.id}>
                      <TableCell className="font-mono">
                        {entry.ipAddress}
                      </TableCell>
                      {admin ? (
                        <TableCell>
                          {owner?.displayName ?? entry.userId}
                        </TableCell>
                      ) : null}
                      <TableCell>{vpc?.name ?? entry.vpcId}</TableCell>
                      <TableCell>
                        {new Date(entry.createdAt).toLocaleString()}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          ) : (
            <p className="text-sm text-muted-foreground">
              No whitelist entries yet.
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function VpcOption({
  vpc,
  selected,
  onSelect,
}: {
  vpc: VpcNetwork;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`flex w-full items-start justify-between gap-3 rounded-md border px-3 py-3 text-start transition-colors ${
        selected
          ? 'border-primary bg-primary/5'
          : 'hover:border-border hover:bg-muted/30'
      }`}
    >
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{vpc.name}</span>
          {vpc.isDefault ? <Badge variant="outline">Default</Badge> : null}
        </div>
        <p className="font-mono text-xs text-muted-foreground">{vpc.cidr}</p>
        <p className="text-xs text-muted-foreground">{vpc.region}</p>
      </div>
      {selected ? <Badge variant="successOutline">Selected</Badge> : null}
    </button>
  );
}
