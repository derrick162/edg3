/**
 * Zone3 — how Orbit's thirty planet items are earned (Derrick, 2026-12-03; specs/zone3-orbit-items.md).
 *
 * Pure, zero I/O, client-safe. One rule per item, each rule one or more triggers:
 *   - from a call: the call's theme (the engine's classification) or a signal in what the player said (good news,
 *     looking after their health, being grateful for a person, the sky);
 *   - from goals: a goal, a goal category, a category three days running, a category's total, a full day;
 *   - from reflections: a tab, three in one week;
 *   - from being here: days with the guide, calls answered (a missed one never counts against you), energy earned, a friend invited.
 * `dueItems` reads a snapshot of the player and says which unowned items are earned now; `pickCallItem` picks the one item
 * a call earns (model's pick first, keywords as the fallback, "nothing this time" when nothing fits). The server side that
 * builds the snapshot and writes the rows is lib/game/planetAwards.ts.
 */
import { PLANET_ITEMS, THEMES, themeById, type PlanetItem } from './catalog';
import { goalById, type GoalCategory } from './onboarding';
import { reflectionById, type ReflectionCategory } from './reflections';
import { weatherMood } from './skyMood';

export type CallSignal = 'good_news' | 'self_care' | 'gratitude_person' | 'sky';

export type Trigger =
  | { kind: 'call_theme'; theme: string }
  | { kind: 'call_signal'; signal: CallSignal }
  | { kind: 'goal'; ids: readonly string[] }
  | { kind: 'goal_category'; category: GoalCategory }
  | { kind: 'goal_category_streak'; category: GoalCategory; days: number }
  | { kind: 'goal_category_total'; category: GoalCategory; count: number }
  | { kind: 'reflection_tab'; tab: ReflectionCategory }
  | { kind: 'reflections_in_week'; count: number }
  | { kind: 'full_day'; goals: number }
  | { kind: 'days_with'; days: number }
  | { kind: 'energy_total'; energy: number }
  /** answered calls in all; a missed call never resets it (Derrick, 2026-12-03: never punished for missing a call) */
  | { kind: 'calls_answered'; count: number }
  | { kind: 'invite' };

export interface EarnRule { item: string; triggers: Trigger[] }

/** Goals that mean "you got outside" (the plain "Step outside once" can be at night, so the card does not say daylight). */
export const DAYLIGHT_GOALS = ['step_out', 'outside', 'sunlight'] as const;
export const FULL_DAY_GOALS = 7;

export const EARN_RULES: EarnRule[] = [
  // ── Explore ──
  { item: 'dawn-helmet', triggers: [{ kind: 'call_signal', signal: 'good_news' }] },
  { item: 'dune-boots', triggers: [{ kind: 'goal_category_streak', category: 'move', days: 3 }] },
  { item: 'tide-map', triggers: [{ kind: 'call_theme', theme: 'travel' }] },
  { item: 'pocket-compass', triggers: [{ kind: 'reflection_tab', tab: 'big' }] },
  { item: 'field-lantern', triggers: [{ kind: 'reflection_tab', tab: 'night' }] },
  { item: 'rock-hammer', triggers: [{ kind: 'call_theme', theme: 'making' }] },
  { item: 'collecting-satchel', triggers: [{ kind: 'goal_category', category: 'tidy' }] },
  { item: 'star-chart', triggers: [{ kind: 'call_theme', theme: 'stars' }, { kind: 'call_signal', signal: 'sky' }] },
  { item: 'rope-and-clip', triggers: [{ kind: 'days_with', days: 7 }] },
  { item: 'rover-scooter', triggers: [{ kind: 'full_day', goals: FULL_DAY_GOALS }] },
  // ── Strength ──
  { item: 'thermal-cloak', triggers: [{ kind: 'goal_category_streak', category: 'sleep', days: 3 }] },
  { item: 'canteen', triggers: [{ kind: 'call_theme', theme: 'water' }] },
  { item: 'trail-rations', triggers: [{ kind: 'call_theme', theme: 'cooking' }, { kind: 'goal', ids: ['meal'] }] },
  { item: 'training-band', triggers: [{ kind: 'goal_category_total', category: 'move', count: 10 }] },
  { item: 'breathing-stone', triggers: [{ kind: 'reflection_tab', tab: 'calm' }, { kind: 'goal_category', category: 'presence' }] },
  { item: 'sun-visor', triggers: [{ kind: 'goal', ids: DAYLIGHT_GOALS }] },
  { item: 'medkit', triggers: [{ kind: 'call_signal', signal: 'self_care' }] },
  { item: 'bedroll', triggers: [{ kind: 'goal_category_total', category: 'sleep', count: 7 }] },
  { item: 'wrist-gauge', triggers: [{ kind: 'energy_total', energy: 25 }] },
  { item: 'steady-staff', triggers: [{ kind: 'calls_answered', count: 5 }] },
  // ── Connect ──
  { item: 'signal-beacon', triggers: [{ kind: 'goal', ids: ['message'] }] },
  // a loved-ones goal (tell a parent you love them, thank someone, a hug) earns the kettle too (Derrick, 2026-12-03: two
  // loved-ones goals ticked earned nothing of their own, so an older item arrived and read as the reward for them)
  { item: 'two-cup-kettle', triggers: [{ kind: 'call_theme', theme: 'people' }, { kind: 'goal_category', category: 'loved' }] },
  { item: 'lantern-table', triggers: [{ kind: 'call_signal', signal: 'gratitude_person' }] },
  { item: 'translator-pin', triggers: [{ kind: 'call_theme', theme: 'reading' }, { kind: 'goal', ids: ['learn_one', 'good_news'] }] },
  { item: 'message-bottle', triggers: [{ kind: 'invite' }] },
  { item: 'shore-radio', triggers: [{ kind: 'call_theme', theme: 'music' }] },
  { item: 'sketchbook', triggers: [{ kind: 'call_theme', theme: 'art' }, { kind: 'goal', ids: ['create'] }] },
  { item: 'journal', triggers: [{ kind: 'call_theme', theme: 'writing' }, { kind: 'goal', ids: ['one_line'] }] },
  { item: 'porch-lights', triggers: [{ kind: 'reflections_in_week', count: 3 }] },
  { item: 'kite', triggers: [{ kind: 'call_theme', theme: 'play' }, { kind: 'goal', ids: ['happy'] }] },
];

export function ruleFor(itemId: string): EarnRule | undefined { return EARN_RULES.find(r => r.item === itemId); }

/** The two sides of the rules: what a call can earn, and everything else (checked after goals, reflections, calls). */
const isCallTrigger = (t: Trigger): boolean => t.kind === 'call_theme' || t.kind === 'call_signal';
export const CALL_ITEMS: PlanetItem[] = PLANET_ITEMS.filter(i => ruleFor(i.id)?.triggers.some(isCallTrigger));

/** What a call earns, one line per item, for the model's prompt (slug: what the player must have said). */
export const CALL_RULE_LINES: Record<string, string> = {
  'dawn-helmet': 'the player shared a piece of good news: something got better, a relief, a weight lifted (someone recovering counts)',
  'tide-map': 'the player told you about a place: somewhere they have been, or somewhere they want to go',
  'rock-hammer': 'the player made or fixed something with their hands (building, repairing, woodwork, crafts, tinkering)',
  'star-chart': 'the player talked about the stars, the sky or the weather',
  'canteen': 'the player talked about water: the sea, swimming, rain, a lake, a river, a bath',
  'trail-rations': 'the player cooked a meal, or told you what they ate and who with',
  'medkit': 'the player looked after their health: rested when ill, kept an appointment, said no to too much',
  'two-cup-kettle': 'the player told you about someone they love (family, a partner, a close friend) without it being mainly good news or gratitude',
  'lantern-table': 'the player said what they are grateful for about a person',
  'translator-pin': 'the player learned something new, or read something and told you about it',
  'shore-radio': 'the player talked about a song, or music they have been listening to or playing',
  'sketchbook': 'the player talked about art, drawing, photos or something they made to look at',
  'journal': 'the player talked about writing, journaling, poems or letters',
  'kite': 'the player did something just for fun: games, play, a silly good time',
};

// ── calls ────────────────────────────────────────────────────────────────────────────────────────────────────────────

const WORD = (list: string[]) => new RegExp(`\\b(${list.join('|')})\\b`, 'i');
const GOOD_NEWS_RE = WORD(['good news', 'got better', 'getting better', 'is better(?! than)', 'feeling better', 'much better(?! than)', 'relief', 'relieved', 'recovered', 'recovering', 'remission', 'all clear', 'healed', 'went well', 'turned out (fine|okay|ok|well|great)', 'got the job', 'promoted', 'promotion', 'passed (my|the|an?|his|her|their) (\\w+ )?(exams?|tests?|class|course|interview|audition|inspection)', 'finally (did|got|made|finished|done)', '(came|back) home from (the )?hospital', 'out of (the )?hospital']);
const SELF_CARE_RE = WORD(['doctor', 'dentist', 'appointment', 'check-?up', 'therapist', 'therapy', 'physio', 'rested', 'took a (day|night) off', 'sick day', 'I said no', 'slept in', 'early night', 'medication', 'took it easy', 'stayed (home|in) (sick|to rest)', 'blood test', 'specialist']);
// a bare "thanks", "thank you" or "I appreciate it" is how calls end, not gratitude for a person (copy check 2026-12-19)
const GRATITUDE_RE = WORD(['grateful', 'thankful', 'appreciated? (?!it\\b|that\\b|you\\b|this\\b)\\w+', 'thank (him|her|them|god)', 'thanks to', 'gratitude', 'lucky to have']);
const PEOPLE_RE = WORD([...(themeById('people')?.keywords ?? []).map(k => k.replace(/\s+/g, '\\s+')), 'someone', 'person', 'him', 'her', 'them', 'he', 'she', 'they', 'everyone', 'colleague', 'coworker', 'neighbou?r', 'teacher', 'mentor']);

/** Which signals the player's words carry (keyword layer; the model does the real reading). */
export function callSignals(answer: string): CallSignal[] {
  const out: CallSignal[] = [];
  if (GOOD_NEWS_RE.test(answer)) out.push('good_news');
  if (GRATITUDE_RE.test(answer) && PEOPLE_RE.test(answer)) out.push('gratitude_person');
  if (SELF_CARE_RE.test(answer)) out.push('self_care');
  if (weatherMood(answer)) out.push('sky');
  return out;
}

/** The items a call's theme + signals could earn, most specific first: signals, then the theme's item. Owned or not. */
export function callItemCandidates(themeId: string, answer: string): string[] {
  const out: string[] = [];
  const bySignal: Record<CallSignal, string> = { good_news: 'dawn-helmet', gratitude_person: 'lantern-table', self_care: 'medkit', sky: 'star-chart' };
  for (const s of callSignals(answer)) out.push(bySignal[s]);
  for (const r of EARN_RULES) if (r.triggers.some(t => t.kind === 'call_theme' && t.theme === themeId) && !out.includes(r.item)) out.push(r.item);
  return out;
}

export function isCallItem(id: unknown): id is string { return typeof id === 'string' && CALL_ITEMS.some(i => i.id === id); }

/**
 * The one item a call earns, or null ("nothing this time"). `modelItem` is the model's pick (a slug, 'none', or undefined
 * when the model gave none): a valid unowned pick wins; 'none' is respected (the model read the whole answer against the
 * rules); otherwise the keyword candidates, first unowned. Every item is earned once, so a repeat theme earns nothing.
 */
export function pickCallItem(themeId: string, answer: string, owned: ReadonlySet<string>, modelItem?: unknown): string | null {
  if (isCallItem(modelItem) && !owned.has(modelItem)) return modelItem;
  if (modelItem === 'none') return null;
  return callItemCandidates(themeId, answer).find(id => !owned.has(id)) ?? null;
}

// ── goals, reflections, streaks, totals ──────────────────────────────────────────────────────────────────────────────

export interface PlayerSnapshot {
  /** today in the player's timezone, YYYY-MM-DD */
  today: string;
  /** every goal and reflection logged, any order (goal_id 'reflection:<id>' for reflections) */
  goalLog: ReadonlyArray<{ date: string; goal_id: string }>;
  /** the goals on today's list (bonus extras left out) */
  planIds: readonly string[];
  energy: number;
  /** days with the guide, 1 on the set-up day */
  daysWith: number;
  /** the player's own finished calls, newest first: 'answered' or 'missed' (calls still ringing and failed dials left out) */
  callStatuses: readonly string[];
  /** friends invited to the door (links made), ever */
  invites: number;
}

const dayNumber = (date: string): number => Math.round(Date.parse(`${date}T00:00:00Z`) / 86_400_000);

/** True when `dates` holds `n` consecutive calendar days (any run, so a streak kept before the rule shipped still counts). */
export function hasRunOfDays(dates: Iterable<string>, n: number): boolean {
  const days = [...new Set([...dates].filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)))].map(dayNumber).sort((a, b) => a - b);
  let run = 1;
  for (let i = 1; i < days.length; i++) { run = days[i] === days[i - 1] + 1 ? run + 1 : 1; if (run >= n) return true; }
  return n <= 1 && days.length > 0;
}

/** True when `count` of the dated rows fall inside one window of seven days. */
export function hasCountInWeek(dates: Iterable<string>, count: number): boolean {
  const days = [...dates].filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).map(dayNumber).sort((a, b) => a - b);
  for (let i = 0; i + count - 1 < days.length; i++) if (days[i + count - 1] - days[i] <= 6) return true;
  return false;
}

const categoryOf = (goalId: string): GoalCategory | null => goalById(goalId)?.category ?? null;
const reflectionTabs = (goalId: string): ReflectionCategory[] => goalId.startsWith('reflection:') ? (reflectionById(goalId.slice('reflection:'.length))?.categories ?? []) : [];

/** Does one non-call trigger fire for this snapshot? */
export function triggerFires(t: Trigger, s: PlayerSnapshot): boolean {
  switch (t.kind) {
    case 'call_theme': case 'call_signal': return false; // calls are judged by pickCallItem
    case 'goal': return s.goalLog.some(r => t.ids.includes(r.goal_id));
    case 'goal_category': return s.goalLog.some(r => categoryOf(r.goal_id) === t.category);
    case 'goal_category_streak': return hasRunOfDays(s.goalLog.filter(r => categoryOf(r.goal_id) === t.category).map(r => r.date), t.days);
    case 'goal_category_total': return s.goalLog.filter(r => categoryOf(r.goal_id) === t.category).length >= t.count;
    case 'reflection_tab': return s.goalLog.some(r => reflectionTabs(r.goal_id).includes(t.tab));
    case 'reflections_in_week': return hasCountInWeek(s.goalLog.filter(r => r.goal_id.startsWith('reflection:')).map(r => r.date), t.count);
    case 'full_day': { const today = new Set(s.goalLog.filter(r => r.date === s.today).map(r => r.goal_id)); return s.planIds.length >= t.goals && s.planIds.every(id => today.has(id)); }
    case 'days_with': return s.daysWith >= t.days;
    case 'energy_total': return s.energy >= t.energy;
    case 'calls_answered': return s.callStatuses.filter(st => st === 'answered').length >= t.count;
    case 'invite': return s.invites > 0;
  }
}

/** Does one logged row (a goal id, or 'reflection:<id>') count toward this trigger? Calls, days, energy, invites: never. */
export function triggerMatchesRow(t: Trigger, goalId: string): boolean {
  switch (t.kind) {
    case 'goal': return t.ids.includes(goalId);
    case 'goal_category': case 'goal_category_streak': case 'goal_category_total': return categoryOf(goalId) === t.category;
    case 'reflection_tab': return reflectionTabs(goalId).includes(t.tab);
    case 'reflections_in_week': return goalId.startsWith('reflection:');
    default: return false;
  }
}

/**
 * What earned a goal- or reflection-earned item: the latest matching row in the log (Derrick, 2026-12-03: "I don't
 * think I tidied up a thing today"). Items are earned by anything in the history and handed over one at a time later,
 * so the card names the real goal and day instead of implying today. Null for items earned by days, energy, calls or
 * invites, and when nothing in the log matches.
 */
export function evidenceFor(itemId: string, log: ReadonlyArray<{ date: string; goal_id: string }>): { goalId: string; date: string } | null {
  const rows = [...log].sort((a, b) => a.date.localeCompare(b.date));
  let best: { goalId: string; date: string } | null = null;
  for (const t of ruleFor(itemId)?.triggers ?? []) {
    const hit = rows.filter(r => triggerMatchesRow(t, r.goal_id)).pop();
    if (hit && (!best || hit.date > best.date)) best = { goalId: hit.goal_id, date: hit.date };
  }
  return best;
}

/**
 * Due items with the ones the player's latest action earned first (the goal just ticked, the reflection a call just
 * finished), the rest in their order. Derrick (2026-12-03) ticked two loved-ones goals and was handed the Breathing stone,
 * owed from an older reflection: when what he just did earned something, that is what he should get.
 */
export function preferEarnedBy(due: readonly string[], justDone: readonly string[]): string[] {
  if (!justDone.length) return [...due];
  const earnedNow = (id: string) => (ruleFor(id)?.triggers ?? []).some(t => justDone.some(g => triggerMatchesRow(t, g)));
  return [...due.filter(earnedNow), ...due.filter(id => !earnedNow(id))];
}

/** Unowned items earned by this snapshot, in catalog order. */
export function dueItems(s: PlayerSnapshot, owned: ReadonlySet<string>): string[] {
  return PLANET_ITEMS.filter(i => !owned.has(i.id)).filter(i => (ruleFor(i.id)?.triggers ?? []).some(t => triggerFires(t, s))).map(i => i.id);
}

/** Themes a call can be classified into that earn nothing on their own (the player hears "nothing this time"). */
export const THEMES_WITHOUT_ITEM: string[] = THEMES.map(t => t.id).filter(id => !EARN_RULES.some(r => r.triggers.some(t => t.kind === 'call_theme' && t.theme === id)));
