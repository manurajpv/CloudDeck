import type { StorageObject } from './types';

export interface StorageFolderEntry {
  name: string;
  path: string;
}

export function listBucketEntries(
  objects: readonly StorageObject[],
  prefix = '',
): { folders: StorageFolderEntry[]; files: StorageObject[] } {
  const folders = new Map<string, StorageFolderEntry>();
  const files: StorageObject[] = [];

  for (const object of objects) {
    if (!object.name.startsWith(prefix)) continue;
    const rest = object.name.slice(prefix.length);
    if (!rest) continue;
    const slash = rest.indexOf('/');
    if (slash >= 0) {
      const folderName = rest.slice(0, slash);
      const path = `${prefix}${folderName}/`;
      folders.set(path, { name: folderName, path });
      continue;
    }
    if (!object.name.endsWith('/')) files.push(object);
  }

  return {
    folders: [...folders.values()].sort((left, right) =>
      left.name.localeCompare(right.name),
    ),
    files: files.sort((left, right) => left.name.localeCompare(right.name)),
  };
}

export function objectFileName(name: string): string {
  const trimmed = name.replace(/\/+$/, '');
  return trimmed.split('/').at(-1) ?? name;
}

export function parentPrefix(prefix: string): string {
  const parts = prefix.split('/').filter(Boolean);
  parts.pop();
  return parts.length ? `${parts.join('/')}/` : '';
}
