import { describe, expect, it } from 'vitest';
import { listBucketEntries, objectFileName, parentPrefix } from './storage';

const objects = [
  {
    id: '1',
    bucketId: 'b',
    name: 'README.md',
    contentType: 'text/markdown',
    sizeBytes: 10,
    updatedAt: '2026-09-01T00:00:00.000Z',
    generation: '1',
  },
  {
    id: '2',
    bucketId: 'b',
    name: 'releases/payments-api/2026.09.1/manifest.json',
    contentType: 'application/json',
    sizeBytes: 20,
    updatedAt: '2026-09-01T00:00:00.000Z',
    generation: '2',
  },
  {
    id: '3',
    bucketId: 'b',
    name: 'releases/payments-api/2026.08.2/manifest.json',
    contentType: 'application/json',
    sizeBytes: 20,
    updatedAt: '2026-09-01T00:00:00.000Z',
    generation: '3',
  },
  {
    id: '4',
    bucketId: 'b',
    name: 'configs/app.yaml',
    contentType: 'text/yaml',
    sizeBytes: 12,
    updatedAt: '2026-09-01T00:00:00.000Z',
    generation: '4',
  },
];

describe('listBucketEntries', () => {
  it('lists root folders and files', () => {
    const { folders, files } = listBucketEntries(objects, '');
    expect(folders.map((folder) => folder.name)).toEqual([
      'configs',
      'releases',
    ]);
    expect(files.map((file) => file.name)).toEqual(['README.md']);
  });

  it('lists a nested prefix', () => {
    const { folders, files } = listBucketEntries(
      objects,
      'releases/payments-api/',
    );
    expect(folders.map((folder) => folder.name)).toEqual([
      '2026.08.2',
      '2026.09.1',
    ]);
    expect(files).toEqual([]);
  });
});

describe('path helpers', () => {
  it('returns the file name from an object path', () => {
    expect(objectFileName('releases/payments-api/manifest.json')).toBe(
      'manifest.json',
    );
  });

  it('walks up one prefix', () => {
    expect(parentPrefix('releases/payments-api/')).toBe('releases/');
    expect(parentPrefix('releases/')).toBe('');
  });
});
