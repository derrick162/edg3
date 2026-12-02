import { describe, it, expect } from 'vitest';
import { roadEndLine, ROAD_END_LINES } from './roadEnd';

describe('road-end lines', () => {
  it('rotate, so two road ends in a row never get the same line', () => {
    for (let i = 0; i < 12; i++) expect(roadEndLine(i).text).not.toBe(roadEndLine(i + 1).text);
    expect(roadEndLine(ROAD_END_LINES.length).index).toBe(0);
  });
  it('are plain (no em dashes) and hint there is more', () => {
    for (const l of ROAD_END_LINES) expect(l).not.toMatch(/[—–]/);
    expect(ROAD_END_LINES[0]).toMatch(/yet/);
  });
});
