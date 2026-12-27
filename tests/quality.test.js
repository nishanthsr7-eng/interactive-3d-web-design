import { describe, expect, it, vi } from 'vitest';
import { createGovernor } from '../src/site/core/quality.js';

const feed = (g, ms, n) => {
  for (let i = 0; i < n; i++) g.sample(ms);
};

describe('createGovernor', () => {
  it('stays at full quality while frames are on time', () => {
    const change = vi.fn();
    feed(createGovernor(3, change), 16.7, 500);
    expect(change).not.toHaveBeenCalled();
  });

  it('steps down under sustained slow frames and stops at the last level', () => {
    const change = vi.fn();
    const g = createGovernor(3, change);
    feed(g, 33, 500);
    expect(change.mock.calls).toEqual([[1], [2]]);
    expect(g.level).toBe(2);
  });

  it('does not mistake a slow display for a slow GPU', () => {
    const change = vi.fn();
    const g = createGovernor(3, change);
    for (let i = 0; i < 40; i++) g.rest(33.3);
    feed(g, 33.3, 500);
    expect(change).not.toHaveBeenCalled();
  });

  it('ignores a few slow frames and hidden-tab gaps', () => {
    const change = vi.fn();
    const g = createGovernor(3, change);
    for (let i = 0; i < 20; i++) {
      feed(g, 16.7, 40);
      feed(g, 40, 5);
      feed(g, 5000, 5);
    }
    expect(change).not.toHaveBeenCalled();
  });
});
