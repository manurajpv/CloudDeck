'use client';

import { ScopeSummary } from '@/components/devops/dashboard-ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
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
import { DEVOPS_PERMISSIONS } from '@/features/auth/rbac/permissions';
import type { DevOpsPermission } from '@/features/auth/rbac/permissions';
import {
  devOpsRepository,
  useDevOpsState,
  type Environment,
} from '@/features/devops';
import { Plus, UserPlus } from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';
import { toast } from 'sonner';

function errorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : 'The simulated action failed.';
}

export function RolesManager({
  environment,
  actorId,
}: {
  environment: Environment;
  actorId: string;
}) {
  const state = useDevOpsState();
  const [name, setName] = useState('');
  const [permission, setPermission] = useState<DevOpsPermission>(
    'storage.bucket.list',
  );
  const [assignRoleId, setAssignRoleId] = useState<string>();
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);

  const roles = useMemo(
    () => state.roles.filter((role) => role.environmentId === environment.id),
    [environment.id, state.roles],
  );
  const assignRole = roles.find((role) => role.id === assignRoleId);

  const create = async (event: FormEvent) => {
    event.preventDefault();
    try {
      await devOpsRepository.saveRole(actorId, {
        environmentId: environment.id,
        name,
        description: `Custom role for ${environment.name}`,
        permissions: [permission],
        system: false,
      });
      setName('');
      toast.success(`Role created in ${environment.name}`);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const assignUsers = async (event: FormEvent) => {
    event.preventDefault();
    if (!assignRole || selectedUserIds.length === 0) return;
    try {
      await Promise.all(
        selectedUserIds.map((userId) =>
          devOpsRepository.saveAssignment(actorId, {
            userId,
            roleId: assignRole.id,
            environmentId: environment.id,
            scope: { projectId: environment.projectId },
            validFrom: new Date().toISOString(),
            expiresAt: new Date(Date.now() + 30 * 86_400_000).toISOString(),
            status: 'active',
          }),
        ),
      );
      toast.success(
        `${assignRole.name} assigned to ${selectedUserIds.length} user${selectedUserIds.length === 1 ? '' : 's'}`,
      );
      setAssignRoleId(undefined);
      setSelectedUserIds([]);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Create a role in {environment.name}</CardTitle>
          <CardDescription>
            Roles belong to one environment and can then be assigned to specific
            users.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={create}
            className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]"
          >
            <Input
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Role name"
            />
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
                {DEVOPS_PERMISSIONS.map((item) => (
                  <SelectItem key={item} value={item}>
                    {item}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button type="submit">
              <Plus className="size-4" />
              Create role
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        {roles.map((role) => {
          const members = state.assignments.filter(
            (assignment) =>
              assignment.roleId === role.id && assignment.status === 'active',
          );
          return (
            <Card key={role.id}>
              <CardHeader>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <CardTitle>{role.name}</CardTitle>
                    <CardDescription>{role.description}</CardDescription>
                  </div>
                  <Badge variant={role.system ? 'secondary' : 'outline'}>
                    {role.system ? 'System' : 'Custom'}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <ScopeSummary values={role.permissions} />
                <div className="space-y-2">
                  <p className="text-sm font-medium">Assigned users</p>
                  {members.length ? (
                    <div className="space-y-2">
                      {members.map((assignment) => {
                        const user = state.users.find(
                          (candidate) => candidate.id === assignment.userId,
                        );
                        return (
                          <div
                            key={assignment.id}
                            className="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-medium">
                                {user?.displayName ?? assignment.userId}
                              </p>
                              <p className="truncate text-xs text-muted-foreground">
                                {user?.email}
                              </p>
                            </div>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                void devOpsRepository
                                  .revokeAssignment(actorId, assignment.id)
                                  .then(() =>
                                    toast.success('Assignment revoked'),
                                  )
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
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      No users assigned in {environment.name}.
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setAssignRoleId(role.id);
                      setSelectedUserIds([]);
                    }}
                  >
                    <UserPlus className="size-4" />
                    Assign users
                  </Button>
                  {!role.system ? (
                    <Button
                      size="sm"
                      variant="destructive"
                      onClick={() =>
                        void devOpsRepository
                          .deleteRole(actorId, role.id)
                          .then(() => toast.success('Role deleted'))
                          .catch((error: unknown) =>
                            toast.error(errorMessage(error)),
                          )
                      }
                    >
                      Delete
                    </Button>
                  ) : null}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Dialog
        open={Boolean(assignRole)}
        onOpenChange={(open) => {
          if (!open) {
            setAssignRoleId(undefined);
            setSelectedUserIds([]);
          }
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Assign {assignRole?.name}</DialogTitle>
            <DialogDescription>
              Select users who should receive this role in {environment.name}.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={assignUsers} className="space-y-4">
            <div className="max-h-72 space-y-2 overflow-y-auto">
              {state.users.map((user) => {
                const alreadyAssigned = state.assignments.some(
                  (assignment) =>
                    assignment.roleId === assignRole?.id &&
                    assignment.userId === user.id &&
                    assignment.status === 'active',
                );
                const checked = selectedUserIds.includes(user.id);
                return (
                  <Label
                    key={user.id}
                    className="flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2"
                  >
                    <Checkbox
                      checked={checked || alreadyAssigned}
                      disabled={alreadyAssigned || user.status === 'suspended'}
                      onCheckedChange={(value) => {
                        setSelectedUserIds((current) =>
                          value === true
                            ? [...current, user.id]
                            : current.filter((id) => id !== user.id),
                        );
                      }}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium">
                        {user.displayName}
                      </span>
                      <span className="block text-xs text-muted-foreground">
                        {user.email}
                        {alreadyAssigned ? ' · already assigned' : ''}
                      </span>
                    </span>
                  </Label>
                );
              })}
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setAssignRoleId(undefined)}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={selectedUserIds.length === 0}>
                Assign selected
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
