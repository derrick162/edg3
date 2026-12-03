/**
 * Zone3 — what the companion says at the blank signpost by the plaza (Derrick, 2026-12-02: walk up, press E, and
 * hear something like "It looks like these roads lead somewhere. I hope we find out soon where to"). Rotates so it is
 * not the same line every time. Client-safe; the clip is synthesized per companion by /api/game/signpost/voice.
 */
export const SIGNPOST_LINES: readonly string[] = [
  'It looks like these roads lead somewhere. I hope we find out soon where to.',
  'No names on the signs yet. I have a feeling they fill in as we go.',
  'Every one of these roads goes somewhere. One day I would like to walk them all with you.',
  'Blank signs. I like that. It means the places are still ours to find.',
  'Someone put this here for a reason. I wonder who, and I wonder where they went.',
];
export function signpostLine(n: number): { index: number; text: string } {
  const index = ((n % SIGNPOST_LINES.length) + SIGNPOST_LINES.length) % SIGNPOST_LINES.length;
  return { index, text: SIGNPOST_LINES[index] };
}
