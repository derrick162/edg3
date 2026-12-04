/**
 * Zone3 Home — Reflections: guided calls with your companion. Each reflection is a short phone
 * conversation the companion leads: one opening question, a few beats to bring in when they fit
 * (in the companion's own words, built on what the player actually said), and a closing thought.
 * Organised in six tabs; a reflection can sit in more than one. Pure data, client-safe.
 */

export type ReflectionCategory = 'night' | 'calm' | 'deep' | 'energize' | 'morning' | 'big';
export const REFLECTION_CATEGORIES: Array<{ id: ReflectionCategory; label: string; emoji: string; blurb: string }> = [
  { id: 'night', label: 'Night', emoji: '🌙', blurb: 'Wind the day down' },
  { id: 'calm', label: 'Calm', emoji: '🫧', blurb: 'Slow, easy conversations' },
  { id: 'deep', label: 'Deep dives', emoji: '🌊', blurb: 'Longer, guided work' },
  { id: 'energize', label: 'Energize', emoji: '🔥', blurb: 'Lift the mood' },
  { id: 'morning', label: 'Morning', emoji: '🌅', blurb: 'Start the day on purpose' },
  { id: 'big', label: 'Big picture', emoji: '🔭', blurb: 'Zoom out' },
];

export interface Reflection {
  id: string; emoji: string; title: string;
  /** the headline question the companion opens with */
  opener: string;
  /** beats to bring in when they fit, in the companion's own words */
  beats: string[];
  /** the spirit of the wrap-up, said in the companion's own words */
  close: string;
  categories: ReflectionCategory[];
  /** ⚡ earned when the call is answered */
  energy: number;
  /** a longer guided piece (five beats, worth more) */
  deep?: boolean;
  /** shown in the Reflections tab from this day with the guide (1 on the set-up day); absent = from the start */
  opensOnDay?: number;
}

/** "How I've grown" (Derrick, 2026-12-03): the player looks back on how they have grown since starting. A milestone of its own; it opens on day 14, when there is something to look back on. */
export const GROWN_REFLECTION_ID = 'how_grown';
export const GROWN_OPENS_ON_DAY = 14;

const R = (id: string, emoji: string, title: string, categories: ReflectionCategory[], opener: string, beats: string[], close: string, deep = false): Reflection =>
  ({ id, emoji, title, categories, opener, beats, close, energy: deep ? 5 : 3, deep });

export const REFLECTIONS: Reflection[] = [
  // ── looking back (opens on day 14) ──
  { ...R(GROWN_REFLECTION_ID, '🌱', "How I've grown", ['big', 'deep'],
    'Think back to when we first started talking. What feels different about you now, even a little?',
    ['What were you carrying back then that feels lighter now, or that you carry differently?', 'Is there something you do now, most days, that you did not do back then?', 'When did you first notice the change? What was happening?', 'What would the you from back then think, hearing you say this?', 'What is one thing you want to keep growing from here?'],
    'You have come further than it feels from the inside. Growth is quiet like that, and you just said it out loud.', true), opensOnDay: GROWN_OPENS_ON_DAY },
  // ── night / calm: winding down ──
  R('work_cooldown', '🧊', 'Work cooldown', ['night', 'calm'],
    'How did today at work feel next to a normal day last week?',
    ['What was the one moment today that took the most out of you?', 'Was there anything you did today that nobody noticed but you?', 'What is one thing from today you can put down now, so it does not come to bed with you?'],
    'Work is done for today. Whatever is left can wait for the version of you that has slept.'),
  R('thoughts_dump', '📝', 'Thoughts dump', ['calm', 'night'],
    'What is sitting on your mind right now, big or small?',
    ['Which of those is the loudest one, if you had to pick?', 'Is that a thing you can do something about, or a thing you can only carry?', 'If you said it out loud to a friend, what would they say back?'],
    'You got it out of your head and into the air. That is usually the whole trick.'),
  R('mood_log', '🩵', 'Mood check', ['calm', 'night', 'morning'],
    'If your mood right now were weather, what would it be?',
    ['When did it turn into that, roughly? What was happening?', 'Where do you feel it in your body?', 'Has this weather shown up a lot lately, or is today unusual?'],
    'Noticing the weather does not change it, but it stops it from running the day in secret.'),
  R('feel_better', '🤩', 'Feel better', ['night', 'energize'],
    'What was the most alive you felt today, even for a minute?',
    ['Who was there, or were you on your own?', 'What exactly was happening in that minute? Walk me through it.', 'Could you give yourself a little more of that tomorrow?'],
    'That minute counted. The day was not nothing, because that happened in it.'),
  R('vulnerability', '🥲', 'Moment of vulnerability', ['night', 'calm'],
    'Is there something that has been chipping at your confidence lately?',
    ['When did you first notice it?', 'Is that a voice from inside you, or someone else\'s voice you picked up?', 'What would you say to a friend who told you the exact same thing?'],
    'Thank you for telling me the real version. It takes more strength to say that than to hide it.'),
  R('regroup', '🕰️', 'Regroup time', ['night', 'calm'],
    'What knocked you off balance most recently?',
    ['What did it touch, exactly? What mattered about it?', 'What did you do right after, and did it help?', 'What would help you regroup tonight, even a little?'],
    'Getting knocked over is not the story. Getting back up slowly is.'),
  R('gratitude_jar', '😊', 'Gratitude jar', ['night', 'energize'],
    'What is one way your life turned out better than you expected?',
    ['Who had a hand in that?', 'What did you expect instead, back then?', 'Is there a small one from this week too, something that just went right?'],
    'That goes in the jar. You can take it out and look at it on a worse day.'),
  R('happiness_magnifier', '🔍', 'Happiness magnifier', ['night', 'energize'],
    'Tell me one good thing that happened today, in as much detail as you can.',
    ['What did it look like, sound like, smell like?', 'What was going through your head while it was happening?', 'Who would you want to tell about it, if anyone?'],
    'That is what savouring is. You just made a good thing last twice as long.'),
  R('affection', '😍', 'Affection practice', ['night', 'energize'],
    'What is a recent moment with family or someone close that you can appreciate?',
    ['What did they do, exactly? Small things count.', 'Did you tell them? What would you say if you did?', 'What do they get from you that they probably do not say out loud?'],
    'Appreciation that gets said out loud is worth double. Maybe tell them tomorrow.'),
  R('today_learned', '💡', 'Today I learned', ['night', 'morning'],
    'What is one thing you learned today, useful or completely useless?',
    ['How did you come across it?', 'Does it change anything, or is it just a good fact to have?', 'Who is the one person you would want to tell?'],
    'A day with one new thing in it was not a wasted day.'),
  R('honest_reviews', '⭐', 'Honest reviews', ['night', 'calm', 'big'],
    'What have you watched, read, eaten or tried lately, and what did you honestly think of it?',
    ['What was the best part, and what did not land?', 'Would you recommend it to anyone? Who?', 'What does liking it, or not, say about you right now?'],
    'Opinions are a window into what you value. Keep having them.'),
  R('first_impressions', '👀', 'First impressions', ['night', 'big'],
    'What is something new you tried recently, and how did it actually feel?',
    ['Was it what you expected, or did it surprise you?', 'Which part were you nervous about beforehand?', 'Would you do it again, and what would you change?'],
    'New things are how the map gets bigger. You added to yours.'),
  R('meal_time', '🍽️', 'Meal time', ['night', 'morning'],
    'What made a meal today stand out, if anything did?',
    ['Who did you eat it with, or was it just you?', 'Did you actually taste it, or eat it while thinking about something else?', 'What is a meal you are looking forward to?'],
    'Food is one of the few things you get to enjoy three times a day. Worth paying attention to.'),
  R('spending', '💸', 'Spending habits', ['night', 'morning', 'big'],
    'What is one small thing that would help you feel more in control of your spending?',
    ['Where does money leak out without you noticing?', 'What was a purchase lately that was actually worth it?', 'Is there a feeling that tends to come right before you spend?'],
    'Control is not about spending less on everything. It is about spending on purpose.'),
  R('hot_takes', '🌶️', 'Hot takes', ['night', 'energize', 'morning'],
    'Give me an opinion you hold that most people around you would push back on.',
    ['How did you come to think that?', 'Has anyone ever changed your mind on it, even a little?', 'Is there a version of the opposite view you can respect?'],
    'I like that you actually think about things. Keep arguing with yourself.'),
  R('opinions', '⚖️', 'Opinions', ['night', 'calm', 'morning', 'big'],
    'Settle a silly debate for me: is a hot dog a sandwich, and what is your ruling on leggings as pants?',
    ['Okay, now one you actually care about. What is a small thing people get wrong?', 'Who in your life disagrees with you the most, and do you enjoy it?', 'When was the last time you were sure and then turned out wrong?'],
    'Low stakes opinions are good practice for the high stakes ones.'),
  R('past_romances', '💘', 'Past romances', ['night', 'morning', 'big'],
    'Who was your first real crush, and what did you like about them?',
    ['Did they know? What happened?', 'What did that teach you about what you want?', 'Is there anything you would tell the version of you who had that crush?'],
    'First crushes are embarrassing and important in equal measure. Thank you for sharing yours.'),
  R('personal_mirror', '🪞', 'Personal mirror', ['night', 'calm', 'morning'],
    'Describe someone who is the exact opposite of you, in three words.',
    ['Which of those three would you secretly like a little of?', 'Now the flip side: what are three words for you, on a good day?', 'Who would you say actually sees you clearly?'],
    'Opposites tell you where your edges are. Now you know yours a bit better.'),
  R('parenting', '🌱', 'Parenting', ['night', 'morning', 'big'],
    'How important do you think it is for a kid to learn how to be bored?',
    ['What did you do with boredom when you were a kid?', 'What is one thing from how you were raised you would keep, and one you would change?', 'What do you hope a child in your life learns from watching you?'],
    'How we think about raising people says a lot about what we wish we had been given.'),
  R('deep_thoughts', '⛵', 'Deep thoughts', ['night', 'big'],
    'Do you think people are mostly kind underneath, or mostly out for themselves?',
    ['What is a moment that made you believe that?', 'Has anyone surprised you the other way?', 'Which way do you want to act, regardless of what is true?'],
    'Big questions do not need answers tonight. They just need visiting now and then.'),
  R('family', '👨‍👩‍👧', 'Family', ['night', 'morning', 'big'],
    'How did your grandparents shape the family you grew up in?',
    ['Is there a saying, a dish or a habit that came down from them?', 'What is something about them you only understood as an adult?', 'What from them do you want to carry forward?'],
    'You carry more of them than you know. Nice to say some of it out loud.'),
  R('daily_habits', '🪴', 'Daily habits', ['night', 'morning', 'energize'],
    'What is a small habit you used to have that quietly disappeared?',
    ['When did it fade, and what replaced it?', 'Do you miss it, or was it time?', 'Is there a tiny version of it you could pick back up this week?'],
    'Habits leave and come back. You get to choose which ones get an invitation.'),
  R('memory_lane', '🖼️', 'Memory lane', ['night', 'big'],
    'Of the things you set out to do this year, which one did you actually make the most progress on?',
    ['What made that one stick when others did not?', 'What is a smaller win from this year that nobody congratulated you for?', 'What do you want to remember about this year in ten years?'],
    'Progress rarely feels like progress while it is happening. Looking back, it was.'),
  R('nutrition', '🍎', 'Nutrition', ['night', 'morning', 'energize'],
    'What is one food you think is overrated, and one that deserves more credit?',
    ['What did you eat as a kid that you would never touch now, or still love?', 'What does eating well look like for you, honestly, not on paper?', 'What is one meal this week you could make a bit better?'],
    'Eating is not a test to pass. One good meal at a time is plenty.'),
  R('growth_mindset', '🌿', 'Growth mindset', ['night', 'morning', 'big'],
    'What tends to get in the way when you are making a decision?',
    ['Tell me about a decision you got right, and how you made it.', 'What does the stuck feeling look like, from the inside?', 'What is one decision you are circling right now?'],
    'Knowing how you get stuck is half of getting unstuck.'),
  R('childhood', '🧃', 'Childhood', ['night', 'morning'],
    'If you could sit down with your ten-year-old self for five minutes, what would you tell them?',
    ['What were they into back then? What did a good day look like?', 'What were they worried about that turned out fine?', 'What would they think of your life now?'],
    'That kid is still in there. Be a little kinder to them this week.'),
  R('teen_years', '🥨', 'Teen years', ['night', 'morning'],
    'How different were you in your early teens compared to your later teens?',
    ['What changed you? A person, a place, a thing that happened?', 'What did you believe then that you have let go of?', 'What from that time are you still a little proud of?'],
    'You have already changed a lot once. You can do it again.'),
  R('parents', '👪', 'Parents', ['night', 'morning'],
    'What is one thing you and your parents see completely differently?',
    ['Where do you think their view came from?', 'Have you ever actually talked about it with them, or just around it?', 'Is there anything you have come to agree with them on, over time?'],
    'Disagreeing with the people who raised you is part of becoming your own person.'),
  R('romantic_partners', '💝', 'Romantic partners', ['night', 'morning', 'big'],
    'Tell me about a moment you felt completely safe with a partner.',
    ['What did they do, or not do, that made it feel that way?', 'Is that something you give easily to others, or something you are still learning?', 'What does feeling safe with someone teach you about what you need?'],
    'Safe is underrated. It is the ground everything else grows in.'),
  R('living_fullest', '🪁', 'Living to the fullest', ['night', 'morning', 'big'],
    'How would you describe the best version of yourself?',
    ['When were you closest to that version? What was going on?', 'What gets between you and them on an ordinary day?', 'What is one small thing that version does that you could do tomorrow?'],
    'You already know who you are trying to be. That is most of the work.'),
  R('hypothetical', '🕵️', 'Hypothetical scenarios', ['night', 'energize', 'morning', 'big'],
    'If you won a huge amount of money, would you tell people or keep it quiet?',
    ['What is the first thing you would actually do with it, honestly?', 'Who would you tell first, and who would you be nervous about telling?', 'What would stay exactly the same?'],
    'Hypotheticals are a sneaky way of finding out what you value. You just told me a few.'),

  // ── energize ──
  R('hype_machine', '🔥', 'Hype machine', ['energize'],
    'What did you look forward to today?',
    ['Did it live up to it? What was the best bit?', 'What is one thing you are looking forward to this week?', 'Who makes things more fun just by being there?'],
    'Having something to look forward to is a skill. You are good at it.'),
  R('confidence_booster', '😎', 'Confidence booster', ['energize'],
    'Who is someone you think of as confident, and what do they do that reads as confidence?',
    ['Is any of that something you already do and do not give yourself credit for?', 'When were you last confident, even for a moment?', 'What is one small confident thing you could try tomorrow?'],
    'Confidence is mostly borrowed and then grown. You can borrow some from them.'),
  R('affirmation', '🌱', 'Affirmation of the day', ['energize'],
    'What is one sentence you would want to believe about yourself today?',
    ['Where did that come from? What makes it hard to believe?', 'What is one piece of evidence that it is at least a little true?', 'Say it once more, slower, as if you meant it.'],
    'I heard it. The town heard it. Now you have to let it be true for a day.'),
  R('friendships', '👯', 'Friendships', ['energize', 'morning', 'big'],
    'What is the scariest or silliest thing you ever did with a friend for fun?',
    ['What is that friend like? Are you still in touch?', 'What do your friends come to you for?', 'Who have you been meaning to call?'],
    'Friendships run on stories like that. Go make one more.'),
  R('fun_times', '😂', 'Fun times', ['energize', 'big'],
    'What was the funniest moment this past week?',
    ['Who was there? Did they find it as funny as you did?', 'What kind of thing always gets you laughing?', 'When did you last laugh until it hurt?'],
    'Laughing is proof the week had something good in it.'),

  // ── morning ──
  R('observe_body', '🧘', 'Observe your body', ['morning'],
    'Take a breath and tell me: where in your body do you feel today so far?',
    ['Is there anywhere that is tight or heavy? Anywhere that feels light?', 'What does your body seem to want right now: rest, movement, food, air?', 'What is one small thing you can give it in the next hour?'],
    'Your body talks all day. You just spent a minute listening. That counts.'),
  R('morning_reflection', '🌼', 'Morning reflection', ['morning'],
    'How is the day going so far?',
    ['What is the one thing today that matters most?', 'What is likely to get in the way, and how will you handle it?', 'What would make tonight feel like a good day?'],
    'You just gave today a shape. Go live it.'),
  R('sleep_reflection', '😴', 'Sleep reflection', ['morning'],
    'How did you wind down before bed last night, and how did you sleep?',
    ['What was the last thing you did before closing your eyes?', 'What tends to steal your sleep: screens, thoughts, timing?', 'What is one thing you could do differently tonight?'],
    'Good sleep starts in the evening. Now you know where tonight begins.'),
  R('perspective', '🔭', 'Perspective', ['morning', 'big'],
    'Will the things worrying you today still matter a year from now?',
    ['Which ones will, honestly? Those deserve your energy.', 'Which ones will you not even remember?', 'What is a worry from a year ago you have completely forgotten?'],
    'Most worries shrink when you hold them next to a year. The real ones stay. Those are the ones to work on.'),
  R('dream_diary', '🌌', 'Dream diary', ['morning'],
    'Did you dream last night? Could you tell it was a dream while it was happening?',
    ['What was the strangest detail?', 'Was anyone in it you know?', 'Do you have a dream that keeps coming back?'],
    'Dreams are the mind tidying up. Thanks for letting me see the mess.'),
  R('adulting', '🥑', 'Adulting', ['morning', 'big'],
    'Are you more emotionally open or more closed than you were as a younger person?',
    ['What changed that? A person, a loss, a win?', 'Who gets the open version of you?', 'Is there anywhere you would like to open up a little more?'],
    'Growing up is not about getting harder. You are figuring out where to be soft.'),
  R('inner_voice', '📖', 'Your inner voice', ['morning'],
    'When was the first time you told someone you loved them, and did you mean it?',
    ['What was going on in your life then?', 'How does the voice in your head talk to you about love now?', 'Who do you find easy to say it to today?'],
    'The words get easier with use. So does meaning them.'),

  // ── big picture ──
  R('weekly_forward', '✈️', 'Weekly look forward', ['big'],
    'What is one thing in your control that would make next week feel more energizing?',
    ['What drained you this week that you could trim?', 'What is one thing you would like to protect time for?', 'Who do you want to see?'],
    'Next week just got a little more on purpose.'),
  R('weekly_lookback', '🚂', 'Weekly lookback', ['big'],
    'What did you enjoy most from the past week?',
    ['What took more out of you than it should have?', 'What is one thing you did this week that past-you would be glad about?', 'What would you repeat next week?'],
    'A week has good things in it even when it was hard. You just found some.'),
  R('monthly_forward', '🚀', 'Monthly look forward', ['big'],
    'What do you expect next month to be like?',
    ['What is one thing you are hoping for, and one you are bracing for?', 'What would make it a good month, in one sentence?', 'What is the first small step toward that?'],
    'Months go better when you walk in with a picture of them. You have one now.'),
  R('monthly_lookback', '🗓️', 'Monthly lookback', ['big'],
    'What stands out from the past month?',
    ['What changed, even slightly, between the start of it and now?', 'What did you spend too much time on, and what not enough?', 'What is one thing from this month to carry forward?'],
    'Months disappear unless you look back at them. You just kept this one.'),
  R('yearly_forward', '🛸', 'Yearly look forward', ['big'],
    'What does an ideal next year look like for you?',
    ['Which part of that is already in motion?', 'What would you need to stop doing to make room for it?', 'Who do you want more of next year?'],
    'That is a direction, not a plan. Directions are enough to start walking.'),
  R('yearly_lookback', '🚄', 'Yearly lookback', ['big'],
    'What brought you joy this past year?',
    ['What is something hard this year that you handled better than you expected?', 'Who showed up for you?', 'What do you want to leave behind with this year?'],
    'You got through a whole year. Some of it was even good. That deserves saying.'),
  R('life_values', '💎', 'Life values', ['big'],
    'What is one thing that makes you feel genuinely fulfilled?',
    ['When did you last do it, or feel it?', 'What tends to crowd it out?', 'What is one way to make a little more room for it this month?'],
    'When you know what fills you up, you can stop pouring into things that do not.'),

  // ── deep dives: longer, guided ──
  R('triggers', '⏰', 'Managing your triggers', ['deep'],
    'Think of a recent moment that set you off, more than it should have. What happened?',
    ['Right before it hit, what did you notice in your body?', 'What was the story your mind told in that moment? Say it as plainly as you can.', 'What else might have been true, that the story left out?', 'What would a calmer version of you have done next?', 'Next time you feel the early signs, what is one tiny thing you could do first?'],
    'Triggers do not disappear, but the gap between the trigger and your reaction can grow. You just widened it a little.', true),
  R('savoring', '😌', 'Savoring pleasant moments', ['deep', 'morning'],
    'Pick one pleasant moment from the past few days, and tell me about it slowly.',
    ['Where were you, and what could you see and hear?', 'What did your body feel like in that moment?', 'What made it good: the people, the place, something inside you?', 'What is a sentence that captures it, like a caption?', 'When could you create a moment like that again?'],
    'You just lived that moment twice. That is what savouring does, and you can do it with anything good.', true),
  R('loved_one_compassion', '🤗', 'What would you say to a loved one?', ['deep'],
    'Think of something you have been hard on yourself about lately. What is it?',
    ['Now imagine someone you love came to you with the exact same thing. What would you say to them first?', 'What tone would you use with them?', 'What would you want them to understand about themselves?', 'Now say that to yourself, in the same words.', 'How does it feel to hear it aimed at you?'],
    'You are allowed to be on your own side. You just practised it.', true),
  R('loving_kindness', '❤️', 'Loving-kindness', ['deep', 'morning'],
    'Let us do a short kindness practice. Start with yourself: what is one wish you have for yourself today?',
    ['Now think of someone you love. What do you wish for them?', 'Now someone neutral, a stranger you crossed paths with. Wish them something too.', 'Now someone who is difficult for you. Can you find one small wish for them?', 'Finally, everyone in your town, everyone you know. One wish for all of them.'],
    'Kindness is a muscle. You just did a set, in every direction, including toward yourself.', true),
];

export const reflectionById = (id: string): Reflection | undefined => REFLECTIONS.find(r => r.id === id);
export const reflectionsIn = (category: ReflectionCategory): Reflection[] => REFLECTIONS.filter(r => r.categories.includes(category));

/** The prompt block that turns a call into this guided reflection (the companion still speaks in its own words). */
export function reflectionGuide(r: Reflection, firstName: string): string {
  const beats = r.beats.map((b, i) => `${i + 1}) ${b}`).join('\n');
  return `GUIDED REFLECTION: "${r.title}". ${firstName} chose this reflection on purpose, so lead it gently. Open with the headline question and listen. Then, when it feels natural, bring in these beats one at a time, in your own words, built on what ${firstName} actually said; skip any that do not fit, never read them like a list, never rush to the next one:
${beats}
When ${firstName} seems done${r.deep ? ' (this one can run a little longer than usual)' : ''}, wrap up in the spirit of: "${r.close}" (your own words), then the usual closing.`;
}
