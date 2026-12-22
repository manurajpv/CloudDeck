'use client';

import { useSyncExternalStore } from 'react';
import { devOpsRepository, type DevOpsMockRepository } from './repository';
import type { DevOpsState } from './types';

export function useDevOpsState(
  repository: DevOpsMockRepository = devOpsRepository,
): DevOpsState {
  return useSyncExternalStore(
    repository.subscribe,
    repository.getSnapshot,
    repository.getSnapshot,
  );
}
