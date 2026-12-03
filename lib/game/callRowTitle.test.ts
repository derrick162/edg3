import { describe, it, expect } from 'vitest';
import { callRowTitle } from './callTitle';

describe('call history row title', () => {
  it("fills the companion's name into a goal call's text", () => {
    expect(callRowTitle({ goal: "Take {avatar}'s call", question: 'What made today good?' }, 'Orbit')).toBe("Take Orbit's call");
  });
  it('falls back to the question when the call was not for a goal', () => {
    expect(callRowTitle({ goal: null, question: 'What are you grateful for?' }, 'Orbit')).toBe('What are you grateful for?');
  });
});
