import { describe, it, expect } from 'vitest';
import { leafFromTranscript } from './gratitude';

describe('gratitude tree leaves', () => {
  it('a call where the player says what they are thankful for becomes a leaf, in their own words', () => {
    const t = "AI: Hey Derrick, it's Orbit. What are three things you're grateful for today?\nUser: I'm grateful I got to go outside. The weather was really nice.\nUser: And I'm thankful for my friend Gabby.\nAI: Lovely.";
    const leaf = leafFromTranscript(t);
    expect(leaf).toContain("I'm grateful I got to go outside.");
    expect(leaf).toContain('thankful for my friend Gabby');
    expect(leaf).not.toContain('Orbit'); // never the companion's lines
  });
  it('a gratitude reflection counts even without the word', () => {
    expect(leafFromTranscript('AI: Three things?\nUser: The sun, coffee, and my dog.', 'gratitude_jar')).toBe('The sun, coffee, and my dog.');
  });
  it('an ordinary call is not a leaf', () => {
    expect(leafFromTranscript('AI: What did you listen to?\nUser: Some old jazz records.')).toBeNull();
    expect(leafFromTranscript(null)).toBeNull();
  });
});
