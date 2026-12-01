/**
 * Zone3 onboarding — the questionnaire a new player answers once, guided by their avatar, and the
 * starter plan built from those answers. Structure follows Finch's onboarding (sections with a
 * progress bar, one question per screen, emoji pill options, multi-select "support areas", a
 * generating screen, a pinned starter plan); the content is curated for Zone3: a daily call from
 * Edge, a town that grows from what you tell it. Pure data + pure functions; the screens live in
 * app/game/Onboarding.tsx and the answers are stored encrypted on game_players.
 */
export type QuestionKind = 'single' | 'multi';

export interface Option { id: string; label: string; emoji?: string; sub?: string }
export interface Question {
  id: string;
  kind: QuestionKind;
  title: string;
  subtitle?: string;
  options: Option[];
  /** Label of a "skip" link under the options (the answer is then omitted). */
  skip?: string;
  /** Sensitive answers are stored but never shown in the town or sent to the call model. */
  sensitive?: boolean;
}
export interface Section { id: string; label: string; questions: Question[] }

export const ONBOARDING_SECTIONS: Section[] = [
  { id: 'about', label: 'About you', questions: [
    { id: 'used', kind: 'single', title: 'Have you used Zone3 before?', options: [
      { id: 'first', label: 'No, this is my first time!', emoji: '🍼' },
      { id: 'fresh', label: "Yes, but I'm starting fresh", emoji: '☕' },
    ] },
    { id: 'age', kind: 'single', title: 'How old are you?', subtitle: 'This helps Edge pitch the calls right', options: [
      { id: 'u18', label: 'Under 18' }, { id: '18', label: '18-24' }, { id: '25', label: '25-34' }, { id: '35', label: '35-44' }, { id: '45', label: '45-54' }, { id: '55', label: '55-64' }, { id: '65', label: '65+' },
    ] },
    { id: 'gender', kind: 'single', title: "What's your gender?", skip: 'Prefer not to answer', options: [
      { id: 'm', label: 'Male' }, { id: 'f', label: 'Female' }, { id: 'nb', label: 'Non-binary' },
    ] },
  ] },
  { id: 'energy', label: 'Energy & activity', questions: [
    { id: 'sleep', kind: 'single', title: 'How long do you usually sleep at night?', options: [
      { id: 'lt5', label: 'Less than 5 hours', emoji: '😴' }, { id: '5to7', label: '5-7 hours', emoji: '🛏️' }, { id: '7to9', label: '7-9 hours', emoji: '🌙' }, { id: 'gt9', label: 'More than 9 hours', emoji: '🌞' },
    ] },
    { id: 'active', kind: 'single', title: 'How active are you during the day?', options: [
      { id: 'high', label: "I'm on the move most of the day", emoji: '🏃' },
      { id: 'mid', label: 'I balance being stationary with some movement', emoji: '🚶' },
      { id: 'low', label: "I don't move much and want to be more active", emoji: '🪑' },
      { id: 'limited', label: 'I have conditions that limit my movement', emoji: '🌻' },
    ] },
    { id: 'bed', kind: 'single', title: 'How easy is it for you to get out of bed?', options: [
      { id: 'easy', label: 'Very easy, I get up pretty quickly', emoji: '🐬' },
      { id: 'some', label: 'Sometimes easy, some days can be hard', emoji: '🎐' },
      { id: 'hard', label: 'Hard, I often struggle to get out of bed', emoji: '🧸' },
    ] },
  ] },
  { id: 'life', label: "How's life", questions: [
    { id: 'routine', kind: 'single', title: 'How happy are you with your current routine?', options: [
      { id: 'great', label: 'Completely, I take care of myself well', emoji: '🥳' },
      { id: 'ok', label: "Slightly, I'd like to see some improvements", emoji: '😌' },
      { id: 'bad', label: 'Not at all, I expect to see a major change', emoji: '😮' },
    ] },
    { id: 'overwhelm', kind: 'single', title: 'How often do you feel overwhelmed?', options: [
      { id: 'often', label: 'I feel overwhelmed several times a week', emoji: '😣' },
      { id: 'sometimes', label: 'I have a few stressful days each month', emoji: '🙁' },
      { id: 'rarely', label: 'I manage and overcome stress pretty well', emoji: '😌' },
    ] },
    { id: 'support', kind: 'single', title: 'How many people can you lean on for support in tough times?', options: [
      { id: '3plus', label: '3 or more', emoji: '🌳' }, { id: '2', label: '2', emoji: '🌿' }, { id: '1', label: '1', emoji: '🌱' }, { id: 'me', label: 'Just me', emoji: '🍃' },
    ] },
  ] },
  { id: 'areas', label: 'Support areas', questions: [
    { id: 'areas', kind: 'multi', title: 'What areas would you like support with?', options: [
      { id: 'sleep', label: 'Sleep better', emoji: '😴' },
      { id: 'focus', label: 'Boost focus and productivity', emoji: '🎯' },
      { id: 'stress', label: 'Manage stress and anxiety', emoji: '🏔️' },
      { id: 'move', label: 'Move more', emoji: '🚶' },
      { id: 'gratitude', label: 'Appreciate the good things', emoji: '🙏' },
      { id: 'connect', label: 'Connect with people', emoji: '🤝' },
      { id: 'create', label: 'Make time for creativity', emoji: '🎨' },
      { id: 'nourish', label: 'Eat and drink well', emoji: '💧' },
    ] },
    { id: 'stressors', kind: 'multi', title: 'What tends to overwhelm you the most?', options: [
      { id: 'load', label: 'Too many responsibilities', emoji: '🤹' },
      { id: 'perfection', label: 'Perfectionism and high expectations', emoji: '🔭' },
      { id: 'change', label: 'Major life changes', emoji: '🎢' },
      { id: 'health', label: 'Mental or physical health issues', emoji: '🕊️' },
      { id: 'relationships', label: 'Relationship issues', emoji: '💛' },
      { id: 'money', label: 'Money and work', emoji: '💸' },
      { id: 'screens', label: 'Screens and distractions', emoji: '📱' },
    ] },
    { id: 'challenges', kind: 'multi', sensitive: true, title: 'Do you live with any of these?', subtitle: 'Optional. Only used to shape your plan, never shown in town or on calls.', skip: 'Prefer not to say', options: [
      { id: 'adhd', label: 'ADHD', sub: 'Attention-deficit/hyperactivity' },
      { id: 'burnout', label: 'Burnout' },
      { id: 'depression', label: 'Depression' },
      { id: 'anxiety', label: 'Anxiety' },
      { id: 'bipolar', label: 'Bipolar disorder' },
      { id: 'ptsd', label: 'PTSD', sub: 'Post-traumatic stress' },
      { id: 'ocd', label: 'OCD', sub: 'Obsessive-compulsive' },
      { id: 'none', label: 'None of these' },
    ] },
  ] },
];

export const ALL_QUESTIONS: Question[] = ONBOARDING_SECTIONS.flatMap(s => s.questions);
export const questionById = (id: string): Question | undefined => ALL_QUESTIONS.find(q => q.id === id);

/** questionId → optionId (single) or optionId[] (multi). Skipped questions are absent. */
export type Answers = Record<string, string | string[]>;

/** Keep only known questions with known options; drop anything else (typed by the client). */
export function cleanAnswers(raw: unknown): Answers {
  const out: Answers = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const q of ALL_QUESTIONS) {
    const v = (raw as Record<string, unknown>)[q.id];
    const ok = (id: unknown): id is string => typeof id === 'string' && q.options.some(o => o.id === id);
    if (q.kind === 'single') { if (ok(v)) out[q.id] = v; }
    else if (Array.isArray(v)) { const ids = [...new Set(v.filter(ok))]; if (ids.length) out[q.id] = ids; }
  }
  return out;
}

/** Everything except skippable questions must be answered. */
export function missingAnswers(a: Answers): string[] {
  return ALL_QUESTIONS.filter(q => !q.skip && !(q.id in a)).map(q => q.id);
}

/** How a goal gets done: a call from the avatar asking `question` (or today's question when none), a photo, or a tap. */
export type GoalKind = 'call' | 'photo' | 'check';
/** `text` may contain {avatar}, replaced with the avatar's name in the UI. */
export interface Goal { id: string; emoji: string; text: string; kind: GoalKind; energy: number; question?: string }

const G = {
  call: { id: 'call', emoji: '📞', text: "Take {avatar}'s call", kind: 'call', energy: 3 },
  grateful: { id: 'grateful', emoji: '🙏', text: "Name three things you're grateful for", kind: 'call', energy: 3, question: 'What are three things you are grateful for today, big or small?' },
  upbringing: { id: 'upbringing', emoji: '🌱', text: 'Share one thing about how you grew up', kind: 'call', energy: 3, question: 'Tell me one thing about how you grew up that still shapes you today.' },
  walk: { id: 'walk', emoji: '🚶', text: 'Take a walk (snap something you see)', kind: 'photo', energy: 2 },
  meal: { id: 'meal', emoji: '🥗', text: 'Eat a healthy meal (photo it)', kind: 'photo', energy: 2 },
  happy: { id: 'happy', emoji: '😊', text: 'Do one thing that makes me happy (photo it)', kind: 'photo', energy: 2 },
  create: { id: 'create', emoji: '🎨', text: '10 minutes of making something (photo it)', kind: 'photo', energy: 2 },
  outside: { id: 'outside', emoji: '🌤️', text: 'Step outside for five minutes (photo the sky)', kind: 'photo', energy: 2 },
  photo: { id: 'photo', emoji: '📷', text: 'Take one photo of your day', kind: 'photo', energy: 2 },
  lightsOut: { id: 'lights_out', emoji: '🌙', text: 'Lights out 15 minutes earlier', kind: 'check', energy: 1 },
  getUp: { id: 'get_up', emoji: '🌅', text: 'Get out of bed and open a window', kind: 'check', energy: 1 },
  stretch: { id: 'stretch', emoji: '🦒', text: 'Take a stretch break', kind: 'check', energy: 1 },
  gentle: { id: 'gentle_move', emoji: '🌻', text: 'Two minutes of gentle movement', kind: 'check', energy: 1 },
  breaths: { id: 'breaths', emoji: '🍃', text: 'Take 3 deep breaths', kind: 'check', energy: 1 },
  message: { id: 'message', emoji: '💬', text: 'Check in on an old friend', kind: 'call', energy: 3, question: 'Who is someone you have been meaning to check in on? Tell me who they are and why they matter to you.' },
  focus: { id: 'focus', emoji: '🎯', text: 'One 25-minute focus block', kind: 'check', energy: 1 },
  water: { id: 'water', emoji: '💧', text: 'Drink a glass of water', kind: 'check', energy: 1 },
  teeth: { id: 'teeth', emoji: '🪥', text: 'Brush my teeth', kind: 'check', energy: 1 },
  face: { id: 'face', emoji: '🧼', text: 'Wash my face', kind: 'check', energy: 1 },
  bed: { id: 'bed', emoji: '🛏️', text: 'Make my bed', kind: 'check', energy: 1 },
  declutter: { id: 'declutter', emoji: '🧹', text: 'Clean my room', kind: 'check', energy: 1 },
  fold: { id: 'fold', emoji: '👕', text: 'Fold clothes', kind: 'check', energy: 1 },
  laundry: { id: 'laundry', emoji: '🧺', text: 'Wash clothes', kind: 'check', energy: 1 },
  plants: { id: 'plants', emoji: '🪴', text: 'Water the plants', kind: 'check', energy: 1 },
  stepOut: { id: 'step_out', emoji: '🚪', text: 'Step outside my home', kind: 'check', energy: 1 },
  pet: { id: 'pet', emoji: '🐾', text: 'Pet a dog or cat', kind: 'check', energy: 1 },
  sunlight: { id: 'sunlight', emoji: '☀️', text: 'Get five minutes of sunlight', kind: 'check', energy: 1 },
  putAway: { id: 'put_away', emoji: '📦', text: 'Put away one thing that is out of place (photo it)', kind: 'photo', energy: 2 },
  outOfBed: { id: 'out_of_bed', emoji: '🌅', text: 'Get out of bed (photo the view)', kind: 'photo', energy: 2 },
  shower: { id: 'shower', emoji: '🚿', text: 'Take a shower (photo the steam)', kind: 'photo', energy: 2 },
  clothes: { id: 'clothes', emoji: '🧥', text: 'Change clothes (photo the outfit)', kind: 'photo', energy: 2 },
  tomorrow: { id: 'tomorrow', emoji: '🌙', text: 'Set goals for tomorrow before bed', kind: 'call', energy: 3, question: 'Before you sleep: what are the two or three things that would make tomorrow a good day?' },
  survive: { id: 'survive', emoji: '🛡️', text: 'Survive the day', kind: 'call', energy: 3, question: 'You made it through today. Tell me what actually happened, the good and the hard parts.' },
} as const satisfies Record<string, Goal>;

export const GOAL_CATALOG: Goal[] = Object.values(G);
export const goalById = (id: string): Goal | undefined => GOAL_CATALOG.find(g => g.id === id);

export const STARTER_PLAN_MIN = 5;
export const STARTER_PLAN_MAX = 7;

/** The starter plan: easy daily goals chosen from the answers, always starting with the call. 5–7 goals. */
export function buildStarterPlan(a: Answers): Goal[] {
  const has = (q: string, id: string) => { const v = a[q]; return Array.isArray(v) ? v.includes(id) : v === id; };
  const picks: Goal[] = [G.call, G.walk];
  const add = (g: Goal) => { if (!picks.some(p => p.id === g.id)) picks.push(g); };
  if (has('sleep', 'lt5') || has('sleep', '5to7') || has('areas', 'sleep')) add(G.lightsOut);
  if (has('bed', 'hard')) add(G.getUp);
  if (has('overwhelm', 'often') || has('areas', 'stress') || has('challenges', 'anxiety') || has('challenges', 'burnout')) add(G.breaths);
  if (has('active', 'limited')) add(G.gentle); else if (has('active', 'low') || has('areas', 'move')) add(G.stretch);
  if (has('areas', 'focus') || has('challenges', 'adhd')) add(G.focus);
  if (has('areas', 'gratitude')) add(G.grateful);
  if (has('support', 'me') || has('support', '1') || has('areas', 'connect')) add(G.message);
  if (has('areas', 'create')) add(G.create);
  if (has('areas', 'nourish')) add(G.meal);
  if (has('routine', 'bad') || has('challenges', 'depression')) add(G.happy);
  if (has('stressors', 'screens')) add(G.outside);
  for (const g of [G.teeth, G.water, G.breaths, G.grateful, G.photo, G.happy, G.outside]) { if (picks.length >= STARTER_PLAN_MIN) break; add(g); }
  return picks.slice(0, STARTER_PLAN_MAX);
}

/** Answers minus the sensitive ones: what call prompts / the town may see later. */
export function nonSensitiveAnswers(a: Answers): Answers {
  const out: Answers = {};
  for (const [k, v] of Object.entries(a)) if (!questionById(k)?.sensitive) out[k] = v;
  return out;
}
