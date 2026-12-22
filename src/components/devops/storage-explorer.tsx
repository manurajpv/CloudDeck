'use client';

import { StatusBadge } from '@/components/devops/dashboard-ui';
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
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  authorize,
  devOpsRepository,
  type DevOpsState,
  type Environment,
  type StorageBucket,
  type StorageObject,
} from '@/features/devops';
import {
  listBucketEntries,
  objectFileName,
  parentPrefix,
} from '@/features/devops/storage';
import { usesGcpServiceAccounts } from '@/features/gcp/app-environment';
import { liveResourceQuery, readLiveJson } from '@/features/gcp/live-query';
import {
  ChevronRight,
  Download,
  File,
  Folder,
  FolderPlus,
  Search,
  Upload,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';

const MAX_UPLOAD_BYTES = 256 * 1024;

const listScrollClass =
  'min-h-48 max-h-[min(22rem,50dvh)] space-y-3 overflow-y-auto overscroll-y-contain pr-1 md:max-h-[min(28rem,55dvh)] xl:max-h-[calc(100dvh-18rem)]';

function formatBytes(value: number) {
  if (value < 1024) return `${value} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let size = value / 1024;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) {
    size /= 1024;
    index += 1;
  }
  return `${size.toFixed(size >= 10 ? 0 : 1)} ${units[index]}`;
}

function formatDate(value?: string) {
  return value ? new Date(value).toLocaleString() : '—';
}

function normalizeStorageClass(value: string): StorageBucket['storageClass'] {
  if (value === 'NEARLINE' || value === 'COLDLINE' || value === 'ARCHIVE') {
    return value;
  }
  return 'STANDARD';
}

function errorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : 'The simulated action failed.';
}

function downloadFailure(status: number, error?: string) {
  if (status === 403) {
    if (!error || error === 'Forbidden') return 'Permission denied';
    return error;
  }
  return error || `Download failed (${status})`;
}

function BucketListSkeleton() {
  return (
    <div className="space-y-3" aria-hidden>
      {['w-2/3', 'w-1/2', 'w-3/4', 'w-2/5', 'w-3/5', 'w-4/5'].map((width) => (
        <div key={width} className="rounded-md border p-3">
          <div className="flex items-center justify-between gap-2">
            <Skeleton className={`h-4 ${width}`} />
            <Skeleton className="h-5 w-16" />
          </div>
          <Skeleton className="mt-2 h-3 w-24" />
        </div>
      ))}
    </div>
  );
}

function FileListSkeleton() {
  const nameWidths = [
    'w-40',
    'w-28',
    'w-52',
    'w-36',
    'w-44',
    'w-32',
    'w-48',
    'w-24',
  ];
  return (
    <>
      {nameWidths.map((width) => (
        <TableRow key={width}>
          <TableCell>
            <div className="flex items-center gap-2">
              <Skeleton className="size-4 shrink-0" />
              <Skeleton className={`h-4 ${width}`} />
            </div>
          </TableCell>
          <TableCell className="hidden md:table-cell">
            <Skeleton className="h-4 w-24" />
          </TableCell>
          <TableCell>
            <Skeleton className="h-4 w-12" />
          </TableCell>
          <TableCell className="hidden lg:table-cell">
            <Skeleton className="h-4 w-28" />
          </TableCell>
          <TableCell>
            <Skeleton className="ml-auto h-8 w-8 sm:w-24" />
          </TableCell>
        </TableRow>
      ))}
    </>
  );
}

function triggerDownload(name: string, content: string, contentType: string) {
  const fileName = objectFileName(name);
  const href = content.startsWith('data:')
    ? content
    : URL.createObjectURL(
        new Blob([content], { type: contentType || 'text/plain' }),
      );
  const link = document.createElement('a');
  link.href = href;
  link.download = fileName;
  link.click();
  if (!content.startsWith('data:')) URL.revokeObjectURL(href);
}

export function StorageExplorer({
  state,
  environment,
  actorId,
}: {
  state: DevOpsState;
  environment: Environment;
  actorId: string;
}) {
  const live = usesGcpServiceAccounts();
  const [liveBuckets, setLiveBuckets] = useState<StorageBucket[]>([]);
  const [liveObjects, setLiveObjects] = useState<StorageObject[]>([]);
  const [liveError, setLiveError] = useState<string>();
  const [objectError, setObjectError] = useState<string>();
  const [liveLoading, setLiveLoading] = useState(live);
  const [objectsLoading, setObjectsLoading] = useState(live);
  const buckets = (live ? liveBuckets : state.buckets).filter(
    (bucket) =>
      bucket.environmentId === environment.id &&
      authorize(state, actorId, 'storage.bucket.list', {
        environmentId: environment.id,
        projectId: environment.projectId,
        bucketName: bucket.name,
      }).allowed,
  );
  const [bucketQuery, setBucketQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>();
  const [prefix, setPrefix] = useState('');
  const [objectQuery, setObjectQuery] = useState('');
  const [folderOpen, setFolderOpen] = useState(false);
  const [folderName, setFolderName] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!live) return;
    const controller = new AbortController();
    setLiveLoading(true);
    setLiveError(undefined);
    const params = liveResourceQuery(environment.id);
    void fetch(`/api/gcp/storage/buckets?${params}`, {
      credentials: 'same-origin',
      signal: controller.signal,
    })
      .then((response) =>
        readLiveJson<{
          buckets: Array<{
            name: string;
            location: string;
            storageClass: string;
          }>;
        }>(response),
      )
      .then((payload) => {
        setLiveBuckets(
          payload.buckets.map((bucket) => ({
            id: bucket.name,
            environmentId: environment.id,
            name: bucket.name,
            location: bucket.location,
            storageClass: normalizeStorageClass(bucket.storageClass),
            objectCount: 0,
            sizeBytes: 0,
            uniformAccess: true,
          })),
        );
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError')
          return;
        setLiveBuckets([]);
        setLiveError(errorMessage(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setLiveLoading(false);
      });
    return () => controller.abort();
  }, [
    environment.connections.storage,
    environment.id,
    environment.projectId,
    live,
  ]);

  const selected =
    buckets.find((bucket) => bucket.id === selectedId) ?? buckets[0];

  useEffect(() => {
    setPrefix('');
    setObjectQuery('');
    setSelectedId(undefined);
  }, [environment.id]);

  const filteredBuckets = buckets.filter((bucket) =>
    `${bucket.name} ${bucket.location} ${bucket.storageClass}`
      .toLowerCase()
      .includes(bucketQuery.toLowerCase()),
  );

  const canListSelectedObjects = selected
    ? authorize(state, actorId, 'storage.object.list', {
        environmentId: environment.id,
        projectId: environment.projectId,
        bucketName: selected.name,
      }).allowed
    : false;

  useEffect(() => {
    if (!live || !selected || !canListSelectedObjects) {
      setLiveObjects([]);
      setObjectsLoading(false);
      setObjectError(undefined);
      return;
    }
    const controller = new AbortController();
    setObjectsLoading(true);
    setObjectError(undefined);
    const params = liveResourceQuery(environment.id, {
      bucket: selected.name,
    });
    void fetch(`/api/gcp/storage/objects?${params}`, {
      credentials: 'same-origin',
      signal: controller.signal,
    })
      .then((response) =>
        readLiveJson<{
          objects: Array<{
            name: string;
            contentType: string;
            sizeBytes: number;
            updatedAt: string;
            generation: string;
          }>;
        }>(response),
      )
      .then((payload) => {
        setLiveObjects(
          payload.objects.map((object) => ({
            id: `${selected.name}/${object.name}`,
            bucketId: selected.id,
            name: object.name,
            contentType: object.contentType,
            sizeBytes: object.sizeBytes,
            updatedAt: object.updatedAt,
            generation: object.generation,
          })),
        );
        setLiveError(undefined);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError')
          return;
        setLiveObjects([]);
        setObjectError(errorMessage(error));
      })
      .finally(() => {
        if (!controller.signal.aborted) setObjectsLoading(false);
      });
    return () => controller.abort();
  }, [
    canListSelectedObjects,
    environment.connections.storage,
    environment.id,
    environment.projectId,
    live,
    selected?.id,
    selected?.name,
  ]);

  const objects =
    selected && canListSelectedObjects
      ? live
        ? liveObjects
        : state.objects.filter((object) => object.bucketId === selected.id)
      : [];
  const objectPermissionMessage =
    selected && !canListSelectedObjects
      ? 'You do not have permission to list objects in this bucket.'
      : objectError;
  const { folders, files } = useMemo(
    () => listBucketEntries(objects, prefix),
    [objects, prefix],
  );
  const visibleFolders = folders.filter((folder) =>
    folder.name.toLowerCase().includes(objectQuery.toLowerCase()),
  );
  const visibleFiles = files.filter((file) =>
    objectFileName(file.name).toLowerCase().includes(objectQuery.toLowerCase()),
  );
  const filesLoading = live && (liveLoading || objectsLoading);

  const crumbs = prefix.split('/').filter(Boolean);
  const canWrite = selected
    ? authorize(state, actorId, 'storage.object.write', {
        environmentId: environment.id,
        projectId: environment.projectId,
        bucketName: selected.name,
      }).allowed
    : false;

  const openBucket = (bucketId: string) => {
    setSelectedId(bucketId);
    setPrefix('');
    setObjectQuery('');
  };

  const download = async (file: StorageObject) => {
    if (live) {
      if (!selected) return;
      try {
        const params = liveResourceQuery(environment.id, {
          bucket: selected.name,
          name: file.name,
        });
        const response = await fetch(
          `/api/gcp/storage/objects/download?${params}`,
        );
        if (!response.ok) {
          const payload = (await response.json().catch(() => ({}))) as {
            error?: string;
          };
          throw new Error(downloadFailure(response.status, payload.error));
        }
        const href = URL.createObjectURL(await response.blob());
        const link = document.createElement('a');
        link.href = href;
        link.download = objectFileName(file.name);
        link.click();
        URL.revokeObjectURL(href);
        toast.success(`Downloaded ${objectFileName(file.name)}`);
      } catch (error) {
        toast.error(errorMessage(error));
      }
      return;
    }
    try {
      const object = await devOpsRepository.downloadObject(actorId, file.id);
      triggerDownload(
        object.name,
        object.content ??
          `Simulated Cloud Storage object\nbucket: ${selected?.name}\nname: ${object.name}\n`,
        object.contentType,
      );
      toast.success(`Downloaded ${objectFileName(object.name)}`);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const createFolder = async () => {
    if (!selected) return;
    try {
      await devOpsRepository.createFolder(
        actorId,
        selected.id,
        folderName,
        prefix,
      );
      toast.success(`Created folder ${folderName}`);
      setFolderName('');
      setFolderOpen(false);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const upload = async (fileList: FileList | null) => {
    if (!selected || !fileList?.length) return;
    for (const file of fileList) {
      if (file.size > MAX_UPLOAD_BYTES) {
        toast.error(`${file.name} is larger than 256 KB for this simulation`);
        continue;
      }
      const content = await file.text();
      try {
        await devOpsRepository.uploadObject(actorId, selected.id, {
          name: `${prefix}${file.name}`,
          contentType: file.type || 'application/octet-stream',
          sizeBytes: file.size,
          content,
        });
        toast.success(`Uploaded ${file.name}`);
      } catch (error) {
        toast.error(errorMessage(error));
      }
    }
    if (fileInput.current) fileInput.current.value = '';
  };

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <Card className="min-w-0">
        <CardHeader>
          <CardTitle>GCS buckets</CardTitle>
          <CardDescription>
            {live
              ? `Live buckets in ${environment.projectId}`
              : `Configured for ${environment.projectId}`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-2.5 left-2.5 size-4 text-muted-foreground" />
            <Input
              value={bucketQuery}
              onChange={(event) => setBucketQuery(event.target.value)}
              placeholder="Search buckets"
              className="pl-8"
            />
          </div>
          <div className={listScrollClass} aria-busy={liveLoading}>
            {liveLoading ? (
              <>
                <span className="sr-only">Loading buckets</span>
                <BucketListSkeleton />
              </>
            ) : null}
            {liveLoading
              ? null
              : filteredBuckets.map((bucket) => {
                  const isSelected = bucket.id === selected?.id;
                  return (
                    <button
                      type="button"
                      key={bucket.id}
                      onClick={() => openBucket(bucket.id)}
                      className={`w-full cursor-pointer rounded-md border p-3 text-left transition-colors hover:bg-muted/50 ${
                        isSelected ? 'border-primary bg-primary/5' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium">
                          {bucket.name}
                        </span>
                        <Badge variant="outline">{bucket.storageClass}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-muted-foreground">
                        {bucket.location}
                        {live
                          ? ''
                          : ` · ${formatBytes(bucket.sizeBytes)} · ${bucket.objectCount} objects`}
                      </p>
                    </button>
                  );
                })}
            {liveError && !liveLoading ? (
              <p className="py-6 text-center text-sm text-destructive">
                {liveError}
              </p>
            ) : null}
            {!liveLoading && !liveError && !filteredBuckets.length ? (
              <p className="py-6 text-center text-sm text-muted-foreground">
                {live
                  ? 'No buckets in this project.'
                  : 'No buckets match that search.'}
              </p>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <Card className="min-w-0 lg:col-span-2">
        <CardHeader>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <CardTitle>{selected?.name ?? 'Select a bucket'}</CardTitle>
              <CardDescription>
                {live
                  ? 'Objects listed from Google Cloud Storage.'
                  : 'Browse prefixes like a file explorer. Uploads stay in this browser.'}
              </CardDescription>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={!selected || !canWrite || live}
                onClick={() => setFolderOpen(true)}
              >
                <FolderPlus className="size-4" />
                New folder
              </Button>
              <Button
                size="sm"
                disabled={!selected || !canWrite || live}
                onClick={() => fileInput.current?.click()}
              >
                <Upload className="size-4" />
                Upload
              </Button>
              <input
                ref={fileInput}
                type="file"
                multiple
                className="hidden"
                onChange={(event) => void upload(event.target.files)}
              />
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-1 text-sm">
            <button
              type="button"
              className="font-medium text-primary hover:underline"
              onClick={() => setPrefix('')}
            >
              {selected?.name ?? 'bucket'}
            </button>
            {crumbs.map((crumb, index) => {
              const path = `${crumbs.slice(0, index + 1).join('/')}/`;
              return (
                <span key={path} className="flex items-center gap-1">
                  <ChevronRight className="size-3.5 text-muted-foreground" />
                  <button
                    type="button"
                    className="font-medium text-primary hover:underline"
                    onClick={() => setPrefix(path)}
                  >
                    {crumb}
                  </button>
                </span>
              );
            })}
          </div>
          <Input
            value={objectQuery}
            onChange={(event) => setObjectQuery(event.target.value)}
            placeholder="Filter this folder"
          />
          <div className={listScrollClass} aria-busy={filesLoading}>
            {filesLoading ? (
              <span className="sr-only">Loading files</span>
            ) : null}
            <Table>
              <TableHeader className="sticky top-0 z-10 bg-card">
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead className="hidden md:table-cell">Type</TableHead>
                  <TableHead>Size</TableHead>
                  <TableHead className="hidden lg:table-cell">
                    Updated
                  </TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {filesLoading ? <FileListSkeleton /> : null}
                {filesLoading ? null : prefix ? (
                  <TableRow>
                    <TableCell colSpan={5}>
                      <button
                        type="button"
                        className="flex items-center gap-2 font-medium"
                        onClick={() => setPrefix(parentPrefix(prefix))}
                      >
                        <Folder className="size-4 text-muted-foreground" />
                        ..
                      </button>
                    </TableCell>
                  </TableRow>
                ) : null}
                {filesLoading
                  ? null
                  : visibleFolders.map((folder) => (
                      <TableRow key={folder.path}>
                        <TableCell>
                          <button
                            type="button"
                            className="flex items-center gap-2 font-medium"
                            onClick={() => setPrefix(folder.path)}
                          >
                            <Folder className="size-4 text-primary" />
                            {folder.name}
                          </button>
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          <StatusBadge status="folder" />
                        </TableCell>
                        <TableCell>—</TableCell>
                        <TableCell className="hidden lg:table-cell">
                          —
                        </TableCell>
                        <TableCell />
                      </TableRow>
                    ))}
                {filesLoading
                  ? null
                  : visibleFiles.map((file) => (
                      <TableRow key={file.id}>
                        <TableCell className="max-w-64">
                          <span className="flex items-center gap-2 font-medium">
                            <File className="size-4 text-muted-foreground" />
                            <span className="truncate">
                              {objectFileName(file.name)}
                            </span>
                          </span>
                        </TableCell>
                        <TableCell className="hidden max-w-40 truncate md:table-cell">
                          {file.contentType}
                        </TableCell>
                        <TableCell className="whitespace-nowrap">
                          {formatBytes(file.sizeBytes)}
                        </TableCell>
                        <TableCell className="hidden whitespace-nowrap lg:table-cell">
                          {formatDate(file.updatedAt)}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => void download(file)}
                          >
                            <Download className="size-4" />
                            <span className="hidden sm:inline">Download</span>
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
              </TableBody>
            </Table>
            {!filesLoading && objectPermissionMessage ? (
              <p className="py-8 text-center text-sm text-destructive">
                {objectPermissionMessage}
              </p>
            ) : !filesLoading &&
              !visibleFolders.length &&
              !visibleFiles.length ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                This folder is empty.
              </p>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <Dialog open={folderOpen} onOpenChange={setFolderOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create folder</DialogTitle>
            <DialogDescription>
              Adds a prefix in {selected?.name}
              {prefix ? ` / ${prefix}` : ''}.
            </DialogDescription>
          </DialogHeader>
          <Input
            value={folderName}
            onChange={(event) => setFolderName(event.target.value)}
            placeholder="build-output"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setFolderOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => void createFolder()}>Create</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
