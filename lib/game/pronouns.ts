/**
 * Zone3 — the guide's words (Derrick, 2026-12-03: Vinyl joins Orbit as a guide). Copy about the guide is written with
 * placeholders and filled in for the guide the player has: {she} {She} {him} {his} {His}. Orbit is she / her / her,
 * Vinyl is he / him / his. FIRST_PERSON fills the same text in the guide's own voice ("you told me", "my sky"), for lines
 * the guide says about themself; only use it on text whose verbs work for "I" (no {she} before a verb ending in -s).
 * No database here, so the screens can load it.
 */
export interface Pronouns { she: string; him: string; his: string }

export const GUIDE_PRONOUNS: Record<string, Pronouns> = {
  a04: { she: 'she', him: 'her', his: 'her' },   // Orbit
  a01: { she: 'he', him: 'him', his: 'his' },    // Vinyl
};
const THEY: Pronouns = { she: 'they', him: 'them', his: 'their' };
export const FIRST_PERSON: Pronouns = { she: 'I', him: 'me', his: 'my' };

export const pronounsFor = (avatarId: string | null | undefined): Pronouns => (avatarId && GUIDE_PRONOUNS[avatarId]) || THEY;
const cap = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** Fill the placeholders: `pro('Lets {him} walk the shore', pronounsFor('a01'))` → "Lets him walk the shore". */
export function pro(text: string, p: Pronouns): string {
  return text
    .replace(/\{she\}/g, p.she).replace(/\{She\}/g, cap(p.she))
    .replace(/\{him\}/g, p.him).replace(/\{Him\}/g, cap(p.him))
    .replace(/\{his\}/g, p.his).replace(/\{His\}/g, cap(p.his));
}
/** Shorthand: fill for a guide by id. */
export const proFor = (text: string, avatarId: string | null | undefined) => pro(text, pronounsFor(avatarId));
