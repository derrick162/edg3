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

/** Pure: the leaf for one call, or null. `reflectionId` = the Home reflection the call was placed for, if any. */
export function leafFromTranscript(transcript: string | null | undefined, reflectionId: string | null = null, maxChars = 180): string | null {
  if (!transcript) return null;
  const said = playerSideOfTranscript(transcript).replace(/\s+/g, ' ').trim();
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

const cache = new Map<number, { key: number; leaves: GratitudeLeaf[] }>();

/** Up to `max` leaves, newest first, from the player's recent answered calls. Best-effort: errors give []. */
export function gratitudeLeavesFor(userId: number, max = 24): GratitudeLeaf[] {
  try {
    const calls = gameQueries.recentCalls(userId, 60).filter(c => c.status === 'answered' && c.briefing_id);
    const key = calls[0]?.id ?? 0;
    const hit = cache.get(userId); if (hit && hit.key === key) return hit.leaves;
    const leaves: GratitudeLeaf[] = [];
    for (const c of calls) {
      if (leaves.length >= max) break;
      const b = briefingQueries.getByIdForUser(c.briefing_id as number, userId) as { transcript?: string | null } | undefined;
      const text = leafFromTranscript(b?.transcript ?? null, c.reflection_id);
      if (text) leaves.push({ callId: c.id, date: c.call_date, text });
    }
    cache.set(userId, { key, leaves });
    return leaves;
  } catch { return []; }
}
