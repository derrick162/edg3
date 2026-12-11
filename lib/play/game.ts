/**
 * Zone3 game (/play): the actions behind the API routes. Routes check the session and rate limit, then call these.
 */
import { CATALOG, fitsShowMe, type Character, type ShowMe } from './catalog';
import { FOCUSES, focusById, itemById } from './items';
import * as store from './store';
import {
  swipesBack, tierFor, chatTrustGain, giftMatch, giftTrustGain, giftReaction, mentionedPrefs, rollLoot, missionMs,
  randomPrefs, hash, PHOTO_TRUST, PHOTOS_PER_DAY, MAX_COMPANIONS, COMPANION_TRUST, type CreatorInput, type LootLine,
} from './rules';
import { characterReply } from './chat';

/** What the browser needs to draw a character (never the hidden preferences). */
export function publicCharacter(ch: Character) {
  return { id: ch.id, name: ch.name, age: ch.age, gender: ch.gender, role: ch.role, tagline: ch.tagline, bio: ch.bio, tags: ch.tags, custom: !!ch.custom };
}

export function deck(userId: number) {
  const { showMe } = store.ensurePlayer(userId);
  const seen = store.swipedIds(userId);
  const cards = CATALOG.filter((ch) => !seen.has(ch.id) && fitsShowMe(ch, showMe));
  // a stable shuffle per player, so two players do not see the same order
  cards.sort((a, b) => hash(`${userId}|${a.id}`) - hash(`${userId}|${b.id}`));
  return { showMe, cards: cards.map(publicCharacter) };
}

export function setShowMe(userId: number, v: ShowMe) { store.setShowMe(userId, v); }
export function resetDeck(userId: number) { store.resetDeck(userId); }

function matchWith(userId: number, ch: Character, trust = 0) {
  store.createRel(userId, ch.id, trust);
  if (!store.listMessages(userId, ch.id, 1).length) store.addMessage(userId, ch.id, 'them', ch.opener);
}

export function swipe(userId: number, characterId: string, dir: 'left' | 'right'): { matched: boolean } | { error: string } {
  const ch = store.characterFor(userId, characterId);
  if (!ch || ch.custom) return { error: 'No such person' };
  if (store.getRel(userId, ch.id)) return { matched: true };
  if (dir === 'left') { store.recordSwipe(userId, ch.id, 'left', false); return { matched: false }; }
  const matched = swipesBack(userId, ch, store.rightSwipeCount(userId));
  store.recordSwipe(userId, ch.id, 'right', matched);
  if (matched) matchWith(userId, ch);
  return { matched };
}

export function matches(userId: number) {
  const last = store.lastMessages(userId);
  const out = [];
  for (const rel of store.listRels(userId)) {
    const ch = store.characterFor(userId, rel.characterId);
    if (!ch) continue;
    const m = last.get(ch.id);
    out.push({
      character: publicCharacter(ch), trust: rel.trust, tier: tierFor(rel.trust).name,
      last: m ? { sender: m.sender, text: m.photo ? '📷 Photo' : m.body, at: m.createdAt } : null,
    });
  }
  out.sort((a, b) => (b.last?.at ?? '').localeCompare(a.last?.at ?? ''));
  return out;
}

function relView(userId: number, ch: Character) {
  const rel = store.getRel(userId, ch.id)!;
  return {
    character: publicCharacter(ch), trust: rel.trust, tier: tierFor(rel.trust).name,
    learned: rel.discovered.map((id) => ({ itemId: id, kind: ch.prefs.favorite === id ? 'favorite' : ch.prefs.dislikes.includes(id) ? 'dislike' : 'like' })),
    photosOpen: rel.trust >= PHOTO_TRUST,
  };
}

export function thread(userId: number, characterId: string) {
  const ch = store.characterFor(userId, characterId);
  if (!ch || !store.getRel(userId, ch.id)) return null;
  return { ...relView(userId, ch), messages: store.listMessages(userId, ch.id) };
}

export async function send(userId: number, playerName: string, characterId: string, text: string) {
  const ch = store.characterFor(userId, characterId);
  const rel = ch && store.getRel(userId, ch.id);
  if (!ch || !rel) return null;
  const mine = store.addMessage(userId, ch.id, 'me', text);
  const gain = chatTrustGain(text, store.chatTrustToday(rel));
  if (gain) { store.addTrust(userId, ch.id, gain); store.bumpChatTrust(userId, ch.id, gain); }

  const after = store.getRel(userId, ch.id)!;
  const { mature } = store.ensurePlayer(userId);
  const daily = store.photosSentToday(userId) >= PHOTOS_PER_DAY;
  const photoBlock = after.trust < PHOTO_TRUST ? 'trust' : daily ? 'daily' : null;
  const turn = await characterReply({
    character: ch, playerName, trust: after.trust, memory: after.memory,
    history: store.listMessages(userId, ch.id, 60), photosAllowed: photoBlock === null, photoBlock, mature,
  });
  const replies = turn.reply.split(/\n\s*\n/).map((s) => s.trim()).filter(Boolean).slice(0, 4);
  const theirs = replies.map((r) => store.addMessage(userId, ch.id, 'them', r));
  if (turn.photo) theirs.push(store.addMessage(userId, ch.id, 'them', '', turn.photo));
  store.addMemory(userId, ch.id, turn.remember);
  const learned = store.addDiscovered(userId, ch.id, mentionedPrefs(turn.reply, ch.prefs));
  return { sent: mine, replies: theirs, trustGained: gain, newlyLearned: learned, ...relView(userId, ch) };
}

export function gift(userId: number, characterId: string, itemId: string) {
  const ch = store.characterFor(userId, characterId);
  const rel = ch && store.getRel(userId, ch.id);
  const item = itemById(itemId);
  if (!ch || !rel || !item) return { error: 'Not found' } as const;
  if (!store.takeItem(userId, item.id)) return { error: `You have no ${item.name.toLowerCase()} left.` } as const;
  const match = giftMatch(ch.prefs, item.id);
  const delta = giftTrustGain(match, store.giftsToday(rel));
  store.bumpGifts(userId, ch.id);
  const trust = store.addTrust(userId, ch.id, delta);
  store.addMessage(userId, ch.id, 'me', `🎁 Sent you ${item.icon} ${item.name}`);
  const reply = store.addMessage(userId, ch.id, 'them', giftReaction(item, match, hash(`${userId}|${ch.id}|${Date.now()}`)));
  // A gift reaction tells you how they feel about it: favourite, like and dislike are all worth knowing.
  const learned = match === 'neutral' ? [] : store.addDiscovered(userId, ch.id, [item.id]);
  return { ok: true, match, trustDelta: delta, reply, newlyLearned: learned, ...relView(userId, ch), trust } as const;
}

export function createCharacter(userId: number, input: CreatorInput) {
  const ch = store.createCustom(userId, input, randomPrefs(hash(`${userId}|${input.name}|${Date.now()}`)));
  matchWith(userId, ch, 10);
  return publicCharacter(ch);
}

// ── missions ─────────────────────────────────────────────────────────────────────────────────
function missionView(userId: number, m: store.Mission | undefined, now = new Date()) {
  if (!m) return null;
  const names = m.companions.map((id) => store.characterFor(userId, id)?.name ?? 'Someone');
  return { id: m.id, focus: m.focus, companions: m.companions, companionNames: names, startedAt: m.startedAt, endsAt: m.endsAt, ready: new Date(m.endsAt) <= now, loot: m.loot };
}

export function camp(userId: number) {
  store.ensurePlayer(userId);
  return {
    focuses: FOCUSES,
    inventory: store.inventory(userId),
    mission: missionView(userId, store.openMission(userId)),
    recent: store.recentMissions(userId, 3).map((m) => missionView(userId, m)),
    people: matches(userId).map((m) => ({ character: m.character, trust: m.trust, tier: m.tier })),
  };
}

export function startMission(userId: number, focusId: string, companionIds: string[], now = new Date()) {
  if (!focusById(focusId)) return { error: 'Pick a mission.' } as const;
  if (store.openMission(userId)) return { error: 'A mission is already out.' } as const;
  const ids = [...new Set(companionIds)].slice(0, MAX_COMPANIONS).filter((id) => store.getRel(userId, id));
  const m = store.startMission(userId, focusId, ids, now, new Date(now.getTime() + missionMs()));
  // back at once while testing: claim straight away
  if (new Date(m.endsAt) <= now) return claimMission(userId, m.id, now);
  return { ok: true, mission: missionView(userId, m, now) } as const;
}

export function claimMission(userId: number, id: number, now = new Date()) {
  const m = store.openMission(userId);
  if (!m || m.id !== id) return { error: 'Nothing to claim.' } as const;
  if (new Date(m.endsAt) > now) return { error: 'They are still out.' } as const;
  const comps = m.companions.map((cid) => ({ id: cid, ch: store.characterFor(userId, cid), rel: store.getRel(userId, cid) }))
    .filter((x) => x.ch && x.rel)
    .map((x) => ({ id: x.id, name: x.ch!.name, trust: x.rel!.trust }));
  const loot: LootLine[] = rollLoot(m.id, m.focus, comps);
  if (!store.claimMission(userId, m.id, loot, now)) return { error: 'Already claimed.' } as const;
  store.addItems(userId, loot);
  const bonds = comps.map((c) => ({ id: c.id, name: c.name, trust: store.addTrust(userId, c.id, COMPANION_TRUST) }));
  return { ok: true, loot, bonds, camp: camp(userId) } as const;
}
