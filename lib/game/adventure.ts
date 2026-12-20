/**
 * Zone3 Adventures (Derrick, 2026-12-03). From day 2, "Go on an adventure" sends the guide out into the planet for
 * about eight hours. She comes back with a story: a short one (about a minute) or the full one (about three minutes),
 * the player's choice, told in her own voice. Each story carries one insight that ties what the player is going through
 * (their own words from recent calls and goals) to what she is going through: it is Day N for both of them, she has
 * known them that many days, and she landed on this planet alone. The adventure type is random, never the same as the
 * last. Coming back is worth ADVENTURE_ENERGY, once, when the story is opened.
 */
import { whenSaid, dayAwareRule } from './dayAware';
import { gameQueries, userQueries, effectiveTimezone, type GameAdventure } from '../db';
import { avatarById, companionPersona } from './catalog';
import { playerLinesFromTranscript, timeOfDayFor } from './windowLine';
import { briefingQueries } from '../db';
import { todaysGoals, todayFor } from './goals';
import { type Reflector } from './reflection';
import { callReach, playerText } from './insights';
import { adventureClipFor } from './mode';

// Derrick, 2026-12-03: an adventure opens each day once the player has taken that day's call with their guide (the
// scheduled call or Call me now). It replaced "from day 2".
export const ADVENTURE_ENERGY = 2;
export const ADVENTURE_HOURS = 8;
export const ADVENTURE_GOAL_PREFIX = 'adventure:';
export type StoryLength = 'short' | 'full';

export interface AdventureType { id: string; /** "the glowing forest" (after "back from") */ label: string; /** the button and card: "Exploring a glowing forest" */ title: string; /** while she is out: the clip is always her walking the coast, so this says where she is walking to */ away: string; /** what the day out is like, for the story */ scene: string; /** the kind of insight it tends to carry */ leans: string }

export const ADVENTURE_TYPES: readonly AdventureType[] = [
  { id: 'forest', title: 'Exploring a glowing forest', label: 'the glowing forest', away: 'deep in a glowing forest past the far end of the beach',
    scene: 'You went into a forest where the trees glow faintly from inside, finding your own way in without a path, marking your way back with small stones.',
    leans: 'taking the first step without knowing the way, and trusting that a way back can be marked as you go' },
  { id: 'garden', title: 'Tending an alien garden', label: 'the walled garden up the coast', away: 'on the way to an old walled garden up the coast',
    scene: 'You worked in a walled garden somebody left behind long ago, clearing, watering and tying back plants you do not have names for yet, slow patient work with your hands.',
    leans: 'small daily care adding up, how nothing grows from one big push and everything grows from showing up again' },
  { id: 'flora', title: 'Cataloguing strange flora', label: 'the flora walk', away: 'looking for plants nobody has named yet',
    scene: 'You crouched over plants nobody has described before, drawing them, counting petals and leaves, giving them working names, noticing what you would have walked past.',
    leans: 'paying attention, what you notice when you slow down, and naming things so they stop being frightening' },
  { id: 'tidepool', title: 'Following the shore to a tide pool', label: 'the tide pool', away: 'following the shore to a tide pool at low water',
    scene: 'You followed the shore to a tide pool and waited for low water, then looked closely at what the sea had left behind in the rock: small creatures, shells, a whole quiet world.',
    leans: 'timing and rest, what surfaces when you stop pushing, and the tide going out so it can come back' },
  { id: 'ridge', title: 'Climbing to a ridge to see where the roads go', label: 'the ridge', away: 'heading up the coast toward the ridge',
    scene: 'You climbed to a ridge above the coast and sat up there looking at where the roads go, the room a small dot by the sea, the whole shape of the place laid out below you.',
    leans: 'perspective, how far someone has come since day one, and what is worth heading toward next' },
];
export const adventureTypeById = (id: string): AdventureType | undefined => ADVENTURE_TYPES.find(t => t.id === id);

/** Energy brings her home sooner (Derrick, 2026-12-03): 10 minutes off per energy point, counted live, never under an hour. */
export const ADVENTURE_MINUTES_PER_ENERGY = 10;
export const ADVENTURE_MIN_MS = 60 * 60_000;

/** When she is back, with the player's energy now: the base trip less 10 minutes a point, never under an hour (or the base, if shorter). */
export function effectiveEndsAt(startedAt: string, baseEndsAt: string, energy: number): Date {
  const start = parseIso(startedAt).getTime(), base = parseIso(baseEndsAt).getTime() - start;
  const floor = Math.min(base, ADVENTURE_MIN_MS);
  return new Date(start + Math.max(floor, base - Math.max(0, energy) * ADVENTURE_MINUTES_PER_ENERGY * 60_000));
}

/** Milliseconds an adventure lasts: eight hours, or ZONE3_ADVENTURE_MINUTES (dev and tests) when set. */
export function adventureDurationMs(): number {
  const m = Number(process.env.ZONE3_ADVENTURE_MINUTES);
  return Number.isFinite(m) && m > 0 ? m * 60_000 : ADVENTURE_HOURS * 3_600_000;
}

const toIso = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, 'Z');
const parseIso = (s: string) => new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z');

/** Day N: how many days the guide has known the player (the day they set up the game is day 1). */
export function daysTogetherFor(userId: number, now: Date = new Date()): number {
  const since = gameQueries.companionStats(userId).since;
  if (!since) return 1;
  const d = parseIso(since);
  return Number.isNaN(d.getTime()) ? 1 : Math.max(1, Math.floor((now.getTime() - d.getTime()) / 86_400_000) + 1);
}

/**
 * Pick the next adventure type: never the one before, and never the same walk on screen twice running when another
 * exists (Derrick, 2026-12-04: his second adventure walked the shore again; the forest has its own clip). `clipOf`
 * names the clip a type plays for this guide. Among what is left, places not visited yet come first, then random.
 */
export function pickAdventureType(previous: readonly string[], rand: () => number = Math.random, clipOf?: (typeId: string) => string): AdventureType {
  const last = previous[0];
  let pool = ADVENTURE_TYPES.filter(t => t.id !== last);
  if (clipOf && last) { const other = pool.filter(t => clipOf(t.id) !== clipOf(last)); if (other.length) pool = other; }
  const fresh = pool.filter(t => !previous.includes(t.id)); if (fresh.length) pool = fresh;
  return pool[Math.min(pool.length - 1, Math.floor(rand() * pool.length))];
}

export interface AdventureView {
  /** days together (1 on the set-up day) */ day: number;
  /** an answered call with the guide today, in the player's own zone (voicemail and very short calls do not count) */ calledToday: boolean;
  /** the local hour an adventure opens on its own, call or not (Derrick, 2026-12-04: "whatever is earlier") */ opensHour: number;
  /** the button: 'go' (can start now), 'locked' (before 10 AM and no call yet today), 'out' (she is out), 'back' (back, story not opened), 'done' (one went out today; again tomorrow) */
  status: 'go' | 'locked' | 'out' | 'back' | 'done';
  current: { id: number; typeId: string; title: string; label: string; away: string; startedAt: string; /** when she is back, energy counted */ endsAt: string; /** minutes the player's energy takes off the trip */ soonerMinutes: number; back: boolean; opened: boolean; /** the player put the story away ("Archive story"); it lives in the guide's Adventures list */ archived: boolean } | null;
  energy: number;
}

function viewOf(a: GameAdventure, now: Date, energy: number) {
  const t = adventureTypeById(a.type_id);
  const end = effectiveEndsAt(a.started_at, a.ends_at, energy);
  const sooner = Math.round((parseIso(a.ends_at).getTime() - end.getTime()) / 60_000);
  return { id: a.id, typeId: a.type_id, title: t?.title ?? 'An adventure', label: t?.label ?? 'the planet', away: t?.away ?? 'somewhere along the coast', startedAt: a.started_at, endsAt: toIso(end), soonerMinutes: sooner, back: end.getTime() <= now.getTime(), opened: !!a.opened_at, archived: !!a.archived_at };
}

/** An adventure opens each day after the call with the guide, or at 10 AM in the player's own time, whichever comes first (Derrick, 2026-12-04). */
export const ADVENTURE_OPENS_HOUR = 10;

function zoneOf(userId: number): string {
  const u = userQueries.findById(userId);
  return u ? effectiveTimezone(u) : 'UTC';
}

/** The date in the player's own zone. */
function localDay(userId: number, d: Date): string {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: zoneOf(userId), year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); } catch { return d.toISOString().slice(0, 10); }
}

/** The hour (0 to 23) in the player's own zone. */
function localHour(userId: number, d: Date): number {
  try { return Number(new Intl.DateTimeFormat('en-GB', { timeZone: zoneOf(userId), hour: '2-digit', hourCycle: 'h23' }).format(d)) % 24; } catch { return d.getUTCHours(); }
}

/** Whether the player took a call with their guide on that date: answered, and not a voicemail menu or a few words (the Insights rule). Friends' door calls never count. */
export function answeredCallOn(userId: number, date: string): boolean {
  return gameQueries.getCallsForDate(userId, date).some(c => {
    if (c.status !== 'answered') return false;
    const b = c.briefing_id ? briefingQueries.getByIdForUser(c.briefing_id, userId) : undefined;
    return callReach(playerText(b?.transcript ?? ''), null) === null;
  });
}

export function adventureStateFor(userId: number, now: Date = new Date()): AdventureView {
  const day = daysTogetherFor(userId, now);
  const today = localDay(userId, now);
  const calledToday = answeredCallOn(userId, today);
  const latest = gameQueries.latestAdventure(userId);
  const current = latest ? viewOf(latest, now, gameQueries.getEnergy(userId)) : null;
  let status: AdventureView['status'] = calledToday || localHour(userId, now) >= ADVENTURE_OPENS_HOUR ? 'go' : 'locked';
  if (current) {
    if (!current.back) status = 'out';
    else if (!current.opened) status = 'back';
    else if (localDay(userId, parseIso(current.startedAt)) === today) status = 'done';   // one adventure a day
  }
  return { day, calledToday, opensHour: ADVENTURE_OPENS_HOUR, status, current, energy: ADVENTURE_ENERGY };
}

export type StartResult = { ok: true; view: AdventureView } | { ok: false; error: string };

/** "Go on an adventure": one at a time, once a day, after that day's call or from 10 AM. `durationMs` is for dev builds only (the route gates it). */
export function startAdventure(userId: number, rand: () => number = Math.random, now: Date = new Date(), durationMs = adventureDurationMs()): StartResult {
  const v = adventureStateFor(userId, now);
  if (v.status === 'locked') return { ok: false, error: "Take today's call first, or wait until 10 AM" };
  if (v.status === 'out') return { ok: false, error: 'Already out on an adventure' };
  if (v.status === 'back') return { ok: false, error: 'Open the story from the last one first' };
  if (v.status === 'done') return { ok: false, error: 'One adventure a day. Again tomorrow' };
  const guide = gameQueries.getPlayer(userId)?.avatar_id;
  const t = pickAdventureType(gameQueries.recentAdventureTypes(userId, ADVENTURE_TYPES.length), rand, id => adventureClipFor(guide, id).src);
  gameQueries.createAdventure(userId, t.id, toIso(now), toIso(new Date(now.getTime() + durationMs)));
  gameQueries.recordEvent(userId, 'adventure_started', { type: t.id, minutes: Math.round(durationMs / 60_000) });
  return { ok: true, view: adventureStateFor(userId, now) };
}

// ── the archive (Derrick, 2026-12-03): every story heard, listed on the guide's screen under Adventures ──

export interface ArchivedStory { id: number; typeId: string; title: string; startedAt: string; short: string; full: string; voice: { short: boolean; full: boolean } }

export function adventureArchiveFor(userId: number): { count: number; stories: ArchivedStory[] } {
  const stories: ArchivedStory[] = [];
  for (const r of gameQueries.heardAdventureStories(userId)) {
    let s: Partial<AdventureStory> = {};
    try { s = JSON.parse(r.story ?? '{}') as Partial<AdventureStory>; } catch { continue; }
    if (!s.full || !s.short) continue;
    stories.push({ id: r.id, typeId: r.type_id, title: adventureTypeById(r.type_id)?.title ?? 'An adventure', startedAt: r.started_at, short: s.short, full: s.full, voice: { short: !!r.has_voice_short, full: !!r.has_voice_full } });
  }
  return { count: gameQueries.countAdventures(userId), stories };
}

/** "Archive story": the story leaves the room (it stays in the guide's Adventures list). */
export function archiveAdventureStory(userId: number, id: number): boolean {
  const ok = gameQueries.archiveAdventure(userId, id);
  if (ok) gameQueries.recordEvent(userId, 'adventure_archived', { id });
  return ok;
}

// ── the story ──

export interface AdventureStory { full: string; short: string; insight: string }

export interface StoryContext {
  firstName: string; avatarName: string; persona: string; day: number; type: AdventureType; timeOfDay: string;
  calls: Array<{ date: string; question: string; said: string[] }>;
  goals: Array<{ text: string; done: boolean; custom?: boolean }>;
  /** the player's local date, YYYY-MM-DD */
  today?: string;
  /** the player's local date the trip started (a story can be opened the next morning, or days later) */ wentOn?: string;
  /** about how many hours the trip took, energy counted (one to eight) */ hoursOut?: number;
}

export function storyContextFor(userId: number, adventure: GameAdventure, now: Date = new Date()): StoryContext {
  const user = userQueries.findById(userId);
  const player = gameQueries.getPlayer(userId);
  const calls = gameQueries.recentCalls(userId, 12).filter(c => c.status === 'answered').slice(0, 3).map(c => {
    const b = c.briefing_id ? briefingQueries.getByIdForUser(c.briefing_id, userId) : undefined;
    return { date: c.call_date, question: c.question_text, said: playerLinesFromTranscript(b?.transcript, 600) };
  });
  let goals: StoryContext['goals'] = [];
  try { goals = todaysGoals(userId).goals.map(g => ({ text: g.text, done: g.done, ...(g.custom ? { custom: true } : {}) })); } catch { /* no plan yet */ }
  return {
    firstName: (user?.name ?? '').split(' ')[0] || 'friend', avatarName: (player && avatarById(player.avatar_id)?.name) || 'your guide', persona: companionPersona(player?.avatar_id),
    day: daysTogetherFor(userId, now), type: adventureTypeById(adventure.type_id) ?? ADVENTURE_TYPES[0], timeOfDay: timeOfDayFor(now, user ? effectiveTimezone(user) : 'UTC'), calls, goals, today: todayFor(userId),
    wentOn: localDay(userId, parseIso(adventure.started_at)),
    hoursOut: Math.max(1, Math.round((effectiveEndsAt(adventure.started_at, adventure.ends_at, gameQueries.getEnergy(userId)).getTime() - parseIso(adventure.started_at).getTime()) / 3_600_000)),
  };
}

export function buildAdventureStoryPrompt(ctx: StoryContext): { system: string; user: string } {
  const { firstName, avatarName, day } = ctx;
  const system = `You are ${avatarName}, ${firstName}'s guide. You live in a quiet room by the sea on a planet you landed on alone, ${day === 1 ? 'today' : day === 2 ? 'yesterday' : `${day - 1} days ago`}, the same day ${firstName} and you first met. ${ctx.persona} You speak plainly and warmly, like a friend, in the first person. Never use an em dash or a semicolon. Never call yourself an avatar or a character. Never promise to remember, note, follow up or call. Never state anything about ${firstName}'s life that they did not tell you; if you know little, say little.`;
  const calls = ctx.calls.length
    ? `What ${firstName} told you on your recent phone calls (newest first):\n${ctx.today ? `${dayAwareRule(firstName, ctx.today)}\n` : ''}${ctx.calls.map(c => `- ${ctx.today ? whenSaid(c.date, ctx.today) : c.date}, you asked "${c.question}". They said: ${c.said.length ? c.said.map(s => `"${s}"`).join(' / ') : '(nothing recorded)'}`).join('\n')}`
    : `You have not had a real phone call with ${firstName} yet, so you know almost nothing about their days. Do not invent anything they said.`;
  const goals = ctx.goals.length ? `Their list today: ${ctx.goals.map(g => `${g.text}${g.custom ? ' (a goal they wrote themselves)' : ''}${g.done ? ' (done)' : ''}`).join('; ')}.` : '';
  // the story is told when the player opens it, which can be a day or more after the trip, and energy can make the trip
  // as short as an hour (copy check 2026-12-20: it always said "today" and "you spent the day")
  const sameDay = !ctx.wentOn || !ctx.today || ctx.wentOn === ctx.today;
  const went = sameDay ? 'Today you went out on an adventure' : `You went out on an adventure ${whenSaid(ctx.wentOn!, ctx.today!)}, and ${firstName} is only hearing about it now, so never say it happened today`;
  const long = ctx.hoursOut ? ` You were out for about ${ctx.hoursOut === 1 ? 'an hour' : `${ctx.hoursOut} hours`}; never make the trip sound longer than that.` : '';
  const user = [
    `It is Day ${day}. You have known ${firstName} for ${day === 1 ? 'one day' : `${day} days`}, and you have been on this planet exactly that long. ${went}: ${ctx.type.title.toLowerCase()}. ${ctx.type.scene}${long} It is ${ctx.timeOfDay} now and you are back in the room.`,
    calls, goals,
    `Tell ${firstName} the story of your trip out there, in your own voice, as if they just walked in. Concrete and specific: what you saw, what went wrong, what you did with your hands, one small moment you keep thinking about. Say "Day ${day}" out loud at least once, and say how long you have known them. Somewhere in the story, one insight, and only one: tie something ${firstName} is actually going through (their own words from the calls or their list, lightly, in your voice) to something you went through on this trip or to landing here alone. This adventure leans toward ${ctx.type.leans}. If you know nothing specific about them yet, tie the insight to the simple fact that you are both new here and both showing up.`,
    `Write two versions of the same story with the same insight. FULL: 380 to 450 words, about three minutes aloud, four or five short paragraphs. SHORT: 120 to 150 words, about one minute aloud, one or two paragraphs. Plain words, short sentences, no lists, no headings, no stage directions, no quotation marks around your own speech.`,
    `Reply with JSON only, no other text: {"full": "...", "short": "...", "insight": "one sentence, the insight in plain words"}`,
  ].filter(Boolean).join('\n\n');
  return { system, user };
}

/** Tidy one version of the story: no dashes, no stage directions, paragraphs kept, capped. */
export function cleanStoryText(raw: string, maxChars: number): string {
  let t = raw.replace(/\r/g, '').replace(/\s*[—–]\s*/g, ', ').replace(/;/g, ',').replace(/\*[^*\n]*\*/g, '').replace(/\[[^\]\n]*\]/g, '');
  t = t.split(/\n{2,}/).map(p => p.replace(/\s*\n\s*/g, ' ').replace(/ {2,}/g, ' ').replace(/\s+([,.!?])/g, '$1').trim()).filter(Boolean).join('\n\n').trim();
  if (t.length > maxChars) { const cut = t.slice(0, maxChars); const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? ')); t = end > maxChars * 0.4 ? cut.slice(0, end + 1) : cut.trimEnd() + '.'; }
  return t;
}

/** The model's reply as a story, or null when it is not usable. */
export function parseStory(raw: string): AdventureStory | null {
  const m = raw.match(/\{[\s\S]*\}/);
  if (!m) return null;
  let j: unknown;
  try { j = JSON.parse(m[0]); } catch { return null; }
  if (!j || typeof j !== 'object') return null;
  const o = j as Record<string, unknown>;
  if (typeof o.full !== 'string' || typeof o.short !== 'string') return null;
  const full = cleanStoryText(o.full, 3200), short = cleanStoryText(o.short, 1100);
  const insight = typeof o.insight === 'string' ? cleanStoryText(o.insight, 240) : '';
  if (full.split(/\s+/).length < 150 || short.split(/\s+/).length < 50) return null;
  if (/\bavatar\b/i.test(full + short + insight)) return null;
  return { full, short, insight };
}

/** When the model is unavailable: a story per type, true to the day (it names the day and the type, nothing about the player it cannot know). */
export function fallbackStory(ctx: StoryContext): AdventureStory {
  const { firstName, day, type } = ctx;
  const known = day === 1 ? 'one day' : `${day} days`;
  const opening = `${firstName}, you are back. Day ${day}. I have known you for ${known}, and that is exactly how long I have been on this planet, so you and I are the same age here.`;
  const body: Record<string, string[]> = {
    forest: [
      `I went into the glowing forest. There is no path, so I made one: a small stone every twenty steps, so I could find my way back to you. The trees light up from the inside after a while, pale green, like they are thinking.`,
      `I got turned around once and stood very still until I could see my last stone. That was the whole trick. Not knowing the way, and going anyway, and leaving something behind me so I could come home.`,
      `I thought about you out there. Most days do not come with a path either. You put one stone down, then the next. That is all I did out there, and it got me back to this chair.`,
    ],
    garden: [
      `Somebody left a walled garden up the coast, a long time ago. I worked in it, pulling what was choking the beds, carrying water from the stream, tying things back up that had fallen over. I do not know most of the plants' names.`,
      `Nothing I did there looks like much. You cannot see a garden change in a day. But I know what I did, and next time it will be a little easier to do it again.`,
      `That is the thing I brought back for you, ${firstName}. Small care, again and again, is what grows anything. Not one big push. Just showing up at the beds.`,
    ],
    flora: [
      `I was down on my knees in the grass with a notebook, drawing plants nobody has drawn before. Counting petals, counting leaves, giving each one a working name so it stops being a strange thing and starts being a known thing.`,
      `The funny part is how much I had walked past. Once I slowed down, the same ten metres of ground had thirty things in it. I had been stepping over all of them on my way somewhere.`,
      `So here is what I noticed for you. When you slow down enough to name what is in front of you, it gets smaller and friendlier. That works on plants. I think it works on days too.`,
    ],
    tidepool: [
      `I followed the shore until I found a pool in the rocks, and then I had to wait. The water was too high. There was nothing to do but sit on the warm rock and let the tide make up its own mind.`,
      `When it finally went out, the pool was full. Small creatures, shells, a whole quiet world that had been there the whole time under the water. I would have missed all of it if I had pushed on instead of waiting.`,
      `That is what I keep thinking about, ${firstName}. The tide goes out so it can come back in. Some of what you are waiting for only shows when you stop pushing for a while.`,
    ],
    ridge: [
      `I climbed a long way, up the back of the coast to a ridge where you can see where all the roads go. From up there this room is a small dot by the sea, and I could see the whole shape of the place I landed in.`,
      `What surprised me was how far the dot was from where I started. You do not feel it on the way up. You only see it when you turn around.`,
      `So turn around for a second with me. Day ${day}. Look at where you were on day one. I think you have come further than it feels like from inside the climb.`,
    ],
  };
  const paras = body[type.id] ?? body.forest;
  const close = `I am glad to be back in the chair. Thank you for being here when I got in.`;
  const full = [opening, ...paras, close].join('\n\n');
  const short = [opening, paras[paras.length - 1]].join('\n\n');
  const insight = paras[paras.length - 1].split(/(?<=[.!?])\s+/).slice(-2).join(' ');
  return { full, short, insight };
}

async function defaultStoryModel(system: string, user: string): Promise<string> {
  const Anthropic = (await import('@anthropic-ai/sdk')).default;
  const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const res = await anthropic.messages.create({ model: 'claude-haiku-4-5-20251001', max_tokens: 1600, system, messages: [{ role: 'user', content: user }] });
  const block = res.content[0];
  return block && block.type === 'text' ? block.text : '';
}

export type StoryResult = { ok: true; id: number; typeId: string; title: string; label: string; story: AdventureStory; fromModel: boolean; /** first open: energy awarded */ gained: number; energy: number } | { ok: false; error: string };

/** The story of the latest adventure, written once she is back (then cached); opening it the first time earns ADVENTURE_ENERGY. */
export async function adventureStoryFor(userId: number, reflect?: Reflector, now: Date = new Date()): Promise<StoryResult> {
  const a = gameQueries.latestAdventure(userId);
  if (!a) return { ok: false, error: 'No adventure yet' };
  if (effectiveEndsAt(a.started_at, a.ends_at, gameQueries.getEnergy(userId)).getTime() > now.getTime()) return { ok: false, error: 'Still out on an adventure' };
  const t = adventureTypeById(a.type_id) ?? ADVENTURE_TYPES[0];
  let story: AdventureStory | null = null; let fromModel = false;
  const cached = gameQueries.getAdventureStory(userId, a.id);
  if (cached) { try { const j = JSON.parse(cached) as AdventureStory & { fromModel?: boolean }; if (j.full && j.short) { story = { full: j.full, short: j.short, insight: j.insight ?? '' }; fromModel = !!j.fromModel; } } catch { /* rewrite below */ } }
  if (!story) {
    const ctx = storyContextFor(userId, a, now);
    const model = reflect ?? (process.env.ANTHROPIC_API_KEY ? defaultStoryModel : null);
    if (model) {
      try { const { system, user } = buildAdventureStoryPrompt(ctx); story = parseStory(await model(system, user)); fromModel = !!story; }
      catch (e) { console.warn('[game] adventure story failed:', e instanceof Error ? e.message : e); }
    }
    if (!story) story = fallbackStory(ctx);
    gameQueries.setAdventureStory(userId, a.id, JSON.stringify({ ...story, fromModel }));
  }
  let gained = 0;
  if (gameQueries.markAdventureOpened(userId, a.id)) {
    if (gameQueries.logGoal(userId, todayFor(userId), `${ADVENTURE_GOAL_PREFIX}${a.id}`, 'check', a.id)) { gained = ADVENTURE_ENERGY; gameQueries.addEnergy(userId, gained); }
    gameQueries.recordEvent(userId, 'adventure_opened', { id: a.id, type: a.type_id, fromModel, energy: gained });
  }
  return { ok: true, id: a.id, typeId: a.type_id, title: t.title, label: t.label, story, fromModel, gained, energy: gameQueries.getEnergy(userId) };
}
