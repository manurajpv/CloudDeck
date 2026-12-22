'use client';

import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { siteConfig } from '@/features/site/config';
import {
  Check,
  Cloud,
  KeyRound,
  ScrollText,
  ShieldPlus,
  ShieldCheck,
  TerminalSquare,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';

const capabilities: readonly {
  icon: LucideIcon;
  title: string;
  description: string;
  points: readonly string[];
}[] = [
  {
    icon: Cloud,
    title: 'Storage without overreach',
    description:
      'Browse buckets and object metadata in the environments you are assigned.',
    points: [
      'List only the projects and buckets in your scope',
      'Keep download permission separate from metadata views',
      'Record every privileged read in the audit trail',
    ],
  },
  {
    icon: ShieldPlus,
    title: 'IP whitelist',
    description:
      'Allow your public IP through the VPCs assigned to an environment.',
    points: [
      'Operators request whitelist for their current address',
      'Administrators choose which VPC receives the allow',
      'Every change is recorded in the audit trail',
    ],
  },
  {
    icon: TerminalSquare,
    title: 'Kubernetes, logs, and terminals',
    description:
      'See workloads, read logs, and open a short-lived container terminal when policy allows.',
    points: [
      'Namespace and label scopes for every cluster',
      'Deny privileged and platform namespaces by default',
      'One-time session tokens with idle timeout and revoke',
    ],
  },
  {
    icon: ShieldCheck,
    title: 'Roles that match the job',
    description:
      'Give developers and operators explicit capabilities instead of broad cloud IAM roles.',
    points: [
      'Assignments expire, suspend, and revoke independently',
      'Production can require justification and approval',
      'Administrators stay separate from production approvers',
    ],
  },
  {
    icon: KeyRound,
    title: 'Time-bound access',
    description:
      'Request time-bound privileges only when a change or incident needs them.',
    points: [
      'Ask for a capability against a specific environment',
      'Review pending Production requests from one queue',
      'Cancel or revoke access as soon as the work is done',
    ],
  },
  {
    icon: ScrollText,
    title: 'Audit that operators can trust',
    description:
      'Every administrative and resource action is correlated for later review.',
    points: [
      'Who acted, on which resource, and with which assignment',
      'Start time, result, and correlation identifiers',
      'No credentials or object contents in the event payload',
    ],
  },
];

export const LandingPage = () => {
  return (
    <div className="flex flex-col gap-16 lg:gap-20">
      <section className="mx-auto flex max-w-7xl flex-col items-center gap-6 px-4 pt-16 text-center sm:pt-20">
        <p className="rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-medium tracking-wide text-primary uppercase">
          For developers and DevOps operators
        </p>
        <h1 className="bg-gradient-to-br from-foreground to-muted-foreground bg-clip-text text-5xl font-extrabold tracking-tight text-transparent sm:text-6xl md:text-7xl">
          {siteConfig.appName}
        </h1>
        <p className="mx-auto max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-xl">
          {siteConfig.appType} Open a scoped view of storage, IP whitelist, and
          Kubernetes, then drop access when the work is done.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button asChild size="lg" className="rounded-full px-6">
            <Link href="/login">Open the dashboard</Link>
          </Button>
          <Button
            asChild
            variant="outline"
            size="lg"
            className="rounded-full px-6"
          >
            <Link href="/login">Sign in</Link>
          </Button>
        </div>
      </section>

      <section className="mx-auto grid max-w-7xl gap-4 px-4 sm:grid-cols-3">
        {[
          {
            label: 'Who it is for',
            value: 'Developers & operators',
            detail: 'Day-to-day access without standing cloud admin rights.',
          },
          {
            label: 'What you can reach',
            value: 'Storage, VMs, GKE',
            detail: 'Only the environments and resources assigned to you.',
          },
          {
            label: 'How long it lasts',
            value: 'Only when needed',
            detail: 'Expiry, revocation, and Production approvals built in.',
          },
        ].map((item) => (
          <Card key={item.label} className="p-6 text-start">
            <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
              {item.label}
            </p>
            <p className="mt-2 text-xl font-semibold">{item.value}</p>
            <p className="mt-2 text-sm text-muted-foreground">{item.detail}</p>
          </Card>
        ))}
      </section>

      <section className="mx-auto max-w-7xl space-y-6 px-4">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
            One dashboard for the work you already do
          </h2>
          <p className="mt-2 text-sm text-muted-foreground sm:text-base">
            CloudDeck is the DevOps control plane your team uses between
            tickets, deploys, and incidents — not a replacement for Terraform or
            cloud IAM.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {capabilities.map(({ icon: Icon, title, description, points }) => (
            <Card key={title} variant="glow" className="p-6">
              <div className="flex items-start gap-3.5">
                <div className="flex size-12 shrink-0 items-center justify-center rounded-full border border-primary/25 bg-gradient-to-br from-primary/20 to-primary/10 text-primary shadow-xs">
                  <Icon className="size-6" />
                </div>
                <div className="flex flex-col gap-1">
                  <h3 className="text-base font-extrabold tracking-tight">
                    {title}
                  </h3>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    {description}
                  </p>
                </div>
              </div>
              <ul className="mt-6 space-y-2.5 text-xs text-muted-foreground">
                {points.map((point) => (
                  <li key={point} className="flex items-start gap-2.5">
                    <div className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                      <Check className="size-2.5 stroke-[3]" />
                    </div>
                    <span className="leading-normal">{point}</span>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pb-16">
        <Card className="flex flex-col items-start justify-between gap-6 p-6 sm:p-8 lg:flex-row lg:items-center lg:p-10">
          <div className="max-w-xl space-y-3">
            <h2 className="text-2xl font-extrabold tracking-tight sm:text-3xl">
              Ready when the incident is
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
              Sign in, pick an environment, and work with the least privilege
              that still lets you ship. Demo accounts are on the login page.
            </p>
          </div>
          <Button asChild size="lg" className="rounded-full px-6">
            <Link href="/login">Go to login</Link>
          </Button>
        </Card>
      </section>
    </div>
  );
};
