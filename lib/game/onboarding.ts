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
    { id: 'age', kind: 'single', title: 'How old are you?', options: [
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
    { id: 'challenges', kind: 'multi', sensitive: true, title: 'Do you live with any of these?', subtitle: 'Optional. Only used to shape your plan, never shown in the game or on calls.', skip: 'Prefer not to say', options: [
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

/** How a goal gets done: a call from the companion asking `question` (or today's question when none), a photo, or a tap. */
export type GoalKind = 'call' | 'photo' | 'check';
/**
 * Inventory tabs (Finch-style). "Suggested" is derived from the onboarding answers, not a stored category; "Mine" (the
 * player's own goals, `custom:<n>`) is a tab too, but no catalog goal carries it. Derrick (2026-12-03), from Finch's
 * list: easy wins, cleaning (tidy), calm (presence), connection (loved), gratitude, hygiene, movement (move), nutrition,
 * productivity, self-kindness (mind), sleep. The four that were missing are added with goals of their own.
 */
export type GoalCategory = 'easy' | 'sleep' | 'move' | 'loved' | 'presence' | 'tidy' | 'mind' | 'gratitude' | 'hygiene' | 'nutrition' | 'productivity' | 'mine';
export const GOAL_CATEGORIES: Array<{ id: GoalCategory; label: string; emoji: string }> = [
  { id: 'easy', label: 'Easy wins', emoji: '🐣' }, { id: 'hygiene', label: 'Hygiene', emoji: '🪥' }, { id: 'sleep', label: 'Sleep', emoji: '🌙' }, { id: 'move', label: 'Exercise', emoji: '🏃' },
  { id: 'nutrition', label: 'Nutrition', emoji: '🥗' }, { id: 'gratitude', label: 'Gratitude', emoji: '🙏' }, { id: 'loved', label: 'Loved ones', emoji: '💛' }, { id: 'presence', label: 'Presence', emoji: '🍃' },
  { id: 'tidy', label: 'Tidy up', emoji: '🧹' }, { id: 'productivity', label: 'Productivity', emoji: '🎯' }, { id: 'mind', label: 'Mind & heart', emoji: '🧠' },
];
/**
 * `text` may contain {avatar}, replaced with the companion's name in the UI. A player's own goal (lib/game/customGoals.ts)
 * is the same shape with `custom: true`, category 'mine' and `icon` (the set's icon they picked) in place of a mapping by id.
 */
export interface Goal { id: string; emoji: string; text: string; kind: GoalKind; energy: number; category: GoalCategory; question?: string; /** the icon's path, for a player's own goal */ icon?: string; custom?: true }

const G = {
  // ── easy wins ──
  call: { id: 'call', emoji: '📞', text: "Take {avatar}'s call", kind: 'call', energy: 3, category: 'easy' },
  survive: { id: 'survive', emoji: '🛡️', text: 'Survive the day', kind: 'call', energy: 3, category: 'easy', question: 'You made it through today. Tell me what actually happened, the good and the hard parts.' },
  caresPerson: { id: 'cares_person', emoji: '🧑', text: 'Name one person who cares for me', kind: 'call', energy: 3, category: 'easy', question: 'Who is one person who cares about you, and how can you tell?' },
  water: { id: 'water', emoji: '💧', text: 'Drink a glass of water', kind: 'check', energy: 1, category: 'easy' },
  warmDrink: { id: 'warm_drink', emoji: '🍵', text: 'Drink something warm', kind: 'check', energy: 1, category: 'easy' },
  teeth: { id: 'teeth', emoji: '🪥', text: 'Brush my teeth', kind: 'check', energy: 1, category: 'hygiene' },
  face: { id: 'face', emoji: '🧼', text: 'Wash my face', kind: 'check', energy: 1, category: 'hygiene' },
  stand10: { id: 'stand10', emoji: '🧍', text: 'Stand up for 10 seconds', kind: 'check', energy: 1, category: 'easy' },
  justBe: { id: 'just_be', emoji: '🐣', text: 'Just be, for one minute', kind: 'check', energy: 1, category: 'easy' },
  mirror: { id: 'mirror', emoji: '🪞', text: 'Look in the mirror and say "I can do it"', kind: 'check', energy: 1, category: 'easy' },
  stepOut: { id: 'step_out', emoji: '🚪', text: 'Step outside once', kind: 'check', energy: 1, category: 'easy' },
  breaths: { id: 'breaths', emoji: '🍃', text: 'Take 3 deep breaths', kind: 'check', energy: 1, category: 'easy' },
  outOfBed: { id: 'out_of_bed', emoji: '🌅', text: 'Get out of bed (photo the view)', kind: 'photo', energy: 2, category: 'easy' },
  photo: { id: 'photo', emoji: '📷', text: 'Take one photo of your day', kind: 'photo', energy: 2, category: 'easy' },
  // ── hygiene (2026-12-03) ──
  shower: { id: 'shower', emoji: '🚿', text: 'Take a shower (photo the steam)', kind: 'photo', energy: 2, category: 'hygiene' },
  clothes: { id: 'clothes', emoji: '🧥', text: 'Change clothes (photo the outfit)', kind: 'photo', energy: 2, category: 'hygiene' },
  floss: { id: 'floss', emoji: '🦷', text: 'Floss', kind: 'check', energy: 1, category: 'hygiene' },
  hair: { id: 'hair', emoji: '💇', text: 'Brush my hair', kind: 'check', energy: 1, category: 'hygiene' },
  skincare: { id: 'skincare', emoji: '🧴', text: 'Do my skincare', kind: 'check', energy: 1, category: 'hygiene' },
  nails: { id: 'nails', emoji: '💅', text: 'Trim my nails', kind: 'check', energy: 1, category: 'hygiene' },
  handsHome: { id: 'hands_home', emoji: '🫧', text: 'Wash my hands when I get home', kind: 'check', energy: 1, category: 'hygiene' },
  // ── sleep ──
  lightsOut: { id: 'lights_out', emoji: '🌙', text: 'Lights out 15 minutes earlier', kind: 'check', energy: 1, category: 'sleep' },
  getUp: { id: 'get_up', emoji: '🌅', text: 'Get out of bed and open a window', kind: 'check', energy: 1, category: 'sleep' },
  gratitudeSleep: { id: 'gratitude_sleep', emoji: '😊', text: 'A gratitude list before sleeping', kind: 'check', energy: 1, category: 'gratitude' },
  darkRoom: { id: 'dark_room', emoji: '🛌', text: 'Darken the room before bed', kind: 'check', energy: 1, category: 'sleep' },
  phoneAwayBed: { id: 'phone_away_bed', emoji: '📵', text: 'Phone away an hour before bed', kind: 'check', energy: 1, category: 'sleep' },
  warmScreen: { id: 'warm_screen', emoji: '🔅', text: 'Warm screen colours after dark', kind: 'check', energy: 1, category: 'sleep' },
  windDown: { id: 'wind_down', emoji: '🫖', text: 'A 10-minute wind-down before bed', kind: 'check', energy: 1, category: 'sleep' },
  sameWake: { id: 'same_wake', emoji: '⏰', text: 'Wake up at the same time', kind: 'check', energy: 1, category: 'sleep' },
  tomorrow: { id: 'tomorrow', emoji: '🌙', text: 'Set goals for tomorrow before bed', kind: 'call', energy: 3, category: 'sleep', question: 'Before you sleep: what are the two or three things that would make tomorrow a good day?' },
  // ── exercise ──
  walk: { id: 'walk', emoji: '🚶', text: 'Take a walk (snap something you see)', kind: 'photo', energy: 2, category: 'move' },
  longWalk: { id: 'long_walk', emoji: '🥾', text: 'A 20-minute walk (photo the turnaround point)', kind: 'photo', energy: 2, category: 'move' },
  stretch: { id: 'stretch', emoji: '🦒', text: 'Take a stretch break', kind: 'check', energy: 1, category: 'move' },
  gentle: { id: 'gentle_move', emoji: '🌻', text: 'Two minutes of gentle movement', kind: 'check', energy: 1, category: 'move' },
  squats: { id: 'squats', emoji: '🏋️', text: '5 squats', kind: 'check', energy: 1, category: 'move' },
  pushups: { id: 'pushups', emoji: '💪', text: '5 push-ups', kind: 'check', energy: 1, category: 'move' },
  jacks: { id: 'jacks', emoji: '⭐', text: '10 jumping jacks', kind: 'check', energy: 1, category: 'move' },
  crunches: { id: 'crunches', emoji: '🔥', text: '10 crunches', kind: 'check', energy: 1, category: 'move' },
  stairs: { id: 'stairs', emoji: '🪜', text: 'Take the stairs today', kind: 'check', energy: 1, category: 'move' },
  dance: { id: 'dance', emoji: '🕺', text: 'Dance to one whole song', kind: 'check', energy: 1, category: 'move' },
  yoga: { id: 'yoga', emoji: '🧘', text: 'Ten minutes of yoga (photo the mat)', kind: 'photo', energy: 2, category: 'move' },
  // ── loved ones ──
  message: { id: 'message', emoji: '💬', text: 'Check in on an old friend', kind: 'call', energy: 3, category: 'loved', question: 'Who is someone you have been meaning to check in on? Tell me who they are and why they matter to you.' },
  fondMemory: { id: 'fond_memory', emoji: '📖', text: 'Share a fond memory', kind: 'call', energy: 3, category: 'loved', question: 'Tell me a fond memory with someone you love. Where were you, and what made it stick?' },
  tellParent: { id: 'tell_parent', emoji: '👵', text: 'Tell a parent I love them', kind: 'check', energy: 1, category: 'loved' },
  thankSomeone: { id: 'thank_someone', emoji: '🥰', text: 'Thank someone who helped me', kind: 'check', energy: 1, category: 'loved' },
  helpingHand: { id: 'helping_hand', emoji: '🤝', text: 'Offer a helping hand to someone', kind: 'check', energy: 1, category: 'loved' },
  hug: { id: 'hug', emoji: '🫂', text: 'Give someone a hug', kind: 'check', energy: 1, category: 'loved' },
  familyTime: { id: 'family_time', emoji: '👨‍👩‍👧', text: 'Spend time with family (photo the moment)', kind: 'photo', energy: 2, category: 'loved' },
  pet: { id: 'pet', emoji: '🐾', text: 'Pet a dog or cat', kind: 'check', energy: 1, category: 'loved' },
  // ── presence ──
  outside: { id: 'outside', emoji: '🌤️', text: 'Step outside for five minutes (photo the sky)', kind: 'photo', energy: 2, category: 'presence' },
  sunlight: { id: 'sunlight', emoji: '☀️', text: 'Get five minutes of sunlight', kind: 'check', energy: 1, category: 'presence' },
  noticeThree: { id: 'notice_three', emoji: '👀', text: 'Notice three small things today', kind: 'call', energy: 3, category: 'presence', question: 'What are three small things you noticed today that you would usually walk past?' },
  trashWalk: { id: 'trash_walk', emoji: '🗑️', text: 'Pick up 5 pieces of trash on a walk (photo the haul)', kind: 'photo', energy: 2, category: 'presence' },
  noScroll: { id: 'no_scroll', emoji: '📵', text: 'No mindless scrolling today', kind: 'check', energy: 1, category: 'presence' },
  noYoutubeLate: { id: 'no_youtube_late', emoji: '🎥', text: 'No YouTube after 9 PM', kind: 'check', energy: 1, category: 'presence' },
  phoneFreeMeal: { id: 'phone_free_meal', emoji: '🍽️', text: 'One meal with the phone away', kind: 'check', energy: 1, category: 'presence' },
  moodSong: { id: 'mood_song', emoji: '🎵', text: 'Listen to a song that matches the mood I want', kind: 'check', energy: 1, category: 'presence' },
  sitStill: { id: 'sit_still', emoji: '🪑', text: 'Sit still for two minutes', kind: 'check', energy: 1, category: 'presence' },
  oneLine: { id: 'one_line', emoji: '✍️', text: 'Write one line about today', kind: 'check', energy: 1, category: 'presence' },
  // ── tidy up ──
  bed: { id: 'bed', emoji: '🛏️', text: 'Make my bed', kind: 'check', energy: 1, category: 'tidy' },
  declutter: { id: 'declutter', emoji: '🧹', text: 'Clean my room', kind: 'check', energy: 1, category: 'tidy' },
  fold: { id: 'fold', emoji: '👕', text: 'Fold clothes', kind: 'check', energy: 1, category: 'tidy' },
  laundry: { id: 'laundry', emoji: '🧺', text: 'Wash clothes', kind: 'check', energy: 1, category: 'tidy' },
  sheets: { id: 'sheets', emoji: '🧼', text: 'Wash the bed sheets', kind: 'check', energy: 1, category: 'tidy' },
  dishes: { id: 'dishes', emoji: '🍽️', text: 'Wash the dishes', kind: 'check', energy: 1, category: 'tidy' },
  trashOut: { id: 'trash_out', emoji: '🚮', text: 'Take out the trash', kind: 'check', energy: 1, category: 'tidy' },
  vacuum: { id: 'vacuum', emoji: '🌀', text: 'Vacuum one room', kind: 'check', energy: 1, category: 'tidy' },
  bathroom: { id: 'bathroom', emoji: '🚽', text: 'Clean the bathroom', kind: 'check', energy: 1, category: 'tidy' },
  plants: { id: 'plants', emoji: '🪴', text: 'Water the plants', kind: 'check', energy: 1, category: 'tidy' },
  putAway: { id: 'put_away', emoji: '📦', text: 'Put away one thing that is out of place (photo it)', kind: 'photo', energy: 2, category: 'tidy' },
  closet: { id: 'closet', emoji: '✨', text: 'Organize my closet (photo the result)', kind: 'photo', energy: 2, category: 'tidy' },
  desk: { id: 'desk', emoji: '🖥️', text: 'Clear my desk (photo it)', kind: 'photo', energy: 2, category: 'tidy' },
  // ── gratitude (2026-12-03) ──
  grateful: { id: 'grateful', emoji: '🙏', text: "Name three things you're grateful for", kind: 'call', energy: 3, category: 'gratitude', question:'What are three things you are grateful for today, big or small?' },
  gratefulOne: { id: 'grateful_one', emoji: '📝', text: "Write down one thing I'm grateful for", kind: 'check', energy: 1, category: 'gratitude' },
  thankOutLoud: { id: 'thank_out_loud', emoji: '🗣️', text: 'Say thank you to someone out loud', kind: 'check', energy: 1, category: 'gratitude' },
  goodMoment: { id: 'good_moment', emoji: '✨', text: 'Notice one good moment and hold it for ten seconds', kind: 'check', energy: 1, category: 'gratitude' },
  thankBody: { id: 'thank_body', emoji: '🫀', text: 'Thank my body for one thing it did today', kind: 'check', energy: 1, category: 'gratitude' },
  gratefulPhoto: { id: 'grateful_photo', emoji: '📸', text: "Photo one thing I'm grateful for today", kind: 'photo', energy: 2, category: 'gratitude' },
  // ── mind & heart ──
  upbringing: { id: 'upbringing', emoji: '🌱', text: 'Share one thing about how you grew up', kind: 'call', energy: 3, category: 'mind', question: 'Tell me one thing about how you grew up that still shapes you today.' },
  proud: { id: 'proud', emoji: '🏅', text: 'One thing I did well today', kind: 'call', energy: 3, category: 'mind', question: 'What is one thing you did well today, even a small one, and what made it possible?' },
  monthChallenge: { id: 'month_challenge', emoji: '📐', text: 'Set a personal challenge for the month', kind: 'call', energy: 3, category: 'mind', question: 'What is one personal challenge you want to take on this month, and what would the first step be?' },
  goodNews: { id: 'good_news', emoji: '📚', text: 'Read some good news', kind: 'check', energy: 1, category: 'mind' },
  learnOne: { id: 'learn_one', emoji: '💡', text: 'Learn one new thing', kind: 'check', energy: 1, category: 'mind' },
  happy: { id: 'happy', emoji: '😊', text: 'Do one thing that makes me happy (photo it)', kind: 'photo', energy: 2, category: 'mind' },
  create: { id: 'create', emoji: '🎨', text: '10 minutes of making something (photo it)', kind: 'photo', energy: 2, category: 'mind' },
  // ── productivity (2026-12-03) ──
  focus: { id: 'focus', emoji: '🎯', text: 'One 25-minute focus block', kind: 'check', energy: 1, category: 'productivity' },
  topThree: { id: 'top_three', emoji: '🗒️', text: 'Plan my top three for today', kind: 'check', energy: 1, category: 'productivity' },
  putOff: { id: 'put_off', emoji: '🐸', text: "Do the one thing I keep putting off", kind: 'check', energy: 1, category: 'productivity' },
  oneReply: { id: 'one_reply', emoji: '📨', text: "Answer one message I've been avoiding", kind: 'check', energy: 1, category: 'productivity' },
  realBreak: { id: 'real_break', emoji: '☕', text: 'Take a real break away from the screen', kind: 'check', energy: 1, category: 'productivity' },
  timer15: { id: 'timer_15', emoji: '⏱️', text: 'Set a timer and work for 15 minutes', kind: 'check', energy: 1, category: 'productivity' },
  // ── nutrition (2026-12-03) ──
  meal: { id: 'meal', emoji: '🥗', text: 'Eat a healthy meal (photo it)', kind: 'photo', energy: 2, category: 'nutrition' },
  breakfast: { id: 'breakfast', emoji: '🍳', text: 'Eat breakfast', kind: 'check', energy: 1, category: 'nutrition' },
  fruit: { id: 'fruit', emoji: '🍎', text: 'Eat a piece of fruit', kind: 'check', energy: 1, category: 'nutrition' },
  veg: { id: 'veg', emoji: '🥦', text: 'Eat some vegetables', kind: 'check', energy: 1, category: 'nutrition' },
  waterFirst: { id: 'water_first', emoji: '🚰', text: 'A glass of water before my first coffee', kind: 'check', energy: 1, category: 'nutrition' },
  cookHome: { id: 'cook_home', emoji: '🍲', text: 'Cook one meal at home (photo it)', kind: 'photo', energy: 2, category: 'nutrition' },
} as const satisfies Record<string, Goal>;

export const GOAL_CATALOG: Goal[] = Object.values(G);
export const goalById = (id: string): Goal | undefined => GOAL_CATALOG.find(g => g.id === id);

export const STARTER_PLAN_MIN = 5;
export const STARTER_PLAN_MAX = 7;

/**
 * The starter plan: always STARTER_PLAN_MAX (7) daily goals, starting with the call. The rules pick from the answers;
 * whatever room is left is filled with small check-off goals from the categories the answers point at (sleep, movement,
 * loved ones, presence, tidy, mind), then gentle defaults. Derrick (2026-12-02): a new player should start with a full list.
 */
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
  const fill: Goal[] = [];
  for (const c of answerCategories(a)) for (const g of GOAL_CATALOG.filter(g => g.category === c && g.kind === 'check').slice(0, 3)) fill.push(g);
  fill.push(G.teeth, G.water, G.breaths, G.grateful, G.photo, G.happy, G.outside, G.sunlight, G.oneLine, G.bed);
  for (const g of fill) { if (picks.length >= STARTER_PLAN_MAX) break; add(g); }
  return picks.slice(0, STARTER_PLAN_MAX);
}

/** The goal categories a set of answers points at, most relevant first (shared by the plan fill and the Suggested tab). */
export function answerCategories(a: Answers): GoalCategory[] {
  const has = (q: string, id: string) => { const v = a[q]; return Array.isArray(v) ? v.includes(id) : v === id; };
  const cats: GoalCategory[] = [];
  if (has('sleep', 'lt5') || has('sleep', '5to7') || has('areas', 'sleep')) cats.push('sleep');
  if (has('active', 'low') || has('active', 'limited') || has('areas', 'move')) cats.push('move');
  if (has('support', 'me') || has('support', '1') || has('areas', 'connect')) cats.push('loved');
  if (has('overwhelm', 'often') || has('areas', 'stress') || has('stressors', 'screens')) cats.push('presence');
  if (has('routine', 'bad') || has('areas', 'home')) cats.push('tidy');
  if (has('areas', 'gratitude')) cats.push('gratitude');
  if (has('areas', 'focus')) cats.push('productivity');
  if (has('areas', 'nourish')) cats.push('nutrition');
  if (has('areas', 'create')) cats.push('mind');
  if (cats.length === 0) cats.push('easy');
  return cats;
}

/** The Suggested tab: the starter picks for these answers plus the categories the answers point at. Up to `n`, in that order. */
export function suggestedGoals(a: Answers, n = 10): Goal[] {
  const has = (q: string, id: string) => { const v = a[q]; return Array.isArray(v) ? v.includes(id) : v === id; };
  const out: Goal[] = [];
  const add = (g: Goal) => { if (!out.some(p => p.id === g.id)) out.push(g); };
  for (const g of buildStarterPlan(a)) add(g);
  for (const c of answerCategories(a)) for (const g of GOAL_CATALOG.filter(g => g.category === c && g.kind === 'check').slice(0, 3)) add(g);
  return out.slice(0, n);
}

/** Answers minus the sensitive ones: what call prompts / the town may see later. */
export function nonSensitiveAnswers(a: Answers): Answers {
  const out: Answers = {};
  for (const [k, v] of Object.entries(a)) if (!questionById(k)?.sensitive) out[k] = v;
  return out;
}
