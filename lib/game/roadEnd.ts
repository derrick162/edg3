/**
 * Zone3 — what the companion says at the end of a road out of town (Derrick, 2026-12-02: "it looks like we can't
 * continue down this path... yet", to hint there is a way on to be figured out). Rotates so it is not the same line
 * every time. Client-safe; the voice clip is synthesized per companion by /api/game/road-end/voice.
 */
export const ROAD_END_LINES: readonly string[] = [
  "Hmm. Looks like we can't go down this road... yet.",
  "This road keeps going, but we're not ready for it. Not yet.",
  "I wonder where this leads. Something tells me we'll find out.",
  "Not this way, not today. But one day, maybe.",
  "The road goes on without us for now. I'd love to know what's out there.",
];
export function roadEndLine(n: number): { index: number; text: string } {
  const index = ((n % ROAD_END_LINES.length) + ROAD_END_LINES.length) % ROAD_END_LINES.length;
  return { index, text: ROAD_END_LINES[index] };
}
