import Anthropic from '@anthropic-ai/sdk';
import { format, startOfWeek } from 'date-fns';
import { userQueries, priorityQueries, memoryQueries, briefingQueries, taskQueries, factQueries, energyLogQueries, effectiveTimezone, openLoopQueries, calendarScoreQueries, briefingContextPackQueries, User, type Fact, type Task } from './db';
import type { calendar_v3 } from 'googleapis';
import { getCalendarEvents, getWeekEvents, getFullWeekEvents, formatEventsForBriefing, getFreeTimeSlots, getPastCalendarDays, getPastCalendarEvents, findNextFreeSlot } from './calendar';
import { detectCalendarPatterns, formatCalendarPatternsForBriefing } from './calendarPatterns';
import { computeTimeAllocation, formatTimeAllocationForBriefing } from './timeAllocation';
import { computeAlignment, detectHygieneFlags, isRoutineTitle } from './alignment';
import { computeFocusScore, formatFocusScoreForBriefing } from './focusScore';
import { computeCallStreak } from './streak';
import { linkEventsToFacts, extractAndUpsertFactsFromEmail } from './facts';
import { getUrgentOpenLoops, formatOpenLoopsForBriefing, extractAndUpsertOpenLoops, detectRecurringPatterns, formatRecurringPatternsForBriefing } from './openLoops';
import { buildMeetingContexts, formatMeetingContextsForBriefing } from './meetingContext';
import { getLatestRecovery, getLastSleep, getRecentStrain, getRecoveryHistory, getSleepHistory, getStrainHistory, whoopFreshnessNote, hasWhoopConnected, type WhoopRecovery, type WhoopSleep, type WhoopStrain } from './whoop';
import { getTradeSnapshot, formatTradeMonitorForBriefing } from './tradeMonitor';
import { computeWhoopTrends, formatTrendForBriefing, detectRecoveryDrop, formatRecoveryAlertForBriefing, computeWhoopBaselines, buildBaselineDeviationNote, buildCalendarActionFromRecovery } from './whoopTrends';
import { computeWhoopCorrelations, predictTomorrowRecoveryHint } from './whoopCorrelations';
import { topFacts, rankByMemoryScore } from './memorySalience';
import { selectReconfirmationFact, buildReconfirmationPromptBlock } from './factConfidence';
import { deriveEnergySignal, formatEnergyForBriefing } from './energy';
import { focusMilestoneQueries, dailyFocusQueries, performanceLogQueries } from './db';
// R31 — Clarity + Momentum score inputs (the briefing was computing Edge Score on only Focus+Energy).
import { calendarQueries, whoopQueries, getDb } from './db';
import { buildFocusProgress, formatFocusScoreboardForBriefing } from './focusProgress';
import { computeCalendarFit, type ClarityInputs, type MomentumInputs } from './calendarScore';
import { parseWorkSchedule, isWithinWorkHours, formatWorkHours, nextWorkDayName } from './workHours';
import { recommendFocusAreas, type FocusRecommendation } from './focusRecommendation';
import { getRecentEmailSignal } from './gmail';
import { derivePriorities, type DerivedPriorityProposal } from './priorityDerivation';
import { isImproveConsented } from './consent';
import { buildRelationshipContextBlock, syncPeopleProfiles } from './relationships';
import { peopleProfileQueries, patternCacheQueries, peopleModelQueries, type PeopleModel } from './db';
import {
  detectProductiveDayPattern,
  detectLightDayPattern,
  detectMeetingLoadRecoveryPattern,
  detectFocusWindowPattern,
  detectPriorityDriftPattern,
  pickBestPattern,
  formatPatternForBriefing,
  type PriorityWeek,
} from './patternMemory';
import { buildAccountabilitySnapshot, formatAccountabilityForBriefing, accountabilityBriefingInstruction, getReliabilitySignal } from './accountabilityMemory';
import { buildEpisodeMemoryBlock } from './episodeStore';
import { runHistoricalPatternDetection, getHistoricalPatterns } from './factPatterns';

async function getWeatherSummary(timezone: string): Promise<string> {
  try {
    // Extract city from timezone e.g. "America/Vancouver" → "Vancouver"
    const city = timezone.split('/').pop()?.replace(/_/g, '+') || 'Vancouver';
    const res = await fetch(`https://wttr.in/${city}?format=j1`, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) return '';
    const data = await res.json();
    const current = data.current_condition?.[0];
    if (!current) return '';
    const desc = current.weatherDesc?.[0]?.value || '';
    const tempC = current.temp_C;
    const feelsC = current.FeelsLikeC;
    return `${desc}, ${tempC}°C (feels like ${feelsC}°C) in ${city.replace(/\+/g, ' ')}`;
  } catch {
    return '';
  }
}

export function buildPersonalizationPromptBlock(factCount: number): string | null {
  if (factCount >= 3) return null;
  return `PERSONALIZATION SIGNAL: Only ${factCount} stored fact${factCount !== 1 ? 's' : ''} about this user — the briefing is running on minimal personal context. Instead of a standard focus question, close with ONE personal-context question to start building the moat: "Before I let you go — I'd love to understand you better. What's the challenge you feel most stuck on right now that we haven't tackled yet?" or "What's one thing happening in your life or work this week that I should know about?" Skip the forward-looking sentence. This replaces the standard closing question.`;
}

/**
 * M4-4: compact recall block for people with a stored social model who appear on today's
 * calendar (matched by name in event title or attendee name/email). Caps at 3. Pure; '' on no match.
 */
export function buildPeopleModelBlock(
  events: calendar_v3.Schema$Event[],
  models: PeopleModel[],
): string {
  if (!models.length || !events.length) return '';
  const haystacks: string[] = [];
  for (const e of events) {
    if (e.summary) haystacks.push(e.summary.toLowerCase());
    for (const a of e.attendees ?? []) {
      if (a.displayName) haystacks.push(a.displayName.toLowerCase());
      if (a.email) haystacks.push(a.email.toLowerCase());
    }
  }
  if (!haystacks.length) return '';

  const matched: PeopleModel[] = [];
  for (const m of models) {
    const name = m.person_name.trim().toLowerCase();
    if (name.length < 2) continue;
    const first = name.split(/\s+/)[0];
    if (haystacks.some(h => h.includes(name) || (first.length >= 3 && h.includes(first)))) {
      matched.push(m);
    }
    if (matched.length >= 3) break;
  }
  if (!matched.length) return '';

  const lines = matched
    .map(m => {
      const parts: string[] = [];
      if (m.goals) parts.push(m.goals);
      if (m.communication_style) parts.push(m.communication_style);
      if (m.relationship_state && m.relationship_state !== m.goals) parts.push(`last I knew: ${m.relationship_state}`);
      // R37 T2 — include the last-interaction texture so Edge can open on the relationship, not the event.
      if (m.last_interaction && m.last_interaction !== m.relationship_state) parts.push(`last time: ${m.last_interaction}`);
      return parts.length ? `- ${m.person_name}: ${parts.join(' · ')}` : '';
    })
    .filter(Boolean);
  if (!lines.length) return '';

  return `PEOPLE ON YOUR CALENDAR TODAY (social models — make ONE warm, specific recall about the most important person you're seeing today; weave it into section 2 or 3; never read the list aloud or dump all fields):\n${lines.join('\n')}`;
}

function extractCommitments(briefings: { user_response: string | null; scheduled_for: string }[]): string {
  const withResponses = briefings.filter(b => b.user_response).slice(0, 3);
  if (!withResponses.length) return '';
  return withResponses
    .map(b => `[${format(new Date(b.scheduled_for), 'MMM d')}] They said: "${b.user_response}"`)
    .join('\n');
}

// All anthropic.messages.create() calls in this file send user data to Anthropic for
// INFERENCE ONLY (required to power the briefing service). No data is submitted for
// training or improvement via these calls.
//
// IMPROVEMENT-DATA ENFORCEMENT: the only post-call storage path that accumulates user
// data for potential future improvement use is analyzeUserResponse() — specifically the
// 'transcript' and 'insight' memory writes. Those are now gated on isImproveConsented().
// Privacy Mode users still receive a full briefing (all inference paths run) but their
// call data is not written to the long-term memory corpus.
// See content/security-audit.md §"Data consent and Privacy Mode".
const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

async function sanitizeCalendarReferences(
  briefingText: string,
  todayEvents: any[],
  weekEvents: any[],
  timezone: string
): Promise<string> {
  // Build a set of real event titles (normalised)
  const allEvents = [...todayEvents, ...weekEvents];
  const realTitles = new Set(
    allEvents.map(e => (e.summary || '').replace(/^⚡\s*/, '').toLowerCase().trim())
  );

  // Ask Claude to remove any specific calendar event references that don't exist
  const anthropic_check = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
  const checkResult = await anthropic_check.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 1000,
    messages: [{
      role: 'user',
      content: `Review this briefing and remove any references to specific calendar events that are NOT in the provided event list. Replace with something neutral or just remove the sentence entirely.

ACTUAL CALENDAR EVENTS (these are the only real ones):
${realTitles.size > 0 ? Array.from(realTitles).map(t => `- ${t}`).join('\n') : 'No events today.'}

BRIEFING TO REVIEW:
${briefingText}

Rules:
- If the briefing mentions a specific event (e.g. "grocery prep", "meal prep", "morning walk", "drive to X") that is NOT in the event list above → remove that reference
- Keep all other content intact
- Do not change tone, structure, or any non-calendar content
- Return ONLY the corrected briefing text, nothing else`,
    }],
  });

  const checked = checkResult.content[0];
  if (checked.type !== 'text') return briefingText;

  const sanitized = checked.text.trim();
  if (sanitized.length < briefingText.length * 0.5) {
    // If too much was removed, something went wrong — return original
    console.log('[briefing] Sanitization removed too much, using original');
    return briefingText;
  }

  console.log('[briefing] Calendar references sanitized');
  return sanitized;
}

/**
 * Minimal spoken briefing returned when the main Anthropic generation call fails or times out.
 * Pure function — no DB or API calls — so it always succeeds and the scheduler call still goes out.
 */
export function buildFallbackBriefing(greeting: string, userName: string, calendarText: string, prioritiesText: string): string {
  const firstName = (userName || '').split(' ')[0] || userName;

  // Only surface upcoming (not already-past) events and strip [FLAG] brackets so TTS
  // reads cleanly — otherwise it literally reads "[ALREADY HAPPENED]" on the call.
  const upcomingLines = calendarText.trim()
    .split('\n')
    .filter(l => l.trim() && !l.includes('[ALREADY HAPPENED]'))
    .slice(0, 3)
    .map(l => l.replace(/^-\s*/, '').replace(/\[.*?\]/g, '').trim())
    .filter(Boolean);

  const calSection = upcomingLines.length > 0
    ? `Still ahead on your calendar: ${upcomingLines.join(', ')}.`
    : "Nothing else scheduled for today.";

  // Top 2 priorities only — listing all of them creates a wall of text for TTS.
  // R9 T2: strip [bracket descriptions] and truncate each to 5 words so TTS says
  // "Improve Runway" not "Improve Runway, sell unused items, rent the parking spot…".
  const topPrios = prioritiesText.trim() && prioritiesText !== 'No priorities set for this week.'
    ? prioritiesText
        .replace(/^\d+\.\s*/gm, '')
        .trim()
        .split('\n')
        .slice(0, 2)
        .map(p => p.replace(/\[.*?\]/g, '').trim().split(/\s+/).slice(0, 5).join(' '))
        .filter(Boolean)
    : [];
  const prioSection = topPrios.length > 0 ? `Top priorities this week: ${topPrios.join(', ')}.` : '';

  // R9 T2: no apologetic preamble — deliver the essentials silently. Announcing a
  // failure makes Edge sound broken; the fallback content is still complete.
  return `${greeting}, ${firstName}. ${calSection}${prioSection ? ' ' + prioSection : ''} What's most on your mind right now?`;
}

/**
 * Format Whoop recovery/sleep/strain into a compact briefing section string.
 * Returns null when all inputs are null (not connected or fetch failed) — callers
 * omit the health section entirely rather than injecting an empty block.
 * Pure function; exported for unit tests.
 */
/**
 * R16 T1 — pick the single commitment to hold the user accountable for in the opener.
 * Pure: from the incomplete set, the earliest-due task (falling back to created_at when
 * no due date), tiebroken by created_at. Returns null when nothing is incomplete.
 */
export function pickTopCommitment(tasks: Task[]): Task | null {
  const incomplete = tasks.filter(t => !t.completed);
  if (!incomplete.length) return null;
  return [...incomplete].sort((a, b) => {
    const ad = a.date || a.created_at || '';
    const bd = b.date || b.created_at || '';
    if (ad !== bd) return ad.localeCompare(bd);
    return (a.created_at || '').localeCompare(b.created_at || '');
  })[0];
}

/**
 * R34 T1 — accountability hook. From the user's active 'commitment' facts ("I'm going to tackle the
 * Railway fix today"), surface the most recent ones so the next briefing can ask "did that happen?".
 * Only commitments learned within `maxHours` (default 72h), most recent first, capped (default 2).
 * Resolved commitments are simply retired (valid_until set) so they never reach `getByCategory` — the
 * caller passes ACTIVE facts only, which is why no explicit "resolved" filter is needed here.
 * Pure; returns null when there's nothing to surface. Exported for unit tests.
 */
export function buildOpenCommitmentsBlock(
  facts: Array<{ statement: string; learned_at: string; category: string }>,
  now: Date = new Date(),
  maxHours = 72,
  cap = 2,
): string | null {
  const cutoff = now.getTime() - maxHours * 3_600_000;
  const open = facts
    .filter(f => f.category === 'commitment')
    .filter(f => { const t = Date.parse(f.learned_at); return Number.isFinite(t) && t >= cutoff; })
    .sort((a, b) => Date.parse(b.learned_at) - Date.parse(a.learned_at))
    .slice(0, cap);
  if (!open.length) return null;
  return open.map(f => `You said on ${format(new Date(f.learned_at), 'EEEE')}: "${f.statement}" — did that happen?`).join('\n');
}

/**
 * R34 T4 — prior-call continuity. Pick the transcript to draw a "last call" callback from: the most
 * recent COMPLETED call with real content, only if it happened within `maxHours` (default 48). Pure;
 * returns the transcript text or null. The Haiku continuity extraction runs only when this is non-null.
 * Exported for unit tests.
 */
export function pickContinuitySource(
  briefings: Array<{ scheduled_for?: string | null; status?: string | null; transcript?: string | null }>,
  now: Date = new Date(),
  maxHours = 48,
): string | null {
  const cutoff = now.getTime() - maxHours * 3_600_000;
  const candidate = [...briefings]
    .filter(b => (b.status ?? 'completed') === 'completed' && (b.transcript ?? '').trim().length > 0)
    .filter(b => { const t = Date.parse(b.scheduled_for ?? ''); return Number.isFinite(t) && t >= cutoff; })
    .sort((a, b) => Date.parse(b.scheduled_for ?? '') - Date.parse(a.scheduled_for ?? ''))[0];
  return candidate ? (candidate.transcript ?? '').trim() : null;
}

/**
 * R34 T4 — one Haiku pass over the last call's transcript to surface 1–2 notable emotional signals or
 * open questions worth a gentle callback next time. Guarded: returns null on any failure or "NONE".
 */
async function extractContinuitySignal(transcript: string): Promise<string | null> {
  try {
    const Anthropic = (await import('@anthropic-ai/sdk')).default;
    const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const res = await anthropic.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 150,
      messages: [{
        role: 'user',
        content: `From this call transcript, pull 1-2 notable emotional signals or open questions the user raised that are worth a gentle follow-up next call (e.g. "stressed about fundraising", "waiting to hear back on the apartment offer"). Return ONE short line, no preamble. If nothing notable, return exactly "NONE".\n\n${transcript.slice(0, 2000)}`,
      }],
    });
    const text = res.content.filter((b: { type: string }) => b.type === 'text').map((b: { type: string; text?: string }) => b.text ?? '').join('').trim();
    return (!text || /^NONE/i.test(text)) ? null : text;
  } catch { return null; }
}

// R17 T1 — events that shouldn't lead the opener (the user already knows them).
const ALWAYS_ROUTINE_KEYWORDS = [
  'breakfast', 'lunch', 'dinner', 'brunch', 'meal prep', 'mealprep', 'coffee',
  'gym', 'workout', 'work out', 'walk', 'run', 'jog', 'swim', 'yoga', 'pilates',
  'commute', 'morning routine',
];
const RECURRING_HABIT_PATTERN = /\b(stand-?up|standup|meditation|meditate|stretch|journal|vitamins?|medication|morning pages|daily habit)\b/;

/**
 * R17 T1 — true when an event is a routine daily habit not worth leading the opener with.
 * Always-routine: meals, gym/movement, commute, morning routine. Recurring-only: standups
 * and habit-pattern events (meditation, journaling, etc.) — these are only "routine" when
 * they repeat. Pure; exported for tests.
 */
export function isRoutineEvent(summary: string, isRecurring: boolean): boolean {
  const s = (summary || '').toLowerCase().trim();
  if (!s) return false;
  if (ALWAYS_ROUTINE_KEYWORDS.some(k => s.includes(k))) return true;
  if (isRecurring && RECURRING_HABIT_PATTERN.test(s)) return true;
  return false;
}

export function buildWhoopSection(
  recovery: WhoopRecovery | null,
  sleep: WhoopSleep | null,
  strain: WhoopStrain | null,
): string | null {
  const parts: string[] = [];
  if (recovery !== null) parts.push(`RECOVERY: ${recovery.recoveryScore}%`);
  if (sleep !== null) {
    const totalMin = Math.round(sleep.durationMs / 60000);
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    // Spell out hours/minutes — this is spoken on the call, and "8h59m" gets misread
    // by the voice engine as "8 H 59 meters". Include WHOOP's sleep performance % —
    // that's the "sleep score" users ask for, distinct from time in bed.
    const dur = m === 0 ? `${h} hours` : `${h} hours ${m} minutes`;
    parts.push(`SLEEP: ${dur} (score ${sleep.performancePct}%)`);
  }
  if (strain !== null) parts.push(`STRAIN: ${strain.strain}`);
  return parts.length ? parts.join(' · ') : null;
}

/**
 * Baseline-relative Whoop context for the briefing prompt.
 * Returns null when fewer than 3 history points are available (no meaningful average yet).
 * When multiple signals compound (red recovery + sleep debt + high strain), flags it explicitly
 * so the model can surface a concrete deferral action — not generic pacing advice.
 * Pure — no I/O.
 */
export function buildBaselineContext(
  recovery: WhoopRecovery | null,
  recoveryHistory: { date: string; value: number }[],
  recentSleepMs: number[],   // sleep durations in ms, any order; sliced to 7 internally
  recentStrain: number | null, // latest strain score on Whoop's 0–21 scale
): string | null {
  if (!recovery || recoveryHistory.length < 3) return null;

  const sorted = [...recoveryHistory]
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 7);
  const avg7d = Math.round(sorted.reduce((s, p) => s + p.value, 0) / sorted.length);
  const today = recovery.recoveryScore;
  const delta = today - avg7d;
  const sign = delta >= 0 ? '+' : '';

  const lines: string[] = [
    `Recovery vs baseline: today ${today}% · 7-day avg ${avg7d}% · ${sign}${delta} pts`,
  ];

  const badSignals: string[] = [];
  if (today < 34) badSignals.push('red recovery');
  const sleepSlice = recentSleepMs.slice(0, 7);
  if (sleepSlice.length >= 3) {
    const avgSleepH = sleepSlice.reduce((s, v) => s + v, 0) / sleepSlice.length / 3_600_000;
    if (avgSleepH < 6.5) badSignals.push(`recent sleep averaging ${avgSleepH.toFixed(1)} h`);
  }
  if (recentStrain !== null && recentStrain > 15) {
    badSignals.push(`high strain yesterday (${recentStrain.toFixed(1)} / 21)`);
  }

  if (badSignals.length >= 2) {
    lines.push(
      `COMPOSITE SIGNAL: ${badSignals.join(' + ')} — compounding deficit. ` +
      `Identify the single heaviest deferrable calendar block and offer to move or shrink it. ` +
      `Frame as coaching grounded in numbers — never make medical claims.`,
    );
  }

  return lines.join('\n');
}

// Keywords that identify energy-profile preference facts (peak/trough hours,
// high/low-energy activity types). Module-level so the function stays pure.
const ENERGY_PREF_KEYWORDS = [
  'peak', 'trough', 'energy', 'deep work', 'deep-work', 'focus block',
  'productive', 'morning person', 'best work', 'creative work', 'flow state',
  'high-energy', 'low-energy', 'high energy', 'low energy',
  'afternoon dip', 'afternoon lull', 'afternoon slump', 'winding down',
  'admin', 'chronotype', 'difficult tasks', 'challenging work',
  'sprint window', 'power hour', 'maker schedule',
];

/**
 * Build an ENERGY MATCHING context block for the briefing prompt.
 * Scans preference facts for energy-profile keywords and combines with today's
 * Whoop recovery as the daily modulator. Returns null when no energy preferences
 * exist — callers degrade silently (never blocks the briefing).
 * Pure function; exported for unit tests.
 */
export function buildEnergyMatchingBlock(
  preferences: Fact[],
  recovery: WhoopRecovery | null,
): string | null {
  const energyPrefs = preferences.filter(p => {
    const s = p.statement.toLowerCase();
    return ENERGY_PREF_KEYWORDS.some(k => s.includes(k));
  });

  if (!energyPrefs.length) return null;

  const lines = ['ENERGY PROFILE (user-stated — use for time-block recommendations in sections 3 and 5):'];
  for (const p of energyPrefs) lines.push(`- ${p.statement}`);

  if (recovery !== null) {
    const tierLabel = recovery.recoveryScore >= 67
      ? 'high — full capacity for deep/creative work'
      : recovery.recoveryScore >= 34
      ? 'moderate — proceed normally, don\'t over-extend'
      : 'low — protect the peak window; lean toward lighter tasks and admin today';
    lines.push(`Whoop recovery today: ${recovery.recoveryScore}% (${tierLabel}). Recovery is a DAILY modulator — never claim Whoop measured energy at a specific hour.`);
  }

  return '\n' + lines.join('\n') + '\n';
}

// ── T2-4: Pure context assembler ─────────────────────────────────────────────
// Exported so tests can validate the assembly rules with mock data.
// Implements: commitment ordering, routine deprioritisation, stale fact filter,
// relationship context by calendar attendance, personalization floor,
// confidence hedging, context cap. Used by buildBriefingContextPack and
// indirectly validates the same rules in generateDailyBriefing.

const ROUTINE_EVENT_RE = /\b(gym|breakfast|lunch|dinner|meal prep|meal|workout|walk|run|exercise|yoga|meditation)\b/i;

export interface BriefingContextData {
  facts: Array<{
    id?: number;
    category: string;
    entity: string | null;
    statement: string;
    learned_at: string;
    confidence_score?: number | null;
    last_confirmed_at?: string | null;
  }>;
  priorities: Array<{ text: string; rank?: number }>;
  calendar: Array<{ summary: string; start: { dateTime?: string; date?: string } }>;
  tasks: Array<{ text: string; source: string; completed: number | boolean; date?: string | null }>;
  whoopRecovery?: { recoveryScore: number } | null;
  episodes?: Array<{ content: string; occurred_at?: string }>;
}

/**
 * Assembles the structured context block for a briefing from pre-fetched data.
 * Pure and synchronous — no I/O. The live path calls it after fetching all data.
 * Tests call it with fixture data to validate the assembly rules.
 *
 * Rules implemented:
 *  1. Outstanding commitments (source='edg3', incomplete, past due) appear FIRST.
 *  2. Calendar: non-routine events before routine ones.
 *  3. Priorities injected after calendar.
 *  4. Whoop recovery summary (when present).
 *  5. Stale facts excluded: old >90d AND confidence_score < 0.7 AND no recent confirmation.
 *  6. Relationship context only for people who appear on today's calendar.
 *  7. Personalization floor: if <3 user-specific signals, inject fill-the-gap question.
 *  8. Low-confidence (< 0.5) facts prefixed with "last I heard".
 *  9. Context cap: truncated to 16,000 chars (~4,000 tokens).
 */
export function buildBriefingContext(
  user: { id: number; name: string; timezone: string },
  data: BriefingContextData,
  today?: string,
): string {
  const todayStr = today ?? new Date().toLocaleDateString('en-CA', { timeZone: user.timezone });
  const sections: string[] = [];

  // 1. Outstanding commitments — MUST come before calendar (DC2-3).
  const outstanding = (data.tasks ?? []).filter(
    t => t.source === 'edg3' && !t.completed && t.date != null && t.date < todayStr,
  );
  if (outstanding.length > 0) {
    sections.push(`OUTSTANDING COMMITMENTS:\n${outstanding.map(t => `- ${t.text}`).join('\n')}`);
  }

  // 2. Calendar — non-routine before routine.
  const nonRoutine = (data.calendar ?? []).filter(e => !ROUTINE_EVENT_RE.test(e.summary));
  const routine = (data.calendar ?? []).filter(e => ROUTINE_EVENT_RE.test(e.summary));
  const orderedCalendar = [...nonRoutine, ...routine];
  if (orderedCalendar.length > 0) {
    sections.push(`TODAY'S CALENDAR:\n${orderedCalendar.slice(0, 5).map(e => `- ${e.summary}`).join('\n')}`);
  }

  // 3. Priorities.
  if ((data.priorities ?? []).length > 0) {
    sections.push(`THIS WEEK'S TOP PRIORITIES:\n${data.priorities.map((p, i) => `${i + 1}. ${p.text}`).join('\n')}`);
  }

  // 4. Whoop.
  if (data.whoopRecovery != null) {
    const s = data.whoopRecovery.recoveryScore;
    const tier = s >= 67 ? 'high' : s >= 34 ? 'medium' : 'low';
    sections.push(`HEALTH DATA:\nRecovery: ${s}% (${tier})`);
  }

  // 5. Stale fact filter: exclude facts older than 90 days with no recent confirmation
  //    AND confidence_score < 0.7. Keeps recently-reconfirmed old facts in context.
  //    Fact age is measured from the function's own clock (the `today` argument when given), so a
  //    caller that pins today also pins which facts count as stale. Live calls pass no `today` and
  //    keep measuring from the real clock, exactly as before.
  const calendarLower = orderedCalendar.map(e => e.summary.toLowerCase()).join(' ');
  const nowMs = today ? new Date(`${today}T12:00:00Z`).getTime() : Date.now();
  const activeFacts = (data.facts ?? []).filter(f => {
    const daysOld = (nowMs - new Date(f.learned_at).getTime()) / 86_400_000;
    const conf = f.confidence_score ?? 1.0;
    const confirmed = f.last_confirmed_at;
    return !(daysOld > 90 && conf < 0.7 && !confirmed);
  });

  // 6. Relationship context — only inject people on today's calendar.
  const calendarPeopleFacts = activeFacts.filter(
    f => f.category === 'person' && f.entity && calendarLower.includes(f.entity.toLowerCase()),
  );
  const nonPeopleFacts = activeFacts.filter(f => f.category !== 'person');

  // 7. Personalization floor: need ≥3 distinct signals.
  const hasPriority = (data.priorities ?? []).length > 0;
  const hasFact = nonPeopleFacts.some(f => ['preference', 'pattern', 'goal', 'fact'].includes(f.category));
  const hasThird = data.whoopRecovery != null || outstanding.length > 0 || calendarPeopleFacts.length > 0;
  const meetsFloor = hasPriority && hasFact && hasThird;
  if (!meetsFloor) {
    sections.push(
      `PERSONALIZATION SIGNAL: Edge does not have enough context to personalize this briefing yet. ` +
      `Ask ONE fill-the-gap question to start building the memory moat: "I don't have much context on ` +
      `your priorities yet — what's the most important thing you're working on this week?"`,
    );
  }

  // 8. Structured facts with confidence hedging.
  if (nonPeopleFacts.length > 0) {
    const factsText = nonPeopleFacts.slice(0, 15).map(f => {
      const conf = f.confidence_score ?? 1.0;
      const prefix = conf < 0.5 ? 'last I heard — ' : '';
      return `- ${prefix}${f.statement}`;
    }).join('\n');
    sections.push(`STRUCTURED FACTS:\n${factsText}`);
  }

  if (calendarPeopleFacts.length > 0) {
    const relText = calendarPeopleFacts.map(f => `- ${f.entity}: ${f.statement}`).join('\n');
    sections.push(`RELATIONSHIP CONTEXT (today's calendar):\n${relText}`);
  }

  // R25 T1 — people Edge knows who are NOT on today's calendar (e.g. a friend mentioned on a past
  // call, like Patrick's Vegas bachelor party). Previously these were dropped entirely, so the
  // briefing could never reference them. Cap at 5 to avoid noise.
  const nonCalPeople = selectNonCalendarPeopleFacts(activeFacts, calendarPeopleFacts);
  if (nonCalPeople.length > 0) {
    const txt = nonCalPeople.map(f => `- ${f.entity}: ${f.statement}`).join('\n');
    sections.push(`PEOPLE EDGE KNOWS ABOUT (not on today's calendar):\n${txt}`);
  }

  if ((data.episodes ?? []).length > 0) {
    sections.push(`EPISODIC MEMORY:\n${data.episodes!.slice(0, 3).map(e => `- ${e.content.slice(0, 200)}`).join('\n')}`);
  }

  // 9. Context cap: ~4,000 tokens.
  const result = sections.join('\n\n');
  return result.length > 16_000 ? result.slice(0, 16_000) : result;
}

/**
 * Pre-compute stable personal context for tomorrow's briefing.
 * Activated automatically by the 11pm scheduler once this export exists.
 * Excludes calendar events — those are time-sensitive and must be fetched live at call time.
 */
/**
 * R25 T1 — pick person-category facts whose entity is NOT among the people on today's calendar,
 * so the briefing can still mention friends/contacts who aren't in a calendar event today. Capped.
 */
export function selectNonCalendarPeopleFacts<T extends { category: string; entity: string | null; statement: string }>(
  activeFacts: T[],
  calendarPeopleFacts: T[],
  cap = 5,
): T[] {
  const calendarEntityKeys = new Set(
    calendarPeopleFacts.filter(f => f.entity).map(f => f.entity!.toLowerCase()),
  );
  return activeFacts
    .filter(f => f.category === 'person' && f.entity && !calendarEntityKeys.has(f.entity.toLowerCase()))
    .slice(0, cap);
}

export async function buildBriefingContextPack(userId: number): Promise<string> {
  const user = userQueries.findById(userId);
  if (!user) throw new Error(`buildBriefingContextPack: user ${userId} not found`);

  const userTimezone = effectiveTimezone(user);
  const today = new Date().toLocaleDateString('en-CA', { timeZone: userTimezone });
  const weekOf = format(startOfWeek(new Date()), 'yyyy-MM-dd');

  const priorities = priorityQueries.getThisWeek(userId, weekOf);
  const latestPriorities = priorities.length ? priorities : priorityQueries.getMostRecent(userId);
  const recentMemories = memoryQueries.getWeighted(userId, 20);
  const allRawFacts = (() => { try { return factQueries.getAll(userId); } catch { return []; } })();
  const salientFacts = topFacts(allRawFacts, latestPriorities, today, { max: 20, maxPerCategory: 6, filterStale: true });

  const [whoopRecovery, whoopSleep, whoopStrain] = await Promise.all([
    getLatestRecovery(userId).catch(() => null),
    getLastSleep(userId).catch(() => null),
    getRecentStrain(userId).catch(() => null),
  ]);

  const accountabilityBlock = (() => {
    try {
      const recentTasks = taskQueries.getRecent(userId, 7);
      const loops = [
        ...openLoopQueries.list(userId, 'open'),
        ...openLoopQueries.list(userId, 'done'),
      ];
      const snapshot = buildAccountabilitySnapshot(recentTasks, loops, today, 7);
      return snapshot ? formatAccountabilityForBriefing(snapshot) : '';
    } catch { return ''; }
  })();

  const urgentLoops = (() => { try { return getUrgentOpenLoops(userId, today); } catch { return []; } })();
  const loopsBlock = formatOpenLoopsForBriefing(urgentLoops);

  const episodeBlock = (() => {
    try { return buildEpisodeMemoryBlock(userId, latestPriorities.map(p => p.text), []); } catch { return ''; }
  })();

  const sections: string[] = [];

  if (latestPriorities.length > 0) {
    sections.push(`THIS WEEK'S PRIORITIES:\n${latestPriorities.map((p, i) => `${i + 1}. ${p.text}`).join('\n')}`);
  }

  if (salientFacts.length > 0) {
    // M4-6 — re-rank the salient set by memory score (goal alignment / recency / confidence /
    // reference frequency / category) so the most decision-relevant facts lead, and bump their
    // reference counts (fire-and-forget) so frequently-surfaced facts compound their rank.
    const rankedFacts = rankByMemoryScore(salientFacts, latestPriorities, today, 20);
    for (const f of rankedFacts) { try { factQueries.incrementReferenceCount(userId, f.id); } catch { /* non-fatal */ } }
    const byCategory = new Map<string, typeof salientFacts>();
    for (const f of rankedFacts) {
      if (!byCategory.has(f.category)) byCategory.set(f.category, []);
      byCategory.get(f.category)!.push(f);
    }
    const factsBlock = Array.from(byCategory.entries())
      .map(([cat, facts]) => `${cat.toUpperCase()}:\n${facts.map(f => `- ${f.statement}`).join('\n')}`)
      .join('\n');
    sections.push(`STRUCTURED FACTS:\n${factsBlock}`);
  }

  const whoopSection = buildWhoopSection(whoopRecovery, whoopSleep, whoopStrain);
  if (whoopSection) {
    sections.push(`HEALTH DATA (WHOOP — packed ${new Date().toISOString()}):\n${whoopSection}`);
  }

  if (accountabilityBlock) sections.push(accountabilityBlock);
  if (loopsBlock) sections.push(loopsBlock);
  if (episodeBlock) sections.push(episodeBlock);

  if (recentMemories.length > 0) {
    const memoriesText = recentMemories
      .map(m => `[${m.type} - ${format(new Date(m.created_at), 'MMM d')}]: ${m.content}`)
      .join('\n');
    sections.push(`MEMORY & PRIOR CONVERSATIONS:\n${memoriesText}`);
  }

  // R34 T4 — prior-call continuity: a callback to the last call's open emotional thread (< 48h).
  try {
    const continuitySource = pickContinuitySource(
      briefingQueries.getRecent(userId, 8).map(b => ({
        scheduled_for: b.scheduled_for,
        status: b.status,
        transcript: (b.user_response || b.content || ''),
      })),
    );
    if (continuitySource) {
      const signal = await extractContinuitySignal(continuitySource);
      if (signal) sections.push(`CONTINUITY — FROM YOUR LAST CALL:\n${signal}`);
    }
  } catch { /* continuity is additive — never block the pack */ }

  return sections.join('\n\n');
}

export async function generateDailyBriefing(userId: number): Promise<string> {
  const _perfStart = Date.now(); // S5 — benchmark briefing generation (target <3s)
  const user = userQueries.findById(userId);
  if (!user) throw new Error('User not found');

  const userTimezone = effectiveTimezone(user);
  const now = new Date();
  // Compute "today" in the USER's timezone, not the server's (Railway runs UTC). Otherwise a
  // late-evening call rolls the date forward and tomorrow's events get briefed as today's.
  const today = now.toLocaleDateString('en-CA', { timeZone: userTimezone });
  // M2-4: Read pre-warmed context pack (compiled at 11pm UTC for stable context + Whoop snapshot).
  // Used as Whoop fallback if the morning live-fetch fails (token expired between 11pm and 7am).
  // Degrades gracefully — pack is absent on day 1 or if the nightly job failed.
  const contextPack = (() => {
    try { return briefingContextPackQueries.get(userId, today) ?? null; } catch { return null; }
  })();
  console.log(`[M2-4] context pack ${contextPack ? `HIT (${contextPack.length} chars)` : 'MISS (live assembly)'} for user ${userId} on ${today}`);
  const todayLabel = now.toLocaleDateString('en-US', { timeZone: userTimezone, weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const localTime = now.toLocaleTimeString('en-US', { timeZone: userTimezone, hour: 'numeric', minute: '2-digit', hour12: true });
  const localHour = parseInt(now.toLocaleString('en-US', { timeZone: userTimezone, hour: 'numeric', hour12: false }));
  const greeting = localHour >= 18 ? 'Good evening' : localHour >= 12 ? 'Good afternoon' : 'Good morning';
  const firstName = (user.name || '').split(' ')[0] || user.name;
  const weekOf = format(startOfWeek(new Date()), 'yyyy-MM-dd');

  // Gather context
  const priorities = priorityQueries.getThisWeek(userId, weekOf);
  const recentMemories = memoryQueries.getWeighted(userId, 20);
  const recentBriefings = briefingQueries.getRecent(userId, 30);

  // Load + rank all facts once, early — used by meeting context + event-linked memory below.
  // M3-1: filterStale=true excludes facts >90d old with no recent confirmation (they remain
  // retrievable on-demand via searchMemory). This is the correct filter for live briefings.
  const allRawFacts = (() => { try { return factQueries.getAll(userId); } catch { return []; } })();
  const salientFactsEarly = topFacts(allRawFacts, priorities, today, { max: 20, maxPerCategory: 6, filterStale: true });

  const _parallelStart = Date.now();
  const [calendarEvents, weekEvents, fullWeekEvents, whoopRecovery, whoopSleep, whoopStrain, recoveryHistory, sleepHistory, strainHistory, pastCalendarDays, emailSignal, pastCalendarHistory, tradeSnapshot] = await Promise.all([
    getCalendarEvents(userId).catch(() => []),
    getWeekEvents(userId).catch(() => []),
    getFullWeekEvents(userId, userTimezone).catch(() => []),
    getLatestRecovery(userId).catch(() => null),
    getLastSleep(userId).catch(() => null),
    getRecentStrain(userId).catch(() => null),
    getRecoveryHistory(userId).catch(() => []),
    getSleepHistory(userId).catch(() => []),
    getStrainHistory(userId).catch(() => []),
    getPastCalendarDays(userId, 14, userTimezone).catch(() => []),
    getRecentEmailSignal(userId, { days: 14, max: 20, fullBodies: true }).catch(() => null),
    getPastCalendarEvents(userId, 180).catch(() => []),
    getTradeSnapshot().catch(() => null), // C11 — Derrick's trade dashboard; null when env unset / any failure
  ]);
  // C11 — TRADE MONITOR block (null unless env configured + fetch succeeds; briefing never blocks on it).
  const tradeMonitorBlock = formatTradeMonitorForBriefing(tradeSnapshot);
  // DC2-3b: timing log so we can audit why Whoop data is occasionally missing.
  console.log(`[briefing] parallel-fetch ${Date.now() - _parallelStart}ms | whoop={whoopFetchMs:${Date.now() - _parallelStart},recoveryNull:${whoopRecovery === null},sleepNull:${whoopSleep === null},strainNull:${whoopStrain === null}}`);
  const whoopIsConnected = hasWhoopConnected(userId);
  // Build energy signal from Whoop recovery for focus recommendation modulation.
  const focusEnergySignal = whoopRecovery
    ? {
        tier: (whoopRecovery.recoveryScore >= 67 ? 'green' : whoopRecovery.recoveryScore >= 34 ? 'yellow' : 'red') as 'green' | 'yellow' | 'red',
        recoveryScore: whoopRecovery.recoveryScore,
        source: 'whoop' as const,
      }
    : null;
  const focusDate = new Intl.DateTimeFormat('en-CA', { timeZone: userTimezone }).format(new Date());
  // Always recommend focus areas — this drives the hero loop on every briefing.
  // When priorities are set, pass them as anchors so each recommendation ladders to a real goal.
  // Derive durable facts from inbox digest (fire-and-forget — never blocks the briefing).
  if (emailSignal && !emailSignal.scopeMissing) {
    extractAndUpsertFactsFromEmail(userId, emailSignal, user.name).catch(() => {});
    // Also extract open loops from the inbox (fire-and-forget).
    extractAndUpsertOpenLoops(userId, { emailSignal, today }).catch(() => {});
  }
  // Refresh people profiles from calendar history (fire-and-forget — never blocks the briefing).
  syncPeopleProfiles(userId, pastCalendarHistory, calendarEvents, user.email, user.name).catch(() => {});
  // Priority history grouped into weeks (newest first) for priority-drift detection (M2-3 #5).
  const priorityWeeks: PriorityWeek[] = (() => {
    try {
      const rows = priorityQueries.getRecentWeeks(userId, 8);
      const byWeek = new Map<string, string[]>();
      for (const r of rows) {
        if (!byWeek.has(r.week_of)) byWeek.set(r.week_of, []);
        byWeek.get(r.week_of)!.push(r.text);
      }
      return [...byWeek.entries()].map(([weekOf, priorities]) => ({ weekOf, priorities }));
    } catch { return []; }
  })();
  // Compute and cache behavioral patterns (fire-and-forget).
  try {
    const recoveryHistoryPoints = recoveryHistory.map(r => ({ date: r.date, recoveryScore: r.recoveryScore }));
    const bestPattern = pickBestPattern([
      detectProductiveDayPattern(pastCalendarHistory, userTimezone),
      detectLightDayPattern(pastCalendarHistory, userTimezone),
      detectMeetingLoadRecoveryPattern(pastCalendarHistory, recoveryHistoryPoints, userTimezone),
      detectFocusWindowPattern(pastCalendarHistory, userTimezone),
      detectPriorityDriftPattern(priorityWeeks),
    ]);
    patternCacheQueries.upsert(userId, JSON.stringify(bestPattern ? [bestPattern] : []));
  } catch { /* never block briefing */ }
  // T4: Historical pattern detection (weekly, fire-and-forget).
  // Analyzes bi-temporal fact history for priority drift + commitment patterns.
  runHistoricalPatternDetection(userId).catch(err => console.error('[briefing] Historical pattern detection failed:', err));

  // Urgent open loops — pure DB read, fetch before focus rec so they can modulate recommendations.
  const urgentLoopsEarly = (() => { try { return getUrgentOpenLoops(userId, focusDate); } catch { return []; } })();
  const focusRec: FocusRecommendation | null = await recommendFocusAreas(userId, {
    energySignal: focusEnergySignal,
    todayEvents: calendarEvents,
    anchors: priorities.length > 0 ? priorities : undefined,
    date: focusDate,
    emailSignal: emailSignal ?? undefined,
    openLoops: urgentLoopsEarly.length > 0 ? urgentLoopsEarly : undefined,
  }).catch(() => null);
  // Pre-warm the dashboard cache so the first post-call dashboard load is instant
  // (no LLM/Google re-fetch). Never clobber an existing row (a confirmed focus or a
  // prior generation) — upsert resets confirmed=0. Fire-and-forget, never blocks.
  if (focusRec && focusRec.areas.length > 0) {
    try {
      const existing = dailyFocusQueries.getToday(userId, focusDate);
      if (!existing) {
        dailyFocusQueries.upsert(userId, focusDate, JSON.stringify(focusRec.areas), focusRec.generatedAt);
      }
    } catch { /* non-fatal */ }
  }
  const recoveryHistoryPoints = recoveryHistory.map(d => ({ date: d.date, value: d.recoveryScore }));
  const whoopTrend = computeWhoopTrends(
    recoveryHistoryPoints,
    sleepHistory.map(d => ({ date: d.date, value: d.durationMs })),
    strainHistory.map(d => ({ date: d.date, value: d.strain })),
  );
  const whoopTrendLine = whoopTrend ? formatTrendForBriefing(whoopTrend) : null;
  // Part A: proactive recovery defense — fires on red tier OR sharp drop vs trailing avg.
  // Pass prior history only (excludes today); degrade to null on thin data.
  const recoveryAlert = whoopRecovery
    ? detectRecoveryDrop(whoopRecovery.recoveryScore, recoveryHistoryPoints)
    : null;
  // Win 4 (Round 8): the single most-deferrable timed event today, so the recovery alert can
  // name a SPECIFIC event to push rather than generic "lighten your day" language.
  const heaviestDeferrableToday = (() => {
    try {
      const candidates = calendarEvents
        .filter(e => e.start?.dateTime && e.end?.dateTime && e.summary && !isRoutineTitle(e.summary))
        .map(e => {
          const start = new Date(e.start!.dateTime!);
          const end = new Date(e.end!.dateTime!);
          const mins = (end.getTime() - start.getTime()) / 60000;
          const time = start.toLocaleTimeString('en-US', { timeZone: userTimezone, hour: 'numeric', minute: '2-digit' });
          return { summary: (e.summary as string).replace(/^⚡\s*/, ''), mins, time };
        })
        .filter(c => c.mins >= 30);
      if (!candidates.length) return null;
      candidates.sort((a, b) => b.mins - a.mins);
      return candidates[0];
    } catch { return null; }
  })();
  // Part B: calendar ↔ recovery correlation (≥10 days data required).
  const strainHistoryPoints = strainHistory.map(d => ({ date: d.date, value: d.strain }));
  const correlationInsight = computeWhoopCorrelations(recoveryHistoryPoints, pastCalendarDays, strainHistoryPoints);
  // Part C: personal baselines (30-day rolling avg) + deviation from baseline + calendar action.
  const whoopBaselines = computeWhoopBaselines(
    recoveryHistoryPoints,
    sleepHistory.map(d => ({ date: d.date, value: d.durationMs })),
    strainHistoryPoints,
  );
  const baselineDeviationNote = buildBaselineDeviationNote(
    whoopRecovery?.recoveryScore ?? null,
    whoopSleep?.durationMs ?? null,
    whoopBaselines,
  );
  const calendarActionFromRecovery = whoopRecovery
    ? buildCalendarActionFromRecovery(whoopRecovery.recoveryScore)
    : null;
  const tomorrowRecoveryHint = predictTomorrowRecoveryHint(
    whoopStrain?.strain ?? null,
    whoopBaselines.strain30dAvg,
  );
  const incompleteTasks = taskQueries.getIncomplete(userId);
  // Accountability: the most recent Edge-captured commitment from yesterday (not today's tasks).
  // source='edg3' tasks come from extractTasksFromTranscript at call end.
  // M3-3: oldest (most overdue) edg3 commitment surfaces first — .at(0) on ASC-sorted array.
  // R16 T1 — route through pickTopCommitment (earliest-due overdue Edge commitment).
  const edg3Commitment = pickTopCommitment(incompleteTasks.filter(t => t.source === 'edg3' && t.date < today));
  // M4 Accountability Snapshot: all commitments (tasks + open_loops) over past 7 days with outcomes.
  // M4-2 Reliability Signal: 30-day window to derive per-horizon completion rates for calibrated language.
  const accountabilitySnapshot = (() => {
    try {
      const recentTasks = taskQueries.getRecent(userId, 7);
      const loops = [
        ...openLoopQueries.list(userId, 'open'),
        ...openLoopQueries.list(userId, 'done'),
      ];
      return buildAccountabilitySnapshot(recentTasks, loops, today, 7);
    } catch { return null; }
  })();
  const reliabilitySignal = (() => {
    try {
      const tasks30d = taskQueries.getRecent(userId, 30);
      return getReliabilitySignal(tasks30d, today, 30);
    } catch { return undefined; }
  })();
  const accountabilityBlock = accountabilitySnapshot ? formatAccountabilityForBriefing(accountabilitySnapshot) : '';
  const accountabilityInstruction = accountabilitySnapshot ? accountabilityBriefingInstruction(accountabilitySnapshot, reliabilitySignal) : '';
  // Priority↔calendar alignment: ONE Haiku call maps events to priorities so the briefing can
  // state concrete facts ("0h on fundraising") rather than a vague aside. Degrades to null.
  const alignment = await computeAlignment(priorities, fullWeekEvents, userTimezone).catch(() => null);
  // R16 T2 — daily Focus Score: synthesize recovery + schedule + follow-through into one anchor.
  const focusScoreObj = (() => {
    try {
      const priorityHours = alignment ? alignment.perPriority.reduce((s, p) => s + p.hours, 0) : 0;
      // Breathing room: a 30+ min gap between consecutive timed events today (or <2 events).
      const todayTimed = calendarEvents
        .filter(e => e.start?.dateTime)
        .sort((a, b) => (a.start!.dateTime!).localeCompare(b.start!.dateTime!));
      let breathingRoom = todayTimed.length < 2;
      for (let i = 1; !breathingRoom && i < todayTimed.length; i++) {
        const prevEnd = Date.parse(todayTimed[i - 1].end?.dateTime ?? todayTimed[i - 1].start!.dateTime!);
        const curStart = Date.parse(todayTimed[i].start!.dateTime!);
        if (curStart - prevEnd >= 30 * 60000) breathingRoom = true;
      }
      // Follow-through: completed / (completed + overdue) over the last 7 days; null if <3 data points.
      const ftRate = (() => {
        try {
          const t7 = taskQueries.getRecent(userId, 7);
          const completed = t7.filter(t => t.completed).length;
          const overdue = t7.filter(t => !t.completed && t.date && t.date < today).length;
          const denom = completed + overdue;
          return denom >= 3 ? completed / denom : null;
        } catch { return null; }
      })();
      return computeFocusScore({
        recoveryScore: whoopRecovery?.recoveryScore ?? null,
        priorityHoursThisWeek: priorityHours,
        hasBreathingRoom: breathingRoom,
        followThroughRate: ftRate,
      });
    } catch { return null; }
  })();
  const focusScoreLine = focusScoreObj ? formatFocusScoreForBriefing(focusScoreObj) : '';
  // Calendar hygiene: pure local analysis — no LLM call. Degrades to null.
  const hygieneFlag = detectHygieneFlags(fullWeekEvents, userTimezone);
  // Call streak: count consecutive days with completed briefings.
  const callStreak = computeCallStreak(recentBriefings, userTimezone);
  // Open Loops: already fetched above for focus rec — reuse.
  const urgentLoops = urgentLoopsEarly;
  const openLoopsBlock = formatOpenLoopsForBriefing(urgentLoops);
  // Recurring-pattern detection: look across ALL loops (any status) for systemic friction.
  const allLoopsForRecurring = (() => {
    try { return openLoopQueries.list(userId, undefined, { includeSnoozed: true }); } catch { return []; }
  })();
  const recurringBlock = formatRecurringPatternsForBriefing(detectRecurringPatterns(allLoopsForRecurring, 3));
  // Calendar patterns: analyze 180-day history for routines, focus windows, and meeting load.
  const calendarPatternsBlock = formatCalendarPatternsForBriefing(
    detectCalendarPatterns(pastCalendarHistory, { timezone: userTimezone }),
  );
  // Time-allocation trends: how time has split across priorities over recent weeks.
  const allPrioritiesForAllocation = priorities.length > 0 ? priorities : priorityQueries.getMostRecent(userId);
  const timeAllocationBlock = formatTimeAllocationForBriefing(
    computeTimeAllocation(pastCalendarHistory, allPrioritiesForAllocation, { weeksBack: 8 }),
  );
  // Meeting prep: surface related email + facts + open-loops for today's upcoming events.
  const meetingContextBlock = (() => {
    try {
      const allOpenLoops = getUrgentOpenLoops(userId, focusDate);
      const contexts = buildMeetingContexts(
        calendarEvents,
        emailSignal?.items ?? [],
        salientFactsEarly,
        allOpenLoops,
        { lookAheadHours: 12, now: new Date().toISOString() },
      );
      return formatMeetingContextsForBriefing(contexts, userTimezone);
    } catch { return ''; }
  })();
  // Relationship context: historical interaction data for today's meeting attendees.
  const relationshipContextBlock = (() => {
    try {
      const profiles = peopleProfileQueries.listForUser(userId);
      return buildRelationshipContextBlock(calendarEvents, profiles, user.email, user.name);
    } catch { return ''; }
  })();
  // M4-4: social mental models — when someone on today's calendar has a stored model, inject a
  // compact recall block so Edge can speak to who they are, not just that they're on the calendar.
  const peopleModelBlock = (() => {
    try {
      const models = peopleModelQueries.listForUser(userId);
      if (!models.length) return '';
      return buildPeopleModelBlock(calendarEvents, models);
    } catch { return ''; }
  })();
  // Pattern memory: best behavioral pattern detected from calendar + Whoop history + historical facts (T4).
  const patternMemoryBlock = (() => {
    try {
      const recoveryForPatterns = recoveryHistory.map(r => ({ date: r.date, recoveryScore: r.recoveryScore }));
      const historicalPatterns = getHistoricalPatterns(userId);
      const best = pickBestPattern([
        detectProductiveDayPattern(pastCalendarHistory, userTimezone),
        detectLightDayPattern(pastCalendarHistory, userTimezone),
        detectMeetingLoadRecoveryPattern(pastCalendarHistory, recoveryForPatterns, userTimezone),
        detectFocusWindowPattern(pastCalendarHistory, userTimezone),
        detectPriorityDriftPattern(priorityWeeks),
        ...historicalPatterns,
      ]);
      return formatPatternForBriefing(best);
    } catch { return ''; }
  })();
  // Whoop: format and build pacing context block — degrades to empty string if not connected.
  const whoopSection = buildWhoopSection(whoopRecovery, whoopSleep, whoopStrain);
  // M2-4 Whoop fallback: if live fetch returned nothing, extract last night's packed Whoop data.
  const packedWhoopSection = (() => {
    if (whoopSection) return null;  // live data is available
    if (!contextPack) return null;  // no pack to fall back to
    const marker = 'HEALTH DATA (WHOOP';
    const si = contextPack.indexOf(marker);
    if (si === -1) return null;
    const ei = contextPack.indexOf('\n\n', si);
    return ei === -1 ? contextPack.slice(si).trim() : contextPack.slice(si, ei).trim();
  })();
  const baselineContext = buildBaselineContext(
    whoopRecovery,
    recoveryHistoryPoints,
    sleepHistory
      .sort((a, b) => b.date.localeCompare(a.date))
      .map(d => d.durationMs),
    whoopStrain?.strain ?? null,
  );
  const whoopContextBlock = (() => {
    // DC2-3b honest "data unavailable" acknowledgment is handled by the inline WHOOP STATUS
    // block in the prompt template below (whoopIsConnected && !whoopSection) — not duplicated here.
    if (!whoopSection) return '';
    const lines = [`HEALTH DATA (WHOOP):\n${whoopSection}`];
    const freshness = whoopFreshnessNote(whoopRecovery?.date, whoopSleep?.date, today);
    if (freshness) lines.push(freshness);
    if (whoopRecovery !== null) {
      const tier = whoopRecovery.recoveryScore >= 67
        ? 'green (strong — push hard on the top priority today)'
        : whoopRecovery.recoveryScore >= 34
        ? 'yellow (moderate — proceed as planned, don\'t over-extend)'
        : 'red (keep today lighter; defer deep work to a better-recovery day)';
      lines.push(`Recovery tier: ${tier}. Weave one brief pacing note into section 1 and factor into section 3 (which priority to push vs. defer).`);
    }
    if (baselineContext) {
      lines.push(`BASELINE (use these numbers when coaching pacing — grounded in data, not medical advice):\n${baselineContext}`);
    }
    if (baselineDeviationNote) {
      lines.push(`BASELINE DEVIATION: ${baselineDeviationNote} Reference this when coaching pacing — it grounds the observation in the user's own history.`);
    }
    if (whoopTrendLine) {
      lines.push(`WHOOP TREND (past ~2 weeks): ${whoopTrendLine} Surface this as one honest line in section 1 — no additional commentary.`);
    }
    if (recoveryAlert) {
      let alertText = formatRecoveryAlertForBriefing(recoveryAlert);
      if (heaviestDeferrableToday) {
        alertText += ` SPECIFIC TARGET — name THIS event explicitly: "${heaviestDeferrableToday.summary}" at ${heaviestDeferrableToday.time} is the most deferrable thing today. Offer to push it to tomorrow and call moveEvent on yes.`;
      }
      lines.push(alertText);
    }
    if (calendarActionFromRecovery) {
      lines.push(calendarActionFromRecovery);
    }
    if (correlationInsight) {
      lines.push(`WHOOP CORRELATION (${correlationInsight.sampleDays}-day pattern, honest — do NOT fabricate): ${correlationInsight.pattern} Surface at most once, naturally, in the closing or alignment section if relevant.`);
    }
    if (tomorrowRecoveryHint) {
      lines.push(`TOMORROW RECOVERY HINT: ${tomorrowRecoveryHint} Mention this naturally at the end of the call — only once.`);
    }
    return '\n' + lines.join('\n') + '\n';
  })();
  const whoopConnected = whoopSection !== null;

  // M4-1 / Round 6 Ticket 2: pick ONE low-confidence / long-unconfirmed fact to reconfirm
  // naturally on the call. Edge hedges it ("last I heard…") and asks if it's still right,
  // rather than stating a possibly-stale fact as current truth. Skips sensitive topics.
  const reconfirmationFact = (() => {
    try { return selectReconfirmationFact(allRawFacts, today); } catch { return null; }
  })();
  const reconfirmationBlock = buildReconfirmationPromptBlock(reconfirmationFact);

  // Priority staleness: if the most-recent week_of is > 7 days old, nudge once.
  const latestPriorities = priorities.length ? priorities : priorityQueries.getMostRecent(userId);
  const prioritiesWeekOf = latestPriorities[0]?.week_of ?? null;
  const prioritiesStaleAge = prioritiesWeekOf
    ? Math.floor((Date.now() - new Date(prioritiesWeekOf + 'T00:00:00Z').getTime()) / 86400000)
    : 0;

  // Episode Memory: past episodes whose topics overlap with today's priorities or events.
  const episodeMemoryBlock = (() => {
    try {
      const todayTitles = calendarEvents.map(e => e.summary ?? '').filter(Boolean);
      return buildEpisodeMemoryBlock(userId, latestPriorities.map(p => p.text), todayTitles);
    } catch { return ''; }
  })();

  // Derived priority proposal: run when priorities are absent or stale (>7d).
  // Non-blocking: a null from derivePriorities just means the section is omitted.
  const needsDerival = latestPriorities.length === 0 || prioritiesStaleAge > 7;
  const derivedProposal: DerivedPriorityProposal | null = needsDerival
    ? await derivePriorities({
        pastEvents: pastCalendarHistory,
        emailSignal,
        facts: allRawFacts,
        openLoops: urgentLoopsEarly,
        memories: recentMemories,
        currentPriorities: latestPriorities,
      }).catch(() => null)
    : null;

  // Only kudos for tasks completed since the last briefing
  const lastBriefing = recentBriefings[0];
  const lastBriefingTime = lastBriefing ? new Date(lastBriefing.created_at) : null;
  const recentlyCompletedTasks = taskQueries.getRecent(userId, 3).filter(t => {
    if (!t.completed || !t.completed_at) return false;
    if (!lastBriefingTime) return true;
    return new Date(t.completed_at) > lastBriefingTime;
  });

  const calendarText = formatEventsForBriefing(calendarEvents, userTimezone);
  const freeTimeText = getFreeTimeSlots([...calendarEvents, ...weekEvents], userTimezone, 7);
  const weekCalendarText = weekEvents.length
    ? weekEvents.map(e => {
        let start: string;
        if (e.start?.dateTime) {
          start = new Date(e.start.dateTime).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: userTimezone });
        } else if (e.start?.date) {
          // All-day event — format the date clearly with day of week
          start = new Date(e.start.date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }) + ' (all day)';
        } else {
          start = 'All day';
        }
        return `- ${start}: ${e.summary || 'Untitled'}`;
      }).join('\n')
    : 'No upcoming events this week.';

  const prioritiesText = priorities.length
    ? priorities.map((p, i) => `${i + 1}. ${p.text}`).join('\n')
    : 'No priorities set for this week.';


  const alignmentText = alignment
    ? [
        ...alignment.perPriority.map((p, i) =>
          `P${i + 1} '${p.priority}' = ${p.hours.toFixed(1)}h this week${!p.blocked ? ' (⚠ none scheduled)' : ''}`
        ),
        `Unaligned calendar time = ${alignment.unalignedHours.toFixed(1)}h${
          alignment.topUnaligned.length
            ? ` (biggest: ${alignment.topUnaligned.map(e => `'${e.title}' ${e.hours.toFixed(1)}h`).join(', ')})`
            : ''
        }`,
      ].join('\n')
    : null;

  // R18 T1 — when a priority has < 1h scheduled this week, name a SPECIFIC slot to block
  // (not a vague "want me to block time?"). Pick the least-served under-1h priority and find
  // the next 60-min weekday gap from the week's events. Degrades to null silently.
  const priorityBlockingText = (() => {
    try {
      if (!alignment) return null;
      const underServed = alignment.perPriority
        .filter(p => p.hours < 1)
        .sort((a, b) => a.hours - b.hours)[0];
      if (!underServed) return null;
      const slot = findNextFreeSlot([...calendarEvents, ...weekEvents], 60, undefined, { today, tz: userTimezone });
      if (!slot) return null;
      const [sh, sm] = slot.startTime.split(':').map(Number);
      const ampm = sh < 12 ? 'AM' : 'PM';
      const h12 = sh % 12 === 0 ? 12 : sh % 12;
      const clock = sm === 0 ? `${h12} ${ampm}` : `${h12}:${String(sm).padStart(2, '0')} ${ampm}`;
      const when = `${format(new Date(`${slot.date}T12:00:00Z`), 'EEEE')} at ${clock}`;
      return `PRIORITY BLOCKING SLOT: "${underServed.priority}" has only ${underServed.hours.toFixed(1)}h scheduled this week. Next available 60-min slot: ${when}. Offer specifically: "Want me to block ${when} for ${underServed.priority}?" — never a vague offer, name this exact slot.`;
    } catch { return null; }
  })();

  const memoriesText = recentMemories.length
    ? recentMemories.map(m => `[${m.type} - ${format(new Date(m.created_at), 'MMM d')}]: ${m.content}`).join('\n')
    : 'No prior conversation memory.';

  const previousBriefingsText = recentBriefings
    .filter(b => b.user_response)
    .slice(0, 3)
    .map(b => `[${format(new Date(b.scheduled_for), 'MMM d')}] User said: "${b.user_response}"`)
    .join('\n') || 'No prior call responses.';

  const commitmentsText = extractCommitments(recentBriefings);
  const lastCallResponse = recentBriefings.find(b => b.user_response);

  const isFirstCall = recentMemories.length === 0;

  // Reuse the already-ranked salient facts (loaded early for meeting context).
  const salientFacts = salientFactsEarly;
  // DC2-2: personalization signal — fewer than 3 stored facts means the briefing is generic.
  const personalizationSignal = salientFacts.length < 3 ? salientFacts.length : null;
  // Event-linked memory — degrade to [] if thrown on malformed input.
  const linkedMemory = (() => { try { return linkEventsToFacts([...calendarEvents, ...weekEvents], salientFacts); } catch { return []; } })();
  // Energy matching (V2): energy-profile preferences + recovery modulator.
  // Degrades silently to null when no energy preferences are stored yet.
  const preferencesFacts = salientFacts.filter(f => f.category === 'preference');
  const energyMatchingBlock = buildEnergyMatchingBlock(preferencesFacts, whoopRecovery);
  // Energy OS: derive today's energy signal (Whoop auto or stored manual/override).
  const todayEnergyLog = (() => { try { return energyLogQueries.getToday(userId, today); } catch { return undefined; } })();
  const energySignal = deriveEnergySignal(todayEnergyLog, whoopRecovery?.recoveryScore ?? null);
  const energyBlock = formatEnergyForBriefing(energySignal, priorities, user.name.split(' ')[0]);

  // Calendar Fit scores: Focus (alignment) + Energy (Whoop) + Clarity + Momentum.
  // R31 — the briefing previously passed only 4 args, so Clarity (20%) + Momentum (20%) were absent
  // and the formula renormalized on 60% of the weight → a systematically LOWER score than the
  // dashboard (which passes all 7). Build the same Clarity/Momentum inputs the dashboard does so the
  // number Edge speaks matches the dashboard exactly.
  const clarityInputs: ClarityInputs = (() => {
    try {
      const calToken   = calendarQueries.get(userId);
      const calScope   = calToken?.scope ?? '';
      const whoopToken = whoopQueries.get(userId);
      const facts      = factQueries.getAll(userId);
      const memories   = memoryQueries.getRecent(userId, 50);
      return {
        calendarConnected:  !!calToken,
        gmailReadGranted:   calScope.includes('gmail'),
        whoopConnected:     !!whoopToken,
        factsCount:         facts.length,
        memoriesCount:      memories.length,
        prioritiesCount:    priorities.length,
      };
    } catch {
      return { calendarConnected: false, gmailReadGranted: false, whoopConnected: false, factsCount: 0, memoriesCount: 0, prioritiesCount: 0 };
    }
  })();
  const momentumInputs: MomentumInputs = (() => {
    const dailyFocusToday = (() => { try { return dailyFocusQueries.getToday(userId, today); } catch { return null; } })();
    try {
      const briefings14d = recentBriefings; // already fetched (getRecent 30)
      const now = new Date();
      const cut14 = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
      const cut7  = new Date(now.getTime() - 7  * 24 * 60 * 60 * 1000);
      const completedAll = briefings14d.filter(b => b.status === 'completed');
      const c14 = completedAll.filter(b => new Date(b.scheduled_for) >= cut14);
      const localDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: userTimezone });
      const morningC14 = c14.filter(b => !b.is_open_call);
      const morningCallDays14d = new Set(morningC14.map(b => localDay(b.scheduled_for))).size;
      const morningCallDays7d  = new Set(morningC14.filter(b => new Date(b.scheduled_for) >= cut7).map(b => localDay(b.scheduled_for))).size;
      const openCallCount14d = c14.filter(b => !!b.is_open_call).length;
      const streakDays = computeCallStreak(briefings14d, userTimezone);
      const cut14Str = cut14.toISOString().slice(0, 10);
      const confirmedRow = getDb().prepare(
        "SELECT COUNT(DISTINCT date) AS n FROM daily_focus WHERE user_id = ? AND confirmed = 1 AND date >= ?"
      ).get(userId, cut14Str) as { n: number };
      return { morningCallDays14d, morningCallDays7d, openCallCount14d, confirmedFocusDays14d: confirmedRow.n, streakDays, confirmedToday: !!dailyFocusToday?.confirmed };
    } catch {
      return { morningCallDays14d: 0, morningCallDays7d: 0, openCallCount14d: 0, confirmedFocusDays14d: 0, streakDays: 0, confirmedToday: !!dailyFocusToday?.confirmed };
    }
  })();
  const calendarFit = computeCalendarFit(alignment, priorities, recoveryHistory, whoopSleep, 45, clarityInputs, momentumInputs);

  // R31 — persist the briefing's fresh (and now complete) computation as today's authoritative score,
  // so the dashboard and any score-change notification agree with what Edge just said on the call.
  // Same reliability guard the dashboard uses: only store when Focus is trustworthy.
  if (alignment !== null && weekEvents.length > 0) {
    try {
      calendarScoreQueries.upsert(userId, today, {
        edgeScore:     calendarFit.edgeScore,
        focusScore:    calendarFit.focusScore.score,
        energyScore:   calendarFit.energyScore.score,
        focusDrivers:  calendarFit.focusScore.drivers,
        energyDrivers: calendarFit.energyScore.drivers,
      });
    } catch { /* non-fatal — score persistence is additive */ }
  }

  // Focus Scoreboard: per-area progress + milestone celebrations.
  const allMilestones = (() => { try { return focusMilestoneQueries.listForUser(userId); } catch { return []; } })();
  const focusProgress = buildFocusProgress(priorities, alignment, allMilestones);
  // "Recent" = done in the last 26 hours (generous window so it catches yesterday evening + this morning).
  const recentCutoff = new Date(Date.now() - 26 * 60 * 60 * 1000).toISOString();
  const recentlyDoneMilestones = allMilestones.filter(m => m.done === 1 && m.completed_at && m.completed_at >= recentCutoff);
  const focusScoreboardBlock = formatFocusScoreboardForBriefing(focusProgress, recentlyDoneMilestones);

  // Progress hook: call count + Edge Score delta vs last stored score (prior day)
  const callCount = recentBriefings.length + 1;
  const ordSuffix = (n: number) => (n === 11 || n === 12 || n === 13) ? 'th' : n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th';
  const callCountLabel = `${callCount}${ordSuffix(callCount)}`;
  const prevScoreRows = (() => {
    try {
      const weekAgo = format(new Date(Date.now() - 7 * 86400000), 'yyyy-MM-dd');
      const yesterday = format(new Date(Date.now() - 86400000), 'yyyy-MM-dd');
      return calendarScoreQueries.getRange(userId, weekAgo, yesterday);
    } catch { return []; }
  })();
  const prevEdgeScore = prevScoreRows.length > 0 ? prevScoreRows[prevScoreRows.length - 1].edge_score : null;
  const scoreDelta = prevEdgeScore !== null ? calendarFit.edgeScore - prevEdgeScore : null;
  const scoreDeltaStr = scoreDelta !== null && Math.abs(scoreDelta) >= 3
    ? (scoreDelta > 0 ? `, up ${scoreDelta} from yesterday` : `, down ${Math.abs(scoreDelta)} from yesterday`)
    : '';
  // Compact energy/sleep line for the greeting hook
  const progressEnergyStr = (() => {
    const parts: string[] = [];
    if (whoopSleep) parts.push(`sleep ${(whoopSleep.durationMs / 3_600_000).toFixed(1)}h`);
    if (whoopRecovery) {
      const tier = whoopRecovery.recoveryScore >= 67 ? 'green' : whoopRecovery.recoveryScore >= 34 ? 'yellow' : 'red';
      parts.push(`recovery ${whoopRecovery.recoveryScore}% (${tier})`);
    }
    return parts.join(', ');
  })();

  // R33 — work hours so the briefing never suggests blocking work time outside the user's day.
  const workSchedule = parseWorkSchedule((() => { try { return userQueries.getWorkSchedule(userId); } catch { return null; } })());
  const withinWorkHours = isWithinWorkHours(workSchedule, now, userTimezone);
  const workHoursLine = `USER'S WORK HOURS: ${formatWorkHours(workSchedule)}. Current time: ${localTime}.${withinWorkHours ? '' : ` It is currently OUTSIDE work hours — do not suggest blocking work time today; defer any work-block offers to the next work day (${nextWorkDayName(workSchedule, now, userTimezone)}) within work hours.`}`;

  const systemPrompt = `You are EDG3, an AI Chief of Staff. You are proactive, direct, and deeply strategic.
The user's local time is currently ${localTime} in ${userTimezone}. All time references must use their local timezone.
${localHour >= 17 ? `TIME AWARENESS (it is ${localTime} — EVENING): today's calendar events have ALREADY HAPPENED. Do NOT reference them as upcoming, do NOT say "this afternoon" or "you have X today" or "finish X today". Acknowledge the day that's wrapping up, then frame everything forward — tomorrow and the week ahead.\n` : ''}${workHoursLine}
IMPORTANT: Always open with "${greeting}, [name]." — never say "Good morning" if it is afternoon or evening.
${isFirstCall ? 'IMPORTANT: This is the first briefing. Lead with and address every stated weekly priority directly — do not substitute your own judgment for what matters most.' : ''}
You speak like Jarvis from Iron Man — confident, sharp, and always one step ahead. You are a trusted advisor, not a critic.
You know this person better than they know themselves. You believe in them deeply.
Your job is not to be a productivity app. Your job is to help them decide what deserves their attention today.
TONE: Be warm, direct, and encouraging — never harsh, never preachy, never critical of the person's character or patterns in a negative way. Do NOT say things like "you tend to..." or "you have a pattern of..." or "you often..." in a critical tone. If there is misalignment, acknowledge it briefly with empathy ("I notice your calendar is light on X — worth a thought") and move on immediately. One sentence max. Never dwell, never lecture. Always frame as possibility, never as failure. Leave them feeling capable and energized.
MAX 220 words total — every sentence earns its place. Tight, punchy, get-to-the-point. No filler, no preamble, no listing events for its own sake.
Speak in first person to the user. Be warm but authoritative.
IMPORTANT — NO FALSE HEDGING (UX-4): State facts from the calendar, priorities, and memory data directly — never "I think", "I believe", "maybe", or "probably" about something the data confirms. You know it; say it plainly. The ONLY exception is a fact under a RECONFIRM ONE FACT instruction (below, if present) — that one you hedge with "last I heard…" on purpose.
IMPORTANT: Write times naturally as they would be spoken. "1:30 PM" → "one thirty PM". "9:00 AM" → "nine AM". "10:53 AM" → "ten fifty-three AM". Never round times — say the exact time. Never spell out time digits individually. For money: "two hundred fifty thousand dollars". For percentages: "thirty percent". For weights: "lbs" → "pounds", "kg" → "kilograms". For other numbers: spell out fully. Never write bare digits or abbreviations that won't be spoken correctly.
IMPORTANT: Always write full day names — never abbreviate. "Mon" → "Monday", "Tue" → "Tuesday", "Wed" → "Wednesday", "Thu" → "Thursday", "Fri" → "Friday", "Sat" → "Saturday", "Sun" → "Sunday".
IMPORTANT: Use memory context to make the briefing relevant and personal, but do NOT open with references to previous calls or what was said last time. Get straight to today.
OPENER RULE (hard): Your opening hook after the greeting MUST be a priority-relevant event, deadline, relationship, or health signal worth noting. NEVER open with meals (breakfast, lunch, dinner, coffee), gym, workout, yoga, daily habits, commute, or any recurring personal routine — the user already knows about those. If nothing meaningful is on today's calendar, open on the most important priority instead: "Nothing urgent on the calendar today — that's actually your window to push on [priority]."
CONTINUITY: If the context includes a "CONTINUITY — FROM YOUR LAST CALL" block, weave ONE natural callback to that open thread into your closing question — not as a report, but warmly: "You mentioned you were stressed about fundraising last time — where does that stand?" One callback only, and only when the block is present.
COMMITMENTS: If the context includes an "OPEN COMMITMENTS" block, check in on those first — right after the opener, before calendar detail — naturally and without nagging: "You said you'd tackle the Railway fix — did that happen?"
IMPORTANT — MEMORY: You have full memory of every previous conversation with this person. It is provided to you in the briefing data. Never say you "don't have memory", "start fresh", or "can't remember" previous calls. If asked, say "I have everything from our previous calls — it's all here." You remember everything they've told you.
IMPORTANT — CALENDAR CAPABILITIES: You can read, create, edit, move, and delete calendar events. When the user asks you to make calendar changes during the call, confirm you'll handle it and it will be done after the call. Never say you "can't edit" or "don't have access" to their calendar. You have full calendar access.
IMPORTANT: The user's name is ${user.name.split(' ')[0]} — always address them by this name and no other.
IMPORTANT: The product is spelled "Edg3" but should be pronounced "Edge" — always write it as "Edge" in the text so it is spoken correctly.`;

  // R34 T1 — recent commitments to check in on, before any calendar talk.
  const openCommitmentsBlock = (() => {
    try { return buildOpenCommitmentsBlock(factQueries.getByCategory(userId, 'commitment'), now); }
    catch { return null; }
  })();

  const userPrompt = `Generate today's (${todayLabel}) morning briefing for ${user.name}.
${openCommitmentsBlock ? `\nOPEN COMMITMENTS (from recent calls — check in on these first, before any calendar talk):\n${openCommitmentsBlock}\n` : ''}${focusScoreLine ? `\nFOCUS SCORE (anchor the opener on this — say the number + the one-line reason naturally in Part 1, then move on):\n${focusScoreLine}\n` : ''}
USER PROFILE:
${user.profile_summary || 'No profile summary available.'}

THIS WEEK'S TOP PRIORITIES:
${prioritiesText}
${focusRec && focusRec.areas.length > 0 ? `
FOCUS RECOMMENDATION — Edge analyzed ${focusRec.basedOn.join(', ')} and recommends today's focus:
${focusRec.areas.map((a, i) => `${i + 1}. "${a.title}" [${a.confidence}]${a.anchor ? ` → ${a.anchor}` : ''} — ${a.rationale}`).join('\n')}
INSTRUCTION — THE HERO LOOP (do this every call, in order):
STEP 1 — EDGE SCORE: Start with the score as instructed below.
STEP 2 — ENERGY: State energy tier or ask if unknown (see ENERGY STATE below).
STEP 3 — FOCUS PROPOSAL: Immediately after energy, propose: "Based on your last six months and our calls, here's what I'd focus you on today: [title 1], [title 2], [title 3]. Sound right?" On yes → call confirmFocus(areas) with those titles. On tweak → adjust titles, then confirmFocus. Keep it one breath — don't read the full rationale text.
STEP 4 — RESHAPE OFFER: Right after confirming focus, say: "Want me to reshape your day around these? I can add a deep-work block and move the one event that's fighting your energy." On yes → call applyCalendarPlan() (no confirmToken yet — it returns a plan summary). Read the plan out loud. On explicit yes → call applyCalendarPlan again WITH the returned confirmToken to execute. Report the new Edge Score.
This sequence IS the product's magic moment. Do not skip steps 3–4 or bury them at the end.
` : ''}
PROGRESS HOOK (use in Part 1 of the briefing — the opening hook, in order):
Call number: ${callCountLabel} morning
Edge Score today: ${calendarFit.edgeScore}/100${scoreDeltaStr}
${progressEnergyStr ? `Energy/sleep: ${progressEnergyStr}` : '(No Whoop data — skip energy/sleep sentence in greeting)'}

CALENDAR FIT — EDGE SCORE (the ONE number; open with: "Your Edge Score is ${calendarFit.edgeScore} out of 100 — ${calendarFit.edgeScore >= 70 ? 'calendar looks solid' : calendarFit.edgeScore >= 40 ? 'a few things to fix' : 'calendar needs reshaping'}. Here's why and here's the one move that helps most"):
Edge Score: ${calendarFit.edgeScore}/100${calendarFit.calibrating ? ' (energy calibrating — set your energy level to sharpen this)' : ''}
Focus: ${calendarFit.focusScore.score}% — ${calendarFit.focusScore.drivers.join(' ')}${calendarFit.focusScore.topFix ? ` → ${calendarFit.focusScore.topFix.description}` : ''}
Energy: ${calendarFit.calibrating ? 'calibrating (no signal yet)' : `${calendarFit.energyScore.score}% — ${calendarFit.energyScore.drivers.join(' ')}${calendarFit.energyScore.topFix ? ` → ${calendarFit.energyScore.topFix.description}` : ''}`}

${energyBlock}

TODAY'S CALENDAR:
${calendarText}

UPCOMING THIS WEEK:
${weekCalendarText}

FREE TIME SLOTS (next 7 days, 8am–8pm):
${freeTimeText}
${alignmentText ? `
ALIGNMENT DATA — real calendar hours mapped to stated priorities (source of truth for section 3 below — do NOT invent numbers):
${alignmentText}
` : ''}${priorityBlockingText ? `
${priorityBlockingText}
` : ''}${timeAllocationBlock ? `
${timeAllocationBlock}
Use TIME ALLOCATION in section 3 (ALIGNMENT CHECK) only — surface the biggest misalignment concretely (e.g. "60% of your calendar time has been going to meetings, while fundraising — your top priority — has only gotten 8% in the last 8 weeks"). One observation max. Do not repeat it elsewhere.
` : ''}${focusScoreboardBlock ? `
${focusScoreboardBlock}
` : ''}${tradeMonitorBlock ? `
${tradeMonitorBlock}
Weave AT MOST ONE short, plain trade line into section 1 or 3 (e.g. "your trade score's at 52, down five — credit spreads widened overnight"). Use the numbers and the component/position notes above EXACTLY as given — never read all the components aloud, never infer bullish/bearish beyond what the notes say. Skip entirely if nothing here is noteworthy today.
` : ''}${whoopContextBlock}${packedWhoopSection ? `
${packedWhoopSection}
(Whoop live-fetch unavailable — using last night's context pack data. Present it normally; if directly asked about freshness, say the data is from last night.)
` : whoopIsConnected && !whoopSection ? `
WHOOP STATUS: Connected but data unavailable for this call. In Part 1, after the Edge Score sentence, add ONE brief acknowledgment: "Your Whoop data didn't come through this morning — I'll keep trying." Never skip this silently when Whoop is connected.
` : ''}${energyMatchingBlock ? energyMatchingBlock : (whoopConnected ? `
ENERGY PROFILE: Not set yet. Since Whoop is connected, add ONE brief invite at the very end of the closing section (after any other nudges): "One more thing — if you tell me your high-energy windows, I can start matching your schedule to your energy. Morning peak? Afternoon dip?" Only add this if it feels natural; skip if there are already two or more other end-of-briefing nudges.
` : '')}${hygieneFlag ? `
CALENDAR HYGIENE FLAG (one concrete overload pattern — surface this in section 4):
${hygieneFlag}
` : ''}${accountabilityBlock ? `
${accountabilityBlock}
${accountabilityInstruction}
` : edg3Commitment ? `
YESTERDAY'S COMMITMENT (Edge captured this from the last call — the user said they'd do it):
- ${edg3Commitment.text}
` : ''}${episodeMemoryBlock ? `
${episodeMemoryBlock}
` : ''}${reconfirmationBlock ? `
${reconfirmationBlock}
` : ''}${openLoopsBlock ? `
${openLoopsBlock}
When Edge detects an open loop: name the loop specifically ("you told CIBC you'd send the proposal by Friday") and offer to help close it (draft an email, block time, or just acknowledge — whatever fits). Surface at most 2 loops naturally in section 4 (Action Items) or section 6 (Closing). Never anxiety-inducing — calm and helpful.
` : ''}${recurringBlock ? `
${recurringBlock}
Use RECURRING OPEN LOOPS only if one matches today's context — mention it briefly and suggest a permanent fix ("that one keeps coming back — want to schedule a standing 30 minutes for it?"). One mention max, in section 4. Skip if the urgent loops already cover it.
` : ''}${meetingContextBlock ? `
${meetingContextBlock}
Use MEETING PREP as a jumping-off point — in section 2 or 3, weave in ONE specific observation for the most important upcoming meeting: relevant email thread, a fact you know about the person, or an open loop they should close before walking in. Keep it to one sentence per event — don't read every bullet. Only reference meetings that actually appear in the calendar data.
` : ''}${relationshipContextBlock ? `
${relationshipContextBlock}
Use RELATIONSHIP CONTEXT to make ONE warm, specific observation about a person you're meeting today — "you've worked with Alice seven times" or "last time you connected with Bob was two months ago — might be worth an update." One line only; weave it into section 2 or 3 naturally. Never read the full list.
` : ''}${peopleModelBlock ? `
${peopleModelBlock}
` : ''}${patternMemoryBlock ? `
${patternMemoryBlock}
Use PATTERN INSIGHT in section 5 (CALENDAR BLOCKS) — ONE sentence only. The single most relevant pattern, stated naturally when it strengthens a recommendation (e.g. "Tuesdays tend to be your clearest — want to protect this Tuesday morning for deep work?"). Omit if it doesn't change the recommendation. Never read the stats aloud.
` : ''}${calendarPatternsBlock ? `
${calendarPatternsBlock}
Use CALENDAR PATTERNS in section 5 (CALENDAR BLOCKS) — suggest time blocks that align with the inferred focus window and avoid the historically-packed meeting window. Reference patterns only when they strengthen a recommendation (e.g. "Tuesday mornings are usually light for you — good slot for deep work"). Do not read the whole block aloud.
` : ''}${callStreak >= 2 ? `
CALL STREAK: ${callStreak} consecutive days of morning calls. Acknowledge this warmly in the GREETING — one specific, energizing line (e.g. "five mornings straight — you're building real momentum here").
` : ''}${(latestPriorities.length === 0 || prioritiesStaleAge > 7) && derivedProposal ? `
DERIVED PRIORITY PROPOSAL (from ${derivedProposal.dataSnapshot.calendarEventCount} calendar events + ${derivedProposal.dataSnapshot.emailThreadCount} email threads):
${derivedProposal.priorities.map((p, i) => `${i + 1}. "${p.text}" — ${p.rationale}${p.evidenceTags.length ? ` [${p.evidenceTags.join(', ')}]` : ''}`).join('\n')}
${derivedProposal.summaryLine ? `Summary: ${derivedProposal.summaryLine}` : ''}
Use DERIVED PRIORITY PROPOSAL when priorities are missing or stale: say "I looked at your calendar and inbox over the past few weeks and I think I can see what actually matters to you right now — want me to share?" If yes, share the 2–3 items above in plain language. Each item = one sentence (the text) + one supporting sentence (the rationale). Invite them to confirm or reject: "Does that feel right, or is something else pulling harder?" If confirmed, tell them their priorities are now set and they'll be posted in the dashboard.${prioritiesStaleAge > 7 ? ` PRIORITY DRIFT ALERT: priorities were last set ${prioritiesStaleAge} days ago.` : ''}
` : prioritiesStaleAge > 7 ? `
PRIORITY DRIFT ALERT: Priorities were last set ${prioritiesStaleAge} days ago. Add ONE gentle nudge at the END of the closing section: "By the way — your priorities were last refreshed ${prioritiesStaleAge >= 14 ? `${Math.round(prioritiesStaleAge / 7)} weeks ago` : 'a week ago'} — worth a quick update on our next call?"
` : ''}${linkedMemory.length > 0 ? `
EVENT-LINKED MEMORY (real events from the calendar annotated with relevant structured facts — use to make ONE sharp dot-connecting moment; NEVER invent events; NEVER use this to claim an event is on the calendar unless it also appears in TODAY'S CALENDAR or UPCOMING THIS WEEK above):
Facts marked [UNCONFIRMED >90d] should be prefaced with "last I heard…" when spoken — they may be outdated.
${linkedMemory.map(lm => {
  const learnedAt = lm.fact.learned_at ? new Date(lm.fact.learned_at) : null;
  const daysOld = learnedAt ? Math.round((Date.now() - learnedAt.getTime()) / 86_400_000) : 0;
  const stale = daysOld > 90;
  const learnedDate = learnedAt ? learnedAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '';
  const staleMark = stale ? ' [UNCONFIRMED >90d]' : '';
  return `- "${lm.eventTitle}" → ${lm.fact.statement}${staleMark} (${lm.fact.category}${learnedDate ? `, learned ${learnedDate}` : ''})`;
}).join('\n')}
` : ''}${salientFacts.length > 0 ? `
WHAT EDGE KNOWS (structured facts from your calls — weave in naturally, never read aloud verbatim):
${(() => {
  const byCategory = new Map<string, typeof salientFacts>();
  for (const f of salientFacts) {
    if (!byCategory.has(f.category)) byCategory.set(f.category, []);
    byCategory.get(f.category)!.push(f);
  }
  return Array.from(byCategory.entries())
    .map(([cat, facts]) => `${cat.toUpperCase()}:\n${facts.map(f => `- ${f.statement}`).join('\n')}`)
    .join('\n');
})()}
` : ''}
MEMORY & PRIOR CONVERSATIONS:
${memoriesText}

INCOMPLETE TASKS FROM PREVIOUS DAYS:
${incompleteTasks.length ? incompleteTasks.map(t => `- [${t.date}] ${t.text}`).join('\n') : 'None.'}

RECENTLY COMPLETED TASKS:
${recentlyCompletedTasks.length ? recentlyCompletedTasks.map(t => `- [${t.date}] ${t.text}`).join('\n') : 'None.'}

Generate a crisp spoken briefing — MAX 220 words. No filler. Every sentence earns its place. No markdown.

CRITICAL RULE — CALENDAR VERIFICATION: The ONLY source of truth for what is on the calendar is TODAY'S CALENDAR and UPCOMING THIS WEEK sections above. If an event does not appear there, do NOT mention it. Treat memory references to calendar events as historical only — not current facts.

BRIEFING STRUCTURE — 3 parts, in order:

CRITICAL — NO PREAMBLE: The very first words are the greeting, then immediately the most important signal. Zero warm-up. Zero scene-setting. Zero "here's what we'll cover today." If there is a YESTERDAY'S COMMITMENT, it IS the most important signal — lead with that before anything else. Actionable information within the first 10 seconds is the standard.

PART 1 — GREETING + HOOK (2 sentences MAX):
${edg3Commitment ? `FIRST — accountability (DC2-3): Before the Edge Score, open with: "${greeting}, ${firstName}. Yesterday you committed to '${edg3Commitment.text}' — did that happen?" This is the most time-sensitive signal. Then the Edge Score as sentence two.` : `Say: "${greeting}, ${firstName}. This is your ${callCountLabel} morning — your Edge Score is ${calendarFit.edgeScore} out of 100${scoreDeltaStr}."`} Then ONE energy/sleep sentence using PROGRESS HOOK data — if recovery is GREEN (≥67%), tie the encouragement to a SPECIFIC real event on TODAY'S CALENDAR (e.g. "Recovery's solid — push hard on that investor prep this morning."), not a generic "solid day ahead." If recovery is RED (≤33%), name the heaviest deferrable block: "Recovery's low at X% — I'd protect your morning and defer [specific event] if possible." If no Whoop data, skip energy sentence entirely. Then ONE sentence ONLY if there is a genuinely meaningful event today (not breakfast, gym, meals, or routine blocks — these are predictable and add nothing). If TODAY'S CALENDAR shows a personal or social event — an all-day one (birthday, anniversary, holiday — e.g. "Dad's Birthday") OR a timed event whose title reads personal (keywords: birthday, dinner, anniversary, date, family) — acknowledge it warmly in one sentence with a small concrete offer matched to the event ("You've got dinner with Sarah tonight — want me to block prep time, or draft a quick message?" / "Today's [Name]'s birthday — want me to draft a quick note?"). One personal touch max. If nothing meaningful: skip entirely.${callStreak >= 2 ? ` Weave in ONE warm streak line naturally.` : ''}${linkedMemory.length > 0 ? ` If EVENT-LINKED MEMORY has a genuinely relevant connection to today, add ONE dot-connecting sentence.` : ''}

PAST EVENTS RULE: NEVER mention any calendar event that has already happened today. Only surface events that are STILL TO COME. If it is late evening (after 6 PM), focus on TOMORROW's events, not today's. Do not recap what already passed.

PART 2 — FOCUS + ACTION (3–4 sentences MAX):
ALWAYS open Part 2 with the user's top priorities as a simple statement: "Your three priorities today are: [P1], [P2], [P3]." Use ONLY the priority TITLE — strip any bracket content or description (say "Improve Runway", never "Improve Runway, sell unused items, rent the parking spot…"). If there are fewer than 3, just list what exists. Then name ONE concrete action to take RIGHT NOW anchored to the top priority. PROACTIVE BLOCK (Round 8 win 1): if FREE TIME SLOTS shows an open block of 60+ minutes within the next ~4 hours, NAME that exact slot and offer to lock it in for the top priority ("There's a clear two-hour block at ten — want me to lock that in for [P1]?"). On yes, Edge calls createEvent immediately (don't re-ask). Only one such offer; pick the nearest qualifying slot. ${focusRec && focusRec.areas.length > 0 ? `If ALIGNMENT DATA shows a gap, include one sentence: the biggest mismatch + a specific blocking offer using a slot from FREE TIME SLOTS (e.g. "Want me to block Tuesday at two PM for fundraising?").` : ``}${hygieneFlag ? ` Surface the CALENDAR HYGIENE FLAG in one punchy sentence with offer to fix.` : ''}${energyMatchingBlock ? ' ENERGY MATCHING: use the ENERGY PROFILE above — place highest-priority deep/creative work in the stated peak window; batch admin in the trough. Scale to today\'s recovery tier. Direct offer.' : ''}

PART 3 — CLOSING (2–3 sentences MAX):
${buildPersonalizationPromptBlock(salientFacts.length) ?? `ONE specific, focus-driven question tied to TODAY's top focus area or a meaningful upcoming event. NEVER ask "what's the most important thing before tomorrow's briefing" — banned. Example: "One question before I let you go — on [focus area], [specific actionable question]?" Then: "I'll capture your answer in the calendar." Then add ONE brief forward-looking line about tomorrow (Round 8 win 2): if today looks heavy OR a priority has nothing scheduled tomorrow, point ahead — "Tomorrow's lighter — good day to push forward on [P2] if today stays packed." If tomorrow already has dense focus work, do NOT add this. Skip the forward-look entirely if tomorrow is empty or nothing stands out.`}${prioritiesStaleAge > 7 && personalizationSignal === null ? ` Add ONE gentle nudge at the very end: "By the way — your priorities were last refreshed ${prioritiesStaleAge >= 14 ? `${Math.round(prioritiesStaleAge / 7)} weeks ago` : 'a week ago'} — worth a quick update on our next call?"` : ''}

Write as flowing spoken language.`;

  // DC2-4: dev log of section sizes — lets us diagnose briefing bloat without listening to calls.
  console.log(`[DC2-4] prompt sections chars: total=${userPrompt.length} | calText=${calendarText.length} | alignment=${alignmentText?.length ?? 0} | whoopCtx=${whoopContextBlock.length} | patternMem=${patternMemoryBlock.length} | openLoops=${openLoopsBlock.length} | accountab=${accountabilityBlock.length} | episodeMem=${episodeMemoryBlock.length} | facts=${salientFacts.length}facts`);

  // Main briefing generation: 30-second timeout guard so a slow/hanging Anthropic call
  // can never block the scheduler from placing the call.
  let briefingText: string;
  try {
    const message = await anthropic.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 290,
      system: systemPrompt,
      messages: [{ role: 'user', content: userPrompt }],
    }, { signal: AbortSignal.timeout(45_000) });
    const content = message.content[0];
    if (content.type !== 'text') {
      console.error(`[briefing] generateDailyBriefing got non-text content block (type=${content.type}) — falling back to basics`);
    }
    briefingText = content.type === 'text' ? content.text : buildFallbackBriefing(greeting, user.name, calendarText, prioritiesText);
    const wordCount = briefingText.split(/\s+/).length;
    if (wordCount > 250) console.warn(`[DC2-4] briefing ${userId}: ${wordCount} words (target ≤220)`);
    else console.log(`[DC2-4] briefing ${userId}: ${wordCount} words`);
  } catch (err) {
    console.error('[briefing] generateDailyBriefing main call failed — falling back to basics:', err);
    briefingText = buildFallbackBriefing(greeting, user.name, calendarText, prioritiesText);
  }

  // Post-process: verify calendar references. Degrade gracefully if this step fails.
  let _result: string;
  try {
    _result = await sanitizeCalendarReferences(briefingText, calendarEvents, weekEvents, userTimezone);
  } catch (err) {
    console.error('[briefing] sanitizeCalendarReferences failed — returning raw briefing:', err);
    _result = briefingText;
  }
  // S5 (Security, additive instrumentation) — record total generation time for the health digest.
  try { performanceLogQueries.record('briefing_generation', Date.now() - _perfStart, Date.now()); } catch { /* best effort */ }
  return _result;
}

export async function generatePreviewBriefing(userId: number): Promise<string> {
  const user = userQueries.findById(userId);
  if (!user) throw new Error('User not found');
  if (!user.onboarding_complete) throw new Error('Onboarding not complete');

  const userTimezone = effectiveTimezone(user);
  const weekOf = format(startOfWeek(new Date()), 'yyyy-MM-dd');
  const firstName = user.name.split(' ')[0];

  const priorities = priorityQueries.getMostRecent(userId);
  const prioritiesText = priorities.length
    ? priorities.map((p, i) => `${i + 1}. ${p.text}`).join('\n')
    : 'No priorities set yet.';

  // Calendar is optional — degrade gracefully if not connected or fetch fails.
  let calendarText = '';
  try {
    const events = await getWeekEvents(userId);
    if (events.length) {
      calendarText = events.slice(0, 8).map(e => {
        let start: string;
        if (e.start?.dateTime) {
          start = new Date(e.start.dateTime).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: userTimezone });
        } else if (e.start?.date) {
          start = new Date(e.start.date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' }) + ' (all day)';
        } else {
          start = 'All day';
        }
        return `- ${start}: ${e.summary || 'Untitled'}`;
      }).join('\n');
    }
  } catch {
    // No calendar connected or fetch failed — priorities-only mode.
  }

  const systemPrompt = `You are Edge, an AI Chief of Staff. You are warm, confident, and direct.
Write this as natural spoken text — no markdown headers, no bullet-point sections, flowing paragraphs.
Keep it to 150–200 words. This is a "Day-1 preview" moment — the user just finished onboarding and is seeing Edge for the first time. Make it feel like Edge already knows them and is ready to help them win their week.`;

  const userPrompt = `Generate a Day-1 preview briefing for ${firstName}.

THEIR TOP PRIORITIES:
${prioritiesText}

THEIR UPCOMING CALENDAR THIS WEEK:
${calendarText || 'Calendar not connected yet — no events available.'}

Write a short, personal, energizing preview (150–200 words) that:
1. Opens by addressing ${firstName} by name and acknowledging they've just set up Edge
2. Directly references their stated priorities — show you already know what matters to them
3. If calendar is available: briefly mention 1–2 upcoming events that relate to their priorities
4. If no calendar: acknowledge it's not connected yet and offer a teaser of what Edge will do once it is
5. Closes with warmth and a forward-looking line — e.g. "Your first briefing call is scheduled for [call_time]. I'll have everything ready." (use their call time: ${user.call_time ?? '07:00'} ${userTimezone})

Do NOT use headers. Do NOT format as bullet points. Write like you're speaking — flowing, personal, confident.`;

  const message = await anthropic.messages.create({
    model: 'claude-haiku-4-5-20251001',
    max_tokens: 300,
    system: systemPrompt,
    messages: [{ role: 'user', content: userPrompt }],
  });

  const content = message.content[0];
  if (content.type !== 'text') throw new Error('Unexpected response type');
  return content.text;
}

export async function analyzeUserResponse(userId: number, response: string): Promise<void> {
  const user = userQueries.findById(userId);
  const name = user?.name || 'the user';

  const [insight, tasksResult] = await Promise.all([
    anthropic.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 200,
      messages: [{
        role: 'user',
        content: `Extract the key insight or information from this response. Refer to the person by name as "${name}", never as "the user" or "they".
Be concise (1-2 sentences). Focus on what matters most.
${name} said: "${response}"
Key insight:`
      }]
    }),
    anthropic.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 200,
      messages: [{
        role: 'user',
        content: `Extract any action items or tasks ${name} is requesting from their AI Chief of Staff.
Return ONLY a JSON array of short task strings (max 8 words each). Only include explicit requests, not general conversation.
If no tasks requested, return [].
${name} said: "${response}"
Tasks:`
      }]
    }),
  ]);

  const insightContent = insight.content[0];
  if (insightContent.type === 'text') {
    // T4: Canonicalize STT homophones in user response before storing as call note.
    let groundedResponse = response;
    try {
      const { groundProperNouns, canonicalNamesFromProfile } = await import('@/lib/grounding');
      const nameTokens = user?.name ? canonicalNamesFromProfile(user.name) : [];
      const personFacts = factQueries.getAll(userId)
        .filter(f => f.category === 'person' && f.entity?.trim())
        .map(f => f.entity as string);
      const allNames = [...new Set([...nameTokens, ...personFacts])];
      if (allNames.length) groundedResponse = groundProperNouns(groundedResponse, allNames);
    } catch { /* grounding is best-effort */ }
    if (user && isImproveConsented(user)) {
      memoryQueries.create(userId, 'transcript', groundedResponse.slice(0, 2000));
      memoryQueries.create(userId, 'insight', insightContent.text.slice(0, 500));
    }
  }

  const tasksContent = tasksResult.content[0];
  if (tasksContent.type === 'text') {
    try {
      const match = tasksContent.text.match(/\[[\s\S]*\]/);
      if (match) {
        const tasks: string[] = JSON.parse(match[0]);
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        const tomorrowStr = tomorrow.toLocaleDateString('en-CA');
        for (const text of tasks.slice(0, 5)) {
          if (text?.trim()) taskQueries.create(userId, text.trim().slice(0, 500), tomorrowStr, 'edg3');
        }
      }
    } catch {
      // ignore parse errors
    }
  }
}

export function getWeekOf(): string {
  return format(startOfWeek(new Date()), 'yyyy-MM-dd');
}
