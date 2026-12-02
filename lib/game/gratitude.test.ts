import { describe, it, expect } from 'vitest';
import { leafFromTranscript, cleanSpoken, writeLeaf } from './gratitude';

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
  it('drops filler words and stammered repeats, keeps the meaning', () => {
    expect(cleanSpoken("I'm grateful for the sunny weather. Uh, I'm seeing a business contact of mine And and that's the other thing")).toBe("I'm grateful for the sunny weather. I'm seeing a business contact of mine And that's the other thing");
    expect(cleanSpoken("and I'm I'm so happy for that, um, and grateful")).toBe("And I'm so happy for that and grateful");
    expect(cleanSpoken('the the weather was, you know, so so nice')).toBe('The weather was, so nice');
    expect(cleanSpoken('Uhm thank you')).toBe('Thank you');
    // real words that only look like fillers stay
    expect(cleanSpoken('My mum and I hummed along')).toBe('My mum and I hummed along');
  });
  it('leaves come out clean', () => {
    const leaf = leafFromTranscript("AI: What are you grateful for?\nUser: Uh, I'm I'm grateful for my friend Gabby.");
    expect(leaf).toBe("I'm grateful for my friend Gabby.");
  });
  it('the AI writes the leaf as a plain list of what they are grateful for, or no leaf at all', async () => {
    expect(await writeLeaf('the weather, going outside, my friend Gabby', async () => "I'm grateful for the sunny weather, being able to go outside, and my friend Gabby.")).toBe("I'm grateful for the sunny weather, being able to go outside, and my friend Gabby.");
    expect(await writeLeaf('Feel like in a lot of ways and I am glad I am', async () => 'NONE')).toBeNull();
    expect(await writeLeaf('x', async () => 'Here is a summary of the call')).toBeNull(); // not a leaf: left off
    expect(await writeLeaf('x', async () => { throw new Error('down'); })).toBeNull();
  });
});
