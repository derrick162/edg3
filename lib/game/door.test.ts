/**
 * Zone3 → Milestones → "A friend leaves something at your door": the rules (pure), and the server path against a real
 * in-memory better-sqlite3: invite cap + expiry, a door call becoming a letter exactly once, a missed call reopening
 * the link, ⚡ once per letter, the mailbox flag, the tables in the deletion order.
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';

const ORIGINAL_DB_PATH = process.env.DB_PATH;
process.env.DB_PATH = ':memory:';

const { getDb, gameQueries, briefingQueries, doorQueries, USER_SCOPED_DELETE_ORDER } = await import('../db');
const { applyGameCallOutcome, buildWorldState } = await import('./engine');
const door = await import('./door');
const mb = await import('./mailbox');
const { MILESTONES } = await import('./milestones');

afterAll(() => { if (ORIGINAL_DB_PATH === undefined) delete process.env.DB_PATH; else process.env.DB_PATH = ORIGINAL_DB_PATH; });

function makeUser(id: number): void {
  getDb().prepare("INSERT INTO users (id, email, name, password_hash, onboarding_complete, phone_number, timezone) VALUES (?, ?, ?, 'x', 1, '+14165550100', 'America/Toronto')").run(id, `u${id}@e.com`, `Derrick Fung`);
  gameQueries.upsertPlayer(id, 'a04', '09:00');
}
function unlock(id: number) { gameQueries.unlockMilestone(id, 'letter', 'energy'); }

beforeEach(() => {
  const db = getDb();
  for (const t of ['game_letters', 'game_door_invites', 'game_milestones', 'game_goal_log', 'game_messages', 'game_events', 'game_calls', 'game_players', 'briefings', 'users']) db.prepare(`DELETE FROM ${t}`).run();
  makeUser(1);
});

describe('mailbox rules (pure)', () => {
  it('a link is open until it expires, is used up, or is finished', () => {
    const now = new Date('2026-12-02T12:00:00Z');
    const base = { status: 'open' as const, expires_at: mb.expiryFrom(now), attempts: 0 };
    expect(mb.inviteState(base, now)).toBe('open');
    expect(mb.inviteState(base, new Date('2026-12-09T12:00:01Z'))).toBe('expired');
    expect(mb.inviteState({ ...base, attempts: 3 }, now)).toBe('spent');
    expect(mb.inviteState({ ...base, status: 'calling' }, now)).toBe('calling');
    expect(mb.inviteState({ ...base, status: 'done' }, new Date('2027-01-01T00:00:00Z'))).toBe('done');
    expect(mb.inviteState({ ...base, status: 'revoked' }, now)).toBe('revoked');
  });
  it('at most 3 live links; expired, spent, done and removed ones do not count', () => {
    const now = new Date('2026-12-02T12:00:00Z'); const live = { status: 'open' as const, expires_at: mb.expiryFrom(now), attempts: 0 };
    expect(mb.canCreateInvite([live, live], now)).toEqual({ ok: true });
    expect(mb.canCreateInvite([live, live, live], now)).toMatchObject({ ok: false });
    expect(mb.canCreateInvite([live, live, { ...live, status: 'done' }, { ...live, attempts: 3 }, { ...live, expires_at: '2020-01-01T00:00:00Z' }, { ...live, status: 'revoked' }], now)).toEqual({ ok: true });
  });
  it('friend names and phone numbers are cleaned, never trusted', () => {
    expect(mb.cleanFriendName('  gabby ')).toBe('Gabby');
    expect(mb.cleanFriendName("Mary-Anne O'Neil")).toBe("Mary-Anne O'Neil");
    expect(mb.cleanFriendName('<script>')).toBeNull();
    expect(mb.cleanFriendName('x'.repeat(31))).toBeNull();
    expect(mb.cleanFriendName(42)).toBeNull();
    expect(mb.normalizePhone('416 555 0100')).toBe('+14165550100');
    expect(mb.normalizePhone('(416) 555-0100')).toBe('+14165550100');
    expect(mb.normalizePhone('1 416 555 0100')).toBe('+14165550100');
    expect(mb.normalizePhone('+44 20 7946 0958')).toBe('+442079460958');
    expect(mb.normalizePhone('555')).toBeNull();
    expect(mb.normalizePhone('call me')).toBeNull();
    expect(mb.cleanVideoUrl('/game/door/gabby.mp4')).toBe('/game/door/gabby.mp4');
    expect(mb.cleanVideoUrl('https://evil.example/x.mp4')).toBeUndefined();
    expect(mb.cleanVideoUrl('//evil.example/x.mp4')).toBeUndefined();
    expect(mb.cleanVideoUrl('')).toBeNull();
  });
  it('the call script and the letter prompt name the friend, the player and the one question; no em dashes', () => {
    const p = mb.buildDoorCallPrompt({ friend: 'Gabby', companion: 'Orbit', player: 'Derrick' });
    expect(p).toContain('Gabby'); expect(p).toContain('Orbit'); expect(p).toContain(mb.DOOR_QUESTION('Derrick'));
    expect(p).toMatch(/end the call/i); expect(p).not.toContain('—');
    expect(mb.greetingText('Gabby', 'Orbit', 'Derrick')).toBe("Hi Gabby, I'm Orbit, Derrick's companion. Derrick talks about you. I'd love to surprise Derrick with a letter from you. Can I call you for two minutes?");
    const lp = mb.buildLetterPrompt('she always shows up', 'Gabby', 'Derrick');
    expect(lp.system).toContain('NONE'); expect(lp.user).toContain('she always shows up');
  });
  it('a model reply becomes a letter with the greeting and signature enforced; NONE and scraps become nothing', () => {
    expect(mb.parseLetterReply('NONE', 'Gabby', 'Derrick')).toBeNull();
    expect(mb.parseLetterReply('too short', 'Gabby', 'Derrick')).toBeNull();
    const l = mb.parseLetterReply('You always remember the small stuff — like my coffee order after one visit. That is rare and I notice it every time.', 'Gabby', 'Derrick')!;
    expect(l.startsWith('Derrick,')).toBe(true); expect(l.endsWith('Gabby')).toBe(true); expect(l).not.toContain('—');
    const kept = mb.parseLetterReply('Derrick,\n\nYou always remember the small stuff, like my coffee order after one visit. I notice it every time.\n\nWith love,\nGabby', 'Gabby', 'Derrick')!;
    expect(kept.match(/Gabby/g)?.length).toBe(1);
  });
  it('without a model the letter is the friend\'s own tidied words, or nothing when they said too little', () => {
    expect(mb.fallbackLetter('um yeah', 'Gabby', 'Derrick')).toBeNull();
    const l = mb.fallbackLetter('um, he always, uh, shows up when it matters. like when my dad was sick he just drove over. no questions', 'Gabby', 'Derrick')!;
    expect(l).toMatch(/^Derrick,\n\nHe always, shows up when it matters\./); expect(l).toMatch(/From Gabby$/); expect(l).not.toMatch(/\bum\b|\buh\b/);
  });
  it('the letter milestone is built and points at the door', () => {
    expect(MILESTONES.find(m => m.id === 'letter')).toMatchObject({ built: true, go: 'door' });
    expect(USER_SCOPED_DELETE_ORDER.indexOf('game_letters')).toBeLessThan(USER_SCOPED_DELETE_ORDER.indexOf('game_door_invites'));
    expect(USER_SCOPED_DELETE_ORDER.indexOf('game_door_invites')).toBeLessThan(USER_SCOPED_DELETE_ORDER.indexOf('game_calls'));
  });
});

describe('invites (server)', () => {
  it('needs the milestone; then a clean name makes a 7-day link, capped at 3 open', () => {
    expect(door.createInvite(1, 'Gabby')).toMatchObject({ ok: false });
    unlock(1);
    expect(door.createInvite(1, '')).toMatchObject({ ok: false });
    expect(door.createInvite(1, 'Gabby', 'https://evil.example/x.mp4')).toMatchObject({ ok: false });
    const a = door.createInvite(1, 'gabby'); expect(a.ok).toBe(true);
    if (!a.ok) return;
    expect(a.invite.friendName).toBe('Gabby'); expect(a.invite.token).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(new Date(a.invite.expiresAt).getTime() - Date.now()).toBeGreaterThan(6.9 * 86_400_000);
    expect(door.createInvite(1, 'Ben').ok).toBe(true); expect(door.createInvite(1, 'Cal').ok).toBe(true);
    expect(door.createInvite(1, 'Dee')).toMatchObject({ ok: false });
    expect(door.revokeInvite(1, a.invite.id)).toBe(true);
    expect(door.createInvite(1, 'Dee').ok).toBe(true);
    // the raw token is never stored in the clear: only its hash is indexed, and the stored copy is encrypted
    const row = getDb().prepare('SELECT token, token_hash FROM game_door_invites WHERE id = ?').get(a.invite.id) as { token: string; token_hash: string };
    expect(row.token_hash).toBe(door.hashToken(a.invite.token!)); if (process.env.DATA_ENCRYPTION_KEY) expect(row.token).not.toBe(a.invite.token);   // encryptField passes through without a key (tests)
    expect(door.doorView(1).invites.find(i => i.id === a.invite.id)).toMatchObject({ state: 'revoked', token: null });
  });
  it('the friend\'s page: by token only; unknown and bad tokens look the same; the greeting names them', () => {
    unlock(1);
    const a = door.createInvite(1, 'Gabby'); if (!a.ok) throw new Error();
    const v = door.friendView(a.invite.token!)!;
    expect(v).toMatchObject({ state: 'open', friendName: 'Gabby', playerName: 'Derrick', companionName: 'Orbit', companionId: 'a04', attemptsLeft: 3 });
    expect(v.greeting).toContain('Hi Gabby'); expect(v.voiceUrl).toBeNull();   // no ElevenLabs key in tests
    expect(door.friendView('nope')).toBeNull(); expect(door.friendView('A'.repeat(32))).toBeNull();
  });
  it('a bad number or a spent link never books a call; without a Vapi key the booking is rolled back', async () => {
    unlock(1);
    const a = door.createInvite(1, 'Gabby'); if (!a.ok) throw new Error();
    expect(await door.placeDoorCall(a.invite.token!, 'call me')).toMatchObject({ ok: false, code: 'bad_phone' });
    expect(await door.placeDoorCall('A'.repeat(32), '4165550100')).toMatchObject({ ok: false, code: 'bad_token' });
    delete process.env.VAPI_API_KEY;
    expect(await door.placeDoorCall(a.invite.token!, '416 555 0100')).toEqual({ ok: true, dialed: false });
    expect(door.friendView(a.invite.token!)).toMatchObject({ state: 'open', attemptsLeft: 2 });   // the try counted, the link reopened
    expect(gameQueries.recentCalls(1, 10)).toHaveLength(0);   // door calls never show in the player's call history
    // the number is nowhere in the database
    const dump = JSON.stringify(getDb().prepare('SELECT * FROM game_door_invites').all()) + JSON.stringify(getDb().prepare('SELECT * FROM game_calls').all()) + JSON.stringify(getDb().prepare('SELECT * FROM game_events').all());
    expect(dump).not.toContain('4165550100');
  });
});

describe('the call becomes a letter (server)', () => {
  const said = 'Honestly the thing I have always appreciated about Derrick is that he shows up. When my dad was in hospital he just drove over, no questions, and sat with me. He remembers the small things too.';
  const haiku = async (prompt: string) => prompt.includes('NONE') ? 'Derrick,\n\nYou show up. When my dad was in hospital you drove over, no questions, and sat with me. You remember the small things too.\n\nGabby' : '';

  it('a door call is routed to a letter, exactly once, and lands in the mailbox with the flag up', async () => {
    unlock(1);
    const a = door.createInvite(1, 'Gabby'); if (!a.ok) throw new Error();
    expect(buildWorldState(1).mailbox).toMatchObject({ visible: true, flagUp: false, tile: mb.MAILBOX_TILE });
    const sim = await door.simulateDoorCall(1, a.invite.token!, said); if (!sim.ok) throw new Error(sim.error);
    expect(door.friendView(a.invite.token!)).toMatchObject({ state: 'calling' });
    const transcript = briefingQueries.getByIdForUser(sim.briefingId, 1)!.transcript!;
    const r1 = await applyGameCallOutcome(sim.briefingId, transcript, true, haiku);
    expect(r1).toMatchObject({ applied: true, reason: 'letter' }); expect(r1.letterId).toBeGreaterThan(0);
    const r2 = await applyGameCallOutcome(sim.briefingId, transcript, true, haiku);   // the webhook retried
    expect(r2).toMatchObject({ applied: false, reason: 'already_processed' });
    expect(doorQueries.listLetters(1)).toHaveLength(1);
    const letters = door.doorView(1).letters; expect(letters[0]).toMatchObject({ friendName: 'Gabby', intro: 'Gabby left something at your door.', openedAt: null });
    expect(letters[0].body).toMatch(/^Derrick,/); expect(letters[0].body).toMatch(/Gabby$/);
    expect(buildWorldState(1).mailbox).toMatchObject({ visible: true, flagUp: true });
    expect(door.friendView(a.invite.token!)).toMatchObject({ state: 'done' });
    expect(gameQueries.listMessages(1, 5).some(m => /mailbox by your door/.test(m.text))).toBe(true);
    // no world item, no question history pollution
    expect(buildWorldState(1).items).toHaveLength(0); expect(gameQueries.recentCalls(1, 10)).toHaveLength(0);
  });
  it('opening the letter lowers the flag and pays ⚡ once; the first letter completes the milestone', async () => {
    unlock(1);
    const a = door.createInvite(1, 'Gabby'); if (!a.ok) throw new Error();
    const sim = await door.simulateDoorCall(1, a.invite.token!, said); if (!sim.ok) throw new Error(sim.error);
    await applyGameCallOutcome(sim.briefingId, briefingQueries.getByIdForUser(sim.briefingId, 1)!.transcript!, true, haiku);
    const id = door.doorView(1).letters[0].id;
    const e0 = gameQueries.getEnergy(1);
    expect(door.openLetter(1, id)).toMatchObject({ ok: true, first: true, gained: mb.LETTER_ENERGY, energy: e0 + mb.LETTER_ENERGY });
    expect(door.openLetter(1, id)).toMatchObject({ ok: true, first: false, gained: 0, energy: e0 + mb.LETTER_ENERGY });
    expect(door.openLetter(1, 999)).toMatchObject({ ok: false });
    expect(buildWorldState(1).mailbox).toMatchObject({ flagUp: false });
    expect(getDb().prepare("SELECT COUNT(*) AS n FROM game_events WHERE user_id = 1 AND event = 'milestone_completed'").get()).toEqual({ n: 1 });
  });
  it('a missed call, a decline or too little said writes nothing and reopens the link for another try', async () => {
    unlock(1);
    const a = door.createInvite(1, 'Gabby'); if (!a.ok) throw new Error();
    const s1 = await door.simulateDoorCall(1, a.invite.token!, ''); if (!s1.ok) throw new Error(s1.error);
    expect(await applyGameCallOutcome(s1.briefingId, '', false, haiku)).toMatchObject({ applied: false, reason: 'missed' });
    expect(door.friendView(a.invite.token!)).toMatchObject({ state: 'open', attemptsLeft: 2 });
    const s2 = await door.simulateDoorCall(1, a.invite.token!, 'no thanks, bad time'); if (!s2.ok) throw new Error(s2.error);
    expect(await applyGameCallOutcome(s2.briefingId, briefingQueries.getByIdForUser(s2.briefingId, 1)!.transcript!, true, async () => 'NONE')).toMatchObject({ applied: false, reason: 'missed' });
    expect(door.friendView(a.invite.token!)).toMatchObject({ state: 'open', attemptsLeft: 1 });
    expect(doorQueries.listLetters(1)).toHaveLength(0);
    expect(buildWorldState(1).mailbox).toMatchObject({ flagUp: false });
    const s3 = await door.simulateDoorCall(1, a.invite.token!, 'hmm'); if (!s3.ok) throw new Error(s3.error);
    await applyGameCallOutcome(s3.briefingId, '', false, haiku);
    expect(door.friendView(a.invite.token!)).toMatchObject({ state: 'spent' });   // three tries and the link is done
    expect(await door.simulateDoorCall(1, a.invite.token!, said)).toMatchObject({ ok: false });
  });
  it('without a model the letter is the friend\'s own words', async () => {
    unlock(1);
    const a = door.createInvite(1, 'Gabby'); if (!a.ok) throw new Error();
    const sim = await door.simulateDoorCall(1, a.invite.token!, said); if (!sim.ok) throw new Error(sim.error);
    const r = await applyGameCallOutcome(sim.briefingId, briefingQueries.getByIdForUser(sim.briefingId, 1)!.transcript!, true, async () => { throw new Error('no network'); });
    expect(r).toMatchObject({ applied: true, reason: 'letter' });
    expect(door.doorView(1).letters[0].body).toContain('he shows up');
  });
});
