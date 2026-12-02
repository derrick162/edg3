/**
 * Zone3 — the Gratitude Tree's leaves. The tree promised "tell your companion something you are thankful for and
 * a leaf will light up", but nothing built the leaves (founder report 2026-12-02: he had left gratitude several
 * times and saw none). A leaf = one answered call where the player said what they are thankful for: a gratitude
 * reflection, or any call whose player side says grateful / thankful / gratitude / appreciate.
 *
 * The leaf text is the player's own words (the sentences that carry the gratitude), trimmed. Built on read from
 * the decrypted transcripts, cached per player until a newer call is answered. Never logged.
 */
import { gameQueries, briefingQueries } from '../db';
import { playerSideOfTranscript } from './interpret';

export interface GratitudeLeaf { callId: number; date: string; text: string }

const GRATEFUL = /\b(grateful|gratitude|thankful|thanks for|thank god|appreciate|appreciative|blessed)\b/i;

/**
 * Pure: tidy spoken words for reading. Drops filler sounds ("uh", "um", "erm", "hmm", and a "you know," aside) and
 * stammered repeats ("I'm I'm", "And and", "the the"), then fixes spacing and capitals. Never rewrites what was said.
 */
export function cleanSpoken(text: string): string {
  let t = ` ${text} `;
  t = t.replace(/[,\s]*\b(u+h+|u+m+|uhm|erm|hmm+|mm+|ah+)\b[,.]?/gi, ' ');            // filler sounds, with their comma
  t = t.replace(/,?\s*\byou know\b,/gi, ',');                                   // "…, you know, …"
  for (let i = 0; i < 3; i++) t = t.replace(/\b([\w']+)(?:[\s,]+\1\b)+/gi, '$1');  // "I'm I'm", "And and", "so so so"
  t = t.replace(/\s+([,.!?])/g, '$1').replace(/([,.!?])(?=[^\s,.!?…])/g, '$1 ').replace(/,\s*([.!?])/g, '$1').replace(/\s{2,}/g, ' ').trim();
  t = t.replace(/^[,.\s]+/, '');
  t = t.replace(/(^|[.!?]\s+)([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase());
  return t;
}

/** Pure: the leaf for one call, or null. `reflectionId` = the Home reflection the call was placed for, if any. */
export function leafFromTranscript(transcript: string | null | undefined, reflectionId: string | null = null, maxChars = 180): string | null {
  if (!transcript) return null;
  const said = cleanSpoken(playerSideOfTranscript(transcript).replace(/\s+/g, ' ').trim());
  if (!said) return null;
  const sentences = said.split(/(?<=[.!?])\s+/).map(s => s.trim()).filter(Boolean);
  const grateful = sentences.filter(s => GRATEFUL.test(s));
  const isGratitudeCall = !!reflectionId && /gratitude|thank/i.test(reflectionId);
  if (!grateful.length && !isGratitudeCall) return null;
  // the grateful sentences (and, on a gratitude reflection, what follows them); else the first things they said
  const picked = (grateful.length ? grateful : sentences).slice(0, 3).join(' ');
  const t = picked.length > maxChars ? picked.slice(0, maxChars).replace(/\s+\S*$/, '') + '…' : picked;
  return t || null;
}

/**
 * The leaf as written by the AI (Haiku): one plain sentence in the player's voice naming exactly what they said they
 * are grateful for, or null when they named nothing clearly (then the call gets no leaf). Founder feedback: picking
 * sentences out of the transcript kept stammers and half-thoughts ("Feel like in a lot of ways, and I'm…") and missed
 * things said without the word "grateful" (his friend Gabby).
 */
export async function writeLeaf(said: string, haiku: (system: string, user: string) => Promise<string> = defaultHaiku): Promise<string | null> {
  const system = `You turn what a person said on a phone call into one gratitude leaf for a tree in a game.
Read what the PERSON said. Find only the things they clearly said they are grateful or thankful for, including the things they listed in answer to a gratitude question.
Write ONE short sentence in their voice, first person, starting with "I'm grateful for", naming each thing plainly, keeping their specifics (names, places). Example: "I'm grateful for the sunny weather, being able to drive and get outside, and my friend Gabby."
No filler words, no commentary, no quotation marks, no dashes, at most 35 words.
If they did not clearly name anything they are grateful for, reply exactly: NONE`;
  try {
    const raw = (await haiku(system, said.slice(0, 2000))).trim().replace(/^["'“]+|["'”]+$/g, '').replace(/\s*[—–]\s*/g, ', ');
    if (!raw || /^none\b/i.test(raw)) return null;
    if (!/^i\b|^i'm\b|^i am\b/i.test(raw) || raw.length > 260) return null; // not a leaf: leave it off rather than show nonsense
    return raw;
  } catch { return null; }
}

async function defaultHaiku(system: string, user: string): Promise<string> {
  const Anthropic = (await import('@anthropic-ai/sdk')).default;
  const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const res = await anthropic.messages.create({ model: 'claude-haiku-4-5-20251001', max_tokens: 120, system, messages: [{ role: 'user', content: user }] });
  const b = res.content[0]; return b && b.type === 'text' ? b.text : '';
}

// per call: is it a gratitude call, and what did the player say (transcripts never change once stored)
const candidates = new Map<number, { said: string; fallback: string } | null>();
// per call: the AI-written leaf (null = nothing clearly named, so no leaf); pending ones are being written
const written = new Map<number, string | null>();
const pending = new Set<number>();

/** Up to `max` leaves, newest first, from the player's recent answered calls. Best-effort: errors give []. */
export function gratitudeLeavesFor(userId: number, max = 24): GratitudeLeaf[] {
  try {
    const calls = gameQueries.recentCalls(userId, 60).filter(c => c.status === 'answered' && c.briefing_id);
    const useAi = !!process.env.ANTHROPIC_API_KEY;
    const leaves: GratitudeLeaf[] = [];
    for (const c of calls) {
      if (leaves.length >= max) break;
      if (!candidates.has(c.id)) {
        const b = briefingQueries.getByIdForUser(c.briefing_id as number, userId) as { transcript?: string | null } | undefined;
        const t = b?.transcript ?? null;
        const fallback = leafFromTranscript(t, c.reflection_id);
        candidates.set(c.id, fallback && t ? { said: cleanSpoken(playerSideOfTranscript(t)), fallback } : null);
      }
      const cand = candidates.get(c.id); if (!cand) continue;
      if (!useAi) { leaves.push({ callId: c.id, date: c.call_date, text: cand.fallback }); continue; }
      if (written.has(c.id)) { const w = written.get(c.id); if (w) leaves.push({ callId: c.id, date: c.call_date, text: w }); continue; }
      // not written yet: write it in the background; it appears on the next refresh (the tree refreshes when opened)
      if (!pending.has(c.id)) { pending.add(c.id); void writeLeaf(cand.said).then(w => { written.set(c.id, w); }).finally(() => pending.delete(c.id)); }
    }
    return leaves;
  } catch { return []; }
}
