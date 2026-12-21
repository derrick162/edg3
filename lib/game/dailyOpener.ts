/**
 * Zone3 — the daily opener (Derrick, 2026-12-03, after Finch's day screen): the first time the room is opened on a
 * given day it shows "Day N", one introspective line, a square picture with the day's inspiration on it, and the
 * energy ask ("Help Orbit fill up on energy today. It brings her home from exploring sooner."), then Start today.
 *
 * Thirty days of content; day 31 starts the cycle again. Nothing here names a count ("two weeks in"), because the
 * Day N line above carries that. Client-safe, no I/O. Pictures: public/game/daily/dayNN.jpg (square, 768 px:
 * Derrick's thirty alien sea-and-sky photos with the ringed planet, 2026-12-03, mixed so neighbouring days differ).
 */
import { pronounsFor } from './pronouns';
export interface DailyOpener {
  /** the line under "Day N": introspective, never a weekday pun */ title: string;
  /** the daily inspiration on the picture, first person */ line: string;
  /** the picture behind the line */ picture: string;
}

const TITLES: readonly string[] = [
  'Begin where you are.',
  'Notice what is already here.',
  'One honest hour is enough.',
  'Slow is still forward.',
  'Rest is part of the work.',
  'You can start before you feel ready.',
  'Small things, done, add up.',
  'Let today be simple.',
  'What matters most today?',
  'Keep what helps. Set down the rest.',
  'Attention is a kind of care.',
  'Nothing to prove today.',
  'A quiet start is a good start.',
  'You do not have to do it alone.',
  'Make room for what you want.',
  'One thing at a time.',
  'Tired is information, not failure.',
  'Say the true thing, gently.',
  'Finish one small loop.',
  'Hold the plan loosely.',
  'The next step is enough.',
  'Breathe first. Then decide.',
  'Leave a little slack in the day.',
  'Start the thing you keep avoiding, briefly.',
  'What would make today feel done?',
  'Kindness counts inward too.',
  'Look at how far you have come.',
  'Protect the morning.',
  'Let the day meet you halfway.',
  'You showed up. That counts.',
];

const LINES: readonly string[] = [
  'I can begin without being ready.',
  'I let today be smaller than my plans.',
  'I give one thing my whole attention.',
  'I am allowed to rest before I am exhausted.',
  'I notice what went right, not only what is left.',
  'I can be tired and still be on my way.',
  'I keep my promises to myself in small ways.',
  'I do not need the whole path, only the next step.',
  'I treat my energy as something worth protecting.',
  'I can ask for help without owing an apology.',
  'I leave space in my day for being a person.',
  'I let good enough be good enough today.',
  'I can change my mind when I learn something new.',
  'I speak to myself the way I would to a friend.',
  'I let myself finish things imperfectly.',
  'I notice when I am rushing, and I slow down.',
  'I can sit with a hard feeling without fixing it right away.',
  'I choose what gets my morning.',
  'I am building something, even on quiet days.',
  'I can stop when something is done, not when I am empty.',
  'I say the true thing, kindly.',
  'I trust that small steps are real steps.',
  'I let today be what it is.',
  'I make room for one thing I enjoy.',
  'I do not have to earn my rest.',
  'I can do the next right thing and leave the rest.',
  'I keep what helps and set the rest down.',
  'I let myself be a beginner again.',
  'I notice who I am becoming.',
  'I showed up, and that counts.',
];

export const DAILY_OPENER_DAYS = 30;

/** The opener for the player's day N (1-based; day 31 wraps to day 1). */
export function dailyOpener(day: number): DailyOpener {
  const i = ((Math.max(1, Math.floor(day)) - 1) % DAILY_OPENER_DAYS + DAILY_OPENER_DAYS) % DAILY_OPENER_DAYS;
  return { title: TITLES[i], line: LINES[i], picture: `/game/daily/day${String(i + 1).padStart(2, '0')}.jpg` };
}


/** "Help Orbit fill up on energy today. It brings her home from exploring sooner." */
export function energyAsk(avatarId: string, avatarName: string): string {
  const who = pronounsFor(avatarId).him;   // Orbit her, Vinyl him, anyone else them
  // copy check 2026-12-21: energy is never needed to go out (any day the player sends her); it brings her home sooner
  return `Help ${avatarName} fill up on energy today. It brings ${who} home from exploring sooner.`;
}

/** The player's local calendar day, for "seen today" (device clock; the opener is per device, like the chat-hidden flag). */
export function localDayKey(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
