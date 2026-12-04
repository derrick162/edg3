// Energy gains buzz the phone once (Derrick, 2026-12-03). buzzEnergy lives in lib/game/sfx.ts beside the energy chime.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

type Listener = () => void;

function stubPhone(hasBeenActive: boolean | undefined) {
  const vibrate = vi.fn(() => true);
  const listeners: Listener[] = [];
  vi.stubGlobal('navigator', { vibrate, ...(hasBeenActive === undefined ? {} : { userActivation: { hasBeenActive } }) });
  vi.stubGlobal('window', { addEventListener: (_t: string, fn: Listener) => { listeners.push(fn); } });
  return { vibrate, tap: () => listeners.splice(0).forEach(fn => fn()) };
}

describe('buzzEnergy', () => {
  beforeEach(() => { vi.resetModules(); vi.useFakeTimers(); vi.setSystemTime(new Date('2026-12-03T12:00:00Z')); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('buzzes once with the energy pattern', async () => {
    const { vibrate } = stubPhone(true);
    const { buzzEnergy, ENERGY_BUZZ } = await import('./sfx');
    buzzEnergy();
    expect(vibrate).toHaveBeenCalledTimes(1);
    expect(vibrate).toHaveBeenCalledWith(ENERGY_BUZZ);
  });

  it('treats a second call within a second as the same gain', async () => {
    const { vibrate } = stubPhone(true);
    const { buzzEnergy } = await import('./sfx');
    buzzEnergy(); buzzEnergy();
    expect(vibrate).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1200);
    buzzEnergy();
    expect(vibrate).toHaveBeenCalledTimes(2);
  });

  it('waits for the first tap when the page has not been touched yet', async () => {
    const { vibrate, tap } = stubPhone(false);
    const { buzzEnergy } = await import('./sfx');
    buzzEnergy();
    expect(vibrate).not.toHaveBeenCalled();
    tap();
    expect(vibrate).toHaveBeenCalledTimes(1);
  });

  it('does nothing and never throws where there is no vibration (iPhone, desktop)', async () => {
    vi.stubGlobal('navigator', {});
    const { buzzEnergy, buzz } = await import('./sfx');
    expect(() => { buzzEnergy(); buzz([10]); }).not.toThrow();
    vi.stubGlobal('navigator', { vibrate: () => { throw new Error('blocked'); } });
    expect(() => buzz([10])).not.toThrow();
  });
});
