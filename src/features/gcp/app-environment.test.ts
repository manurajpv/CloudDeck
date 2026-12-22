import { describe, expect, it } from 'vitest';
import { resolveAppEnvironment, resolveDemoModeFlag } from '@/libs/env';

describe('project environment', () => {
  it('defaults unknown values to demo', () => {
    expect(resolveAppEnvironment(undefined)).toBe('demo');
    expect(resolveAppEnvironment('local')).toBe('demo');
  });

  it('disables demo mode for staging and production', () => {
    expect(resolveDemoModeFlag('staging', 'true')).toBe('false');
    expect(resolveDemoModeFlag('production', 'true')).toBe('false');
    expect(resolveDemoModeFlag('demo', 'true')).toBe('true');
    expect(resolveDemoModeFlag('demo', 'false')).toBe('false');
  });
});
