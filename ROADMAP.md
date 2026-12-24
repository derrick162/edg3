# EDG3 — Coordination Constitution (read me first)

> ## 🧊 PRODUCT FROZEN (2026-10-09)
> Edg3 pivoted to **Edg3 AI** (agentic expert network) — new repo `C:\Users\Derrick\edg3-ai`,
> lane worktrees `edg3-ai-core` / `edg3-ai-security` / `edg3-ai-design`. **All feature work
> happens there.** This product stays DEPLOYED and RUNNING for Derrick's daily calls
> (critical fixes only, no new features). This repo is also the lift source for proven
> components (crypto, auth, rate limiting, admin patterns, the Vapi voice stack).

> **This file is the shared constitution for every EDG3 session.** It is
> auto-loaded into every session via `CLAUDE.md`. It does **not** hold the task
> backlog — it defines *how the parallel lanes work together without colliding*.
> The product manager routes feedback into the right lane; engineers build only
> in their lane. The work lives in two lane roadmaps:
>
> - 🛠️ **[`ROADMAP-CORE.md`](ROADMAP-CORE.md)** — the Core (features/product) lane.
> - 🔒 **[`ROADMAP-SECURITY.md`](ROADMAP-SECURITY.md)** — the Security & Reliability lane.
> - 🎨 **[`ROADMAP-DESIGN.md`](ROADMAP-DESIGN.md)** — the UX/UI Design lane. See also `DESIGN.md` (asset pack).
>
> Read this constitution, then read **only your own lane's roadmap**. Do not plan
> from memory or from `docs/EDG3-Roadmap.xlsx` — **that spreadsheet is deprecated.**
>
> **The Edg3 Flywheel:** Daily Call → Memory → Trust → Daily Call → repeat. Every item in every roadmap and pillar serves one of these three. When in doubt about priority, ask: which pillar does this strengthen?
>
> **Three permanent pillars** (infinite fallback backlogs, ordered by flywheel sequence):
> - 📞 **[`PILLAR-DAILY-CALL.md`](PILLAR-DAILY-CALL.md)** — connection reliability, briefing quality, OS framework (Phase 2)
> - 🧠 **[`PILLAR-MEMORY.md`](PILLAR-MEMORY.md)** — storage, learning, retrieval, compounding
> - 🔒 **[`PILLAR-TRUST.md`](PILLAR-TRUST.md)** — durability, accuracy, transparency, resilience

We optimize for **speed through isolation**: each lane runs flat-out in its own
worktree and branch, and integrates to `master` in small, frequent merges.

---

## 0. Roles
- **Product Manager (you + the Chief-of-Staff session)** — takes product feedback
  from the user, decides which engineer/lane owns it, writes it into that lane's
  roadmap, and keeps the lanes from colliding. Does not write feature code.
- **Core Engineer** — builds user-facing product (see `ROADMAP-CORE.md`).
- **Security & Reliability Engineer** — builds trust/secrets/infra (see `ROADMAP-SECURITY.md`).
- **UX/UI Designer** — owns the design system + the visual/UX of the app (see `ROADMAP-DESIGN.md` + `DESIGN.md`). Works the presentation layer; coordinates with Core on shared page files.

## 1. Who am I? (pick your lane)
| If your session is… | Lane | Roadmap | Branch | Worktree folder |
|---|---|---|---|---|
| **Edg3 Engineer (Core)** | 🛠️ Core | `ROADMAP-CORE.md` | `core` | `C:\Users\Derrick\edg3-core` |
| **Edg3 Engineer (Security & Reliability)** | 🔒 Security | `ROADMAP-SECURITY.md` | `security` | `C:\Users\Derrick\edg3-security` |
| **Edg3 UX/UI Designer** | 🎨 Design | `ROADMAP-DESIGN.md` | `design` | `C:\Users\Derrick\edg3-design` |
| **Product Manager / coordinator** | — | this file | `master` | `C:\Users\Derrick\edg3` |

If you don't know which you are, **stop and ask the user** before editing anything.

---

## 2. Isolation — git worktrees (the #1 rule)
**Never run two lanes in the same working directory.** Each lane gets its own
worktree (separate folder, separate branch, one underlying repo). One-time setup,
run from `C:\Users\Derrick\edg3`:

```powershell
git worktree add ../edg3-core     -b core
git worktree add ../edg3-security -b security
git worktree add ../edg3-design   -b design
```

Then point each desktop-app session at its own folder. After that, a lane only
ever edits files inside **its own** worktree folder.

## 3. Ownership map (who owns which files)
Stay in your lane's files — this is what makes parallel work conflict-free.

**🛠️ Core owns** — the product / feature surface:
- `lib/calendar.ts`, `lib/briefing.ts`, `lib/eventMatch.ts`, `lib/time.ts`
- `app/dashboard/**`, `app/onboarding/**`
- `app/api/briefing/**`, `app/api/calendar/**`, `app/api/memory/**`, `app/api/profile/**`, `app/api/tasks/**`, `app/api/onboarding/**`, `app/api/undo/**` (the *user-facing* side)
- New UI, new product flows

**🔒 Security & Reliability owns** — the trust / secrets / infra surface:
- `lib/auth.ts`, `lib/crypto.ts`, `lib/vapi.ts`, `lib/scheduler.ts`, `lib/undo.ts` (the *recording* side)
- `lib/gmail.ts` + `lib/google-auth.ts` — Gmail **read primitive** (`gmail.readonly` scope only; `deleteDraft` for undo compat). _(Email drafting removed R12; `createDraft`/compose scope deleted.)_
- `app/api/auth/**`, `app/api/admin/**`, `app/api/vapi/**`
- `app/login/**`, `app/admin-login/**`, `app/signup/**`
- Cross-cutting: rate limiting, encryption-at-rest, audit logging, idempotency, backups/durability

**🎨 Design owns** — the design system + presentation:
- `app/globals.css` — design tokens, component classes (`glass-card`, `btn-*`, `input`, `badge`, `orb`, etc.). The single source of visual truth; consolidate inline styles into here.
- Visual/UX direction, layout, copy polish, and design specs across all pages.
- `DESIGN.md` (the asset pack).

**⚠️ Shared — coordinate before touching** (see §5):
- `lib/db.ts` (schema — both lanes add tables/columns)
- `app/api/vapi/tool-call/route.ts` and `lib/vapi.ts` — **Core owns the calendar tool *behavior*** (the `createEvent`/`moveEvent`/etc. handlers + the tool/system-prompt guidance); **Security owns the *auth/secret + webhook integrity*** of these same files.
- **Page UI files** (`app/dashboard/**`, `app/onboarding/**`, `app/login/**`, `app/signup/**`, `app/page.tsx`, etc.) — **Core owns behavior/data/logic; Design owns visual/layout/copy.** Claim in the Status Board before editing, prefer small diffs, merge frequently. (Tie-break: Core wins on logic, Design wins on look.)
- `CLAUDE.md`, `AGENTS.md`, this `ROADMAP.md`, the lane roadmaps' structure
- Anything not clearly in one lane above

## 4. Integration — small, frequent, direct merges
1. Commit **small** and often on your own branch.
2. Before merging up, sync down (`git merge master` into your branch) so conflicts surface while they're tiny.
3. Merge your branch to `master` **as soon as a unit of work is green** — don't batch a day's work into one giant merge. Small batches = trivial conflicts.
4. `master` is the source of truth. If your branch and `master` disagree, `master` wins; rebase/merge on it.
5. Update **your lane roadmap's changelog** in the same commit that ships the work.

## 5. Shared-file protocol
For anything in the ⚠️ Shared list:
1. **Claim it** in the Status Board (§6) before editing.
2. Prefer **additive** changes (new column, new function) over rewrites.
3. Merge to `master` **immediately** after, then have the PM tell the other lane to sync down.
4. Tie-breaks: Security wins on security-sensitive files; Core wins on feature files; the PM breaks any remaining tie.

## 6. Status Board (live — keep it current)
Each lane edits **only its own row** when it starts/stops a unit of work, so the
other lane and the PM can see live ownership claims.

| Lane | Branch | Now working on | Touching files | Updated |
|---|---|---|---|---|
| 📱 Mobile IC | `cloud/*` | _(✅ **PR #2 Journaling Mode merged to master (9ae004d). 2451 green. Deployed.** Journal tab: Start Journal call (listen-first prompt, recorded + transcribed) + desktop screen recording (local download, 5-min cap). Follow-up parked: journaling as default for existing calls. Idle.)_ | — | 2026-07-30 |
| 🛠️ Core | `core` | _(✅ **R41 T0+T1 merged; T4 SHIPPED (2300 green) — pushed to origin/core.** T4 (DISPATCH.md): energy false-confirm fix — Part B (setEnergyLevel tool + energy_log + /api/energy/today) ALREADY existed; added Part A prompt guard ("never promise to change the Whoop indicator") + dashboard "(self-reported)" label. Now on a 10-min DISPATCH.md loop. ⚠️ Additive to Security `lib/vapi.ts` — Vijay sync down. Idle.)_ | `lib/vapi.ts`, `app/dashboard/page.tsx` | 2026-06-24 |
| 🔒 Security | `security` | _(✅ **S10 — trade-alert trust surface SHIPPED + PUSHED to origin/security (2495 green).** `POST /api/vapi/trade-alert` gates: constant-time key compare (never logged) → body validation (+ optional `alertId`) → target resolve → per-user kill switch → market-hours (DST-aware) → idempotency dedupe (before cap) → ≤3/day cap → dispatch seam + audit. Shared `guardTradeAlertKey()` gates BOTH endpoints (Core's GET watch-list feed must call it). `tradeAlertPoll` bucket for the poll. New `lib/tradeAlert.ts` + route + `claimTradeAlert` + `trade_alerts_enabled` column/audit (all additive). +32 tests. ⚠️ Handoff: Darren exports `initiateTradeAlertCall` from lib/vapi.ts + calls `guardTradeAlertKey` in his GET route. ⚠️ Go-live: `TRADE_ALERT_KEY` on both Railway services. S9 MERGED (4f895fc)+deployed. S1–S8 done.)_ | `app/api/vapi/trade-alert/**`, `lib/tradeAlert.ts`, `lib/db.ts`, `lib/rateLimit.ts`, `lib/idempotency.ts` | 2026-07-31 |
| 🔧 PM/CoS | `master` | _(✅ **Cloud branch `edge-call-feedback-v38s51` merged + pushed (28dbdfc). 2435 green. Deployed.** Fixes: declined/short-call gate (streak), memory freshness (`last_confirmed_at`), broader fact capture. ⚠️ **Vijay (Security) — sync down**: `app/api/vapi/webhook/route.ts` + `lib/vapi.ts` touched. Idle.)_ | `app/api/vapi/webhook/route.ts`, `lib/vapi.ts`, `lib/db.ts`, `lib/facts.ts` | 2026-07-01 |
| 🎨 Design | `design` | _(✅ **Dispatch D20–D30 ALL SHIPPED. Pillar sweep done — no unclaimed Design items remain in any pillar.** QA checklists require live call access (Derrick/PM). Idle — awaiting next dispatch.)_ | — | 2026-06-24 |
| 🎮 Game | `game` | _(✅ **Edg3 Game MVP MERGED to master (68a54e8) + DEPLOYED to the v1 service 2026-12-01.** Live at **`https://edg3.ai/game`** (a redirect in the edg3-ai app's `next.config.ts` → `https://edg3-production.up.railway.app/game`, where the game, its login and API actually run; `www.edg3.ai` is the edg3-ai service, not v1). Daily one-question call → avatar + town + ambient change → walkable town. Spec: `specs/edg3-game.md`. ⚠️ Additive touches to shared files: `lib/db.ts` (4 tables + `briefings.is_game`), `lib/vapi.ts` (`maxDurationSecondsOverride`), `lib/scheduler.ts` (game sweep in the minute tick), `app/api/vapi/webhook/route.ts` (is_game branch) — other lanes sync down. Next: two real calls on a tester's phone (live-call prompt behaviour unverified).)_ | `lib/game/**`, `app/game/**`, `app/api/game/**`, `public/game/**` | 2026-12-01 |

---

## Changelog
- **2026-12-23** — **All automatic calls and their Claude jobs are off (Derrick: stop burning credits).** `AUTO_CALLS_PAUSED=1` (already set on `edg3`) now also stops the Zone 3 daily call for every player, the nightly briefing prep, the nightly score, the weekly and monthly memory summaries and the priority-gap alert. Calls a person asks for still work. The game says "Daily calls are switched off for now." instead of a call time. The daily Zone 3 copy check and the weekday morning brief (Claude cloud tasks) are switched off too. Remove the variable to bring it all back. `lib/callsPaused.ts`.
- **2026-12-22** — **Zone3 daily copy check: 2 false lines fixed.** (1) Landing page, Reflections: "A few minutes, out loud, whenever you want one." is now "A few minutes, out loud, any time from 7 in the morning." (no call rings before 7 AM in the account's time zone, reflections included: `QUIET_HOURS_END` in `lib/vapi.ts`). (2) Call history: "Tap one to read it back; calls from now on also keep the audio." is now "Tap an answered call to read it back and play it." (every game call has been recorded since 2026-12-01, so "from now on" read as if recent calls had no audio). Guard in `copyTruth.test.ts`. Everything else checked true: the 25 milestones and their progress lines, the room's cards and buttons, adventure, story and archive screens, pet and hatching screens, the guide's screen, Insights, Goals, Settings and music, the energy breakdown, the welcome questions and starter plan, the call script's promises, the join page.
- **2026-12-21** — **Zone3 daily copy check: 4 false lines fixed (the guide never needs things, or energy, to go outside; she goes out any day the player sends her).** (1) Daily opener: "Help Orbit fill up on energy today, so she can get out to explore and grow." is now "Help Orbit fill up on energy today. It brings her home from exploring sooner." (energy shortens a trip; it is not needed to start one). (2) Before her first adventure the call script told her she was "gathering what you need to go outside"; it now says she can head out any day the player sends her, and is gathering what she needs to go further (`lib/game/prompt.ts`). (3) The window line's prompt no longer says her things are what she needs "to go out and explore" (`lib/game/windowLine.ts`). (4) Your items, empty: "Everything Orbit gathers for going outside" is now "Everything Orbit gathers for life out there". Guard in `copyTruth.test.ts`.
- **2026-12-20** — **Zone3 daily copy check: 5 false lines fixed.** (1) A reflection or a goal call the player tapped opened with "Here's today's question."; it now opens "Here's the one you picked." (`picked` in `lib/game/prompt.ts`). (2) On a call while the room shows the guide out on an adventure, the script still had her at home and counted that trip as done; it now says where she is, and that she is phoning from out there (`outingsFor` in `lib/game/calls.ts`; the closing hint about looking out at the sea is reworded too). (3) Adventure stories always said "today" and "I spent the day", though a story can be opened days later and energy can make a trip an hour long; the story prompt now knows the day and how long she was out, and the scenes and backup stories claim neither. (4) The story prompt had her landing one day too early (Day 12 is eleven days after landing). (5) Landing page: "Talk for as long as you like" is now "Talk for two minutes or ten" (a call ends at fifteen minutes). Guards in `copyTruth.test.ts` and `adventure.test.ts`.
- **2026-12-19** — **Zone3 daily copy check: 10 false lines fixed.** Item cards now fit every way the item is earned (a call can earn these by talk alone, and some goals did not match the words): Rock hammer "Because you told {him} about making or fixing something." (was "made or fixed something with your hands"), Trail rations "...or told {him} about food", Kite "Because you did something fun, or told {him} about it.", Translator pin "...or told {him} about reading", Medkit "Because you talked about looking after your health, or someone else's.", Collecting satchel "Because you looked after your space." ("Water the plants" earns it), Two-cup kettle "Because you made time for someone, or told {him} about them." ("Pet a dog or cat" earns it). The backup word rules no longer read a goodbye "thanks" as gratitude for a person, or "back home" / "better than" as good news (`lib/game/items.ts`). No phone number: the message now says where in Settings to add one (the screen behind "Change guide or call time"). The backup item note no longer says "The coast is a little less far away today" (the room is by the sea). At the window after a single call, the guide is no longer asked to name a pattern across "recent talks" or how far you have come since an "earlier" one. Guards in `copyTruth.test.ts`.
- **2026-12-18** — **Zone3 daily copy check: 3 false lines fixed.** (1) On calls the guide was told she has "not explored yet" the planet and is still getting ready to go outside, even after days of adventures; the call script now knows how many trips she has been on and where the latest went, never says she has not been out, and does not make up what happened (`outings` in `lib/game/prompt.ts`; before the first adventure it reads as before). The item notes' and window line's prompts no longer say "everything still unexplored" or "only just landed". (2) After two calls where no topic fitted, the opener said "We've been on spark the last couple of calls"; calls with no topic no longer count as the same topic, so she asks the day's question (`nextQuestionFor` in `lib/game/calls.ts`). (3) Star chart: "Because you talked about the sky." is now "Because you talked about the sky or the weather." (rain or sunshine earns it too). Guards in `copyTruth.test.ts`.
- **2026-12-17** — **Zone3 daily copy check: 6 false lines fixed.** After-call screen: "+N energy" counted everything earned since the call before (goals ticked in between too); it now shows only what that call earned (`energyFromCall` in `lib/game/engine.ts`, sent as `earned` on the newest answered call), and "Energy saved" on a call that earned nothing now reads "Your energy so far". Item cards said "You ticked" for goals done on a call or with a photo; they now say "You took the call for" or "You took a photo for". Sun visor "Because you got outside in daylight" is now "Because you got outside" ("Step outside once" can be at night). Translator pin "Because you learned something new" is now "Because you learned or read something new" (the "Read some good news" goal earns it). One backup voicemail line claimed "I was thinking about how much you show up for things"; it now reads "Whatever you show up for today, I hope it shows up for you a little too." Also: when the model is away, a call where someone "passed" (died) no longer counts as good news. Guards in `copyTruth.test.ts` and `planetAwards.test.ts`.
- **2026-12-16** — **Zone3 daily copy check: 8 false lines fixed.** Landing page: "A different question. On a different thing. Orbit doesn't repeat herself." now says the new question often picks up from last time and you can ask to change the subject (the next question is written to build on the last answer). "Everything in Zone 3 comes from a short phone call" is now "The heart of Zone 3 is a short phone call", and the search description no longer says goals and the pet come from the call. Welcome gift note: "You told me a tidy space matters to you" is now "Going by your answers, we could start with a tidy space" (the areas are worked out from the answers, the player never said them). Signal beacon: "Because you checked in on an old friend" is now "Because you told {him} about someone you have been meaning to check in on" (the goal is a call that asks exactly that). The room's card and after-call screen no longer say an item for the guide is "for you". The "tidied into storage" message stays in the parked town. Guards in `copyTruth.test.ts`.
- **2026-12-15** — **Zone3 daily copy check: 11 false lines fixed.** Settings said "{guide} calls at 9:00 AM" while calls were paused; it now says they are paused. Its "Change call time" button opens a screen that also sets the guide, so it reads "Change guide or call time" (toast to match). The setup screen now says "Pick 7 AM or later. Earlier calls are held back, so they may not ring." (`QUIET_HOURS_END` in `lib/vapi.ts`; the 2026-12-07 check wrongly said nothing stops an earlier time), Settings warns a player who already has an earlier one, and the refusal names the account's time zone instead of "where you are". After a call: "is glad you picked up" (was "glad you called"). The welcome gift's card says it is for the player, not the guide. Reflection closes no longer mention the town or a jar to look in. Window line "Look at all that sea" (was "that coast"; the clip is open sea). Call history no longer calls a ringing call unanswered. Landing page: "You keep your energy and everything Orbit has gathered" (was "Nothing goes back to zero"; a run of calls does). `/api/game/state` sends the zone calls are placed in. Guards in `copyTruth.test.ts`. ⚠️ Open for Core: "Change guide or call time" opens with Orbit and 9:00 AM picked, not the player's own, so a Vinyl player who only changes the time becomes an Orbit player. ⚠️ Open for Security: `isAfterQuietHours` lets midnight to 1 AM through on Node 20 (the hour reads as 24), which is the `lib/vapi.test.ts` failure in CI.
- **2026-12-14** — **Zone3 daily copy check: 2 false lines fixed.** The Journal item's card said "Because you wrote something down." even when it came from a call that only talked about writing; it now reads "Because you wrote something down, or told {him} about writing." The "Everything Orbit needs" milestone said talking and goals get all thirty things, but one (the Message bottle) needs a friend invited, and the room has no invite button; it now reads "Keep talking with {him} and doing your goals and reflections. One of the thirty comes from inviting a friend, and that is not in the room yet." Guard in `copyTruth.test.ts`. Everything else checked true: the other milestones, the thirty items, pet and hatching screens, adventure and archive screens, the after-call screen, Insights, the guide's screen.
- **2026-12-13** — **Zone3 daily copy check: 4 false lines fixed.** Three of Orbit's items described things the game does not do: the Tide map "fills in as you talk" (there is no map that changes) now reads "A hand-drawn map of the coast, so she can find her way out and back."; the Pocket compass "Points to whatever you said matters most this week" (nothing tracks that) now reads "Helps her pick a direction and keep to it."; the Dawn helmet "The first thing she needs to step outside... Her first walk on the planet" (adventures go out without it) now reads "A clear visor with a soft lining, for long walks out under the planet's sky." (guide's own pronouns filled in). The welcome screen's "Orbit remembers, so the place becomes yours" (nothing in the room changes) now reads "Orbit remembers your recent calls and talks about them" in the room (the town keeps its wording). Spec `specs/zone3-orbit-items.md` updated; guard in `copyTruth.test.ts`. Everything else checked true: the call script, the room's cards and buttons, adventures, pet and hatching screens, milestones, toasts, Insights, add-goal screen, reflections, the guide's screen.
- **2026-12-12** — **Zone3 daily copy check: 2 false lines fixed (the guide at the window, when the model is away).** The window view is one fixed clip, open sea at sunset with the ringed planet, so "The light changes a little every time we come to this window. So do you, {name}." now reads "The sea looks the same from here every time, but it is never quite the same water. Same with you, {name}.", and "Every road down there starts at somebody's front door. Yours too, {name}." (there are no roads in view) now reads "Every trip I take out there starts with one step out the door. Yours too, {name}." The window prompt in the room now tells the guide the view never changes (no new light, weather, roads or people out there). Guard in `copyTruth.test.ts`. Everything else checked true: pet hatching and pet screen, the room's cards and buttons, Insights, the adventure archive, add-goal screen, guide's screen, toasts, voicemail lines, daily opener lines.
- **2026-12-11** — **Zone3 daily copy check: 1 false line fixed.** The adventure card before it opens said "Orbit heads out after your daily call, or at 10 AM. Whichever comes first."; she never leaves on her own (at that point the Go on an adventure button opens, and the player still taps it). It now reads "Orbit can head out after your daily call, or at 10 AM. Whichever comes first. Then tap Go on an adventure to send her." (guide's own name and pronouns filled in). Guard in `copyTruth.test.ts`. Everything else checked true: milestones, pet and hatching screens, adventure and story screens, guide's screen, calls list, Insights, Goals and Reflections, Settings, setup screen, toasts, the call script, voicemail and window lines.
- **2026-12-09** — **Zone3 daily copy check: 1 false line fixed.** The "Unlock new music" milestone said "More calm tracks for the room"; it unlocks one song ("Alien Ocean Waves II", two songs in all). It now reads "A second calm song for the room, so you can pick what plays in the background." Guard in `copyTruth.test.ts`. Everything else checked true: pet hatching and pet screen, adventures and the story screen, the daily opener, the after-call screen, the guide's screen, Insights, milestones, calls list, camera and album, Settings and toasts.
- **2026-12-08** — **Zone3 daily copy check: 1 false line fixed.** With no energy yet, the energy breakdown said "Take Orbit's call or finish a goal at Home to earn your first energy"; the room has no Home (goals are in the Goals tab). In the room it now reads "Take Orbit's call or tick off a goal in the Goals tab to earn your first energy." (the town keeps its wording). Guard in `copyTruth.test.ts`. Everything else in the room checked true: milestones, adventure, pet and hatching screens, Settings and music, guide card, Insights, calls list, goals and reflections, item reasons, toasts.
- **2026-12-07** — **Zone3 daily copy check: 3 false lines fixed on the setup screen (Change call time).** "Answer in your own words, and the room changes with you" now reads "Answer in your own words. Some calls bring Orbit something new." (nothing in the room changes after a call). "Not before 7 AM. Your time zone comes from your phone number." now reads "This is New York time." (the account's real zone): nothing stops an earlier time, and every Zone3 sign-up is stored on New York time by default, so the phone number is never used. ⚠️ Open bug for Core: a player outside Eastern time is called at the wrong hour (no way to set a time zone in Zone3). Guard in `copyTruth.test.ts`.
- **2026-12-05** — **Zone3 daily copy check: 1 false line fixed.** The first-adventure milestone said Orbit "heads out along the coast for a few hours"; adventures now alternate between the shore and the glowing forest and last up to eight hours (energy brings her home sooner). It now reads "Orbit heads out to explore the planet for up to eight hours. Your energy brings her home sooner." (guide's own name and pronouns filled in). New guard in `copyTruth.test.ts`.
- **2026-12-04 (78)** — **Zone3: call recordings play in the app (Derrick: still would not play).** The fix of 2026-12-02 streamed the recording through our server, but the stored address points at Vapi's private bucket, which answers "400 Authorization" to anyone, so the player still got nothing. The audio route now asks Vapi's API for a short-lived download link on every play (`GET /call/:id/mono-recording` with our key, a 302), streams it with seeking, and never stores the link or sends it to the browser; the old address stays as a fallback. Checked against his calls of this morning: the API gives the link and the audio comes back (206, audio/wav). `app/api/game/calls/[id]/audio/route.ts`.
- **2026-12-04 (77)** — **Zone3: never the same walk on screen twice running (Derrick: his second adventure walked up the coast again, to the ridge after the walled garden).** Five adventures share two clips (the forest has its own, the rest walk the shore), so "never the same adventure as the last" still showed the shore twice. The picker now never repeats the last adventure's clip while another exists, so after any shore adventure comes the forest, and after the forest a shore place not visited yet. `pickAdventureType(previous, rand, clipOf)` in `lib/game/adventure.ts`, looking at the whole history. +1 test. His current ridge trip was already under way and stays as is; the next one is the forest.
- **2026-12-04 (76)** — **Zone3: an adventure opens after the daily call or at 10 AM, whichever comes first (Derrick).** The room button always reads **Go on an adventure** (it read "Take Orbit's call to send her out"). Before it opens, tapping it shows a small card: "Orbit heads out after your daily call, or at 10 AM. Whichever comes first." with **Call me now** and **I'll wait until 10 AM**. 10 AM is in the player's own time zone (`ADVENTURE_OPENS_HOUR`, `opensHour` on the view); still one a day. With today's story archived the button reads "Next adventure tomorrow". Milestone hints updated. +1 test.
- **2026-12-04** — **Zone3 daily copy check: about 30 false lines fixed (room mode).** Call endings in the room no longer hint that the room will sound, smell, grow or tidy differently (nothing in the room changes after a call; new `ROOM_CLOSING_STYLES` about the guide and her planet). Welcome screen and Settings no longer say each answer changes the room. Window lines no longer ask the player a question or promise to keep an answer (there is no way to reply at the window), and no longer say "Tomorrow we start" or "This place fills in". Weather talk no longer shows a town sky line on the after-call screen; garden and mailbox toasts stay in the town. Call error toasts lose their em dashes ("Daily calls are paused. Turn them back on in Settings."). "Change call time" no longer says questions follow. The item card heading says "For Orbit", not "New in your room". Music says "Plays when sound is on" when muted. Insights shows "Not read yet" instead of a made-up Steady / Medium energy on calls the model has not read, and "about 1 minute". The guide card's "goals done" counts goals only (it counted reflections, adventures and the gift). "Seven days in a row" resets after a missed day. Item lines: Thermal cloak "looked after your sleep three days in a row", Trail rations "took care of a meal", Breathing stone "took a moment for yourself" (each matches its real rule). Calls list "Your recent calls" (it shows 60). Voicemail "calling for a chat" (not "our usual chat" on a first call). Door call no longer promises to try again; door page says Zone 3, not Edg3. Join and landing pages: "meet your guide", "pick your guide", taking her call is one way to give energy, no Tuesday-to-Friday memory claim. `/\bpet\b/` left NOT_BUILT_YET (pets shipped); three new guards in `copyTruth.test.ts`. Also fixed a clock-dependent adventure test that failed in the early morning.
- **2026-12-03** — **Zone3: the "How I've grown" reflection can be found.** Derrick read the milestone ("do the How I've grown reflection in the Big picture tab") and could not find it: it opens on day 14 and was hidden from Reflections until then, and the milestone only said so on tap. Now the reflection is listed in Big picture with "Opens on day 14" in place of Call me (and "day 3 of 14" under it), the milestone row reads "Day 3 of 14. Then it is waiting in Reflections, Big picture." (from day 14: "Open now"), and the server refuses a call for it before day 14. +2 assertions.
- **2026-12-03** — **Zone3: the guide knows what day it is.** At the window Orbit called a walk with Derrick's dad "tomorrow" on the day it was happening: past calls reached her with a bare date and no "today". New `lib/game/dayAware.ts` labels every replayed call relative to today ("yesterday (Wednesday, December 2)"), states today's date, and adds one rule (time words belong to the day they were said; "tomorrow" said yesterday is today; a passed plan is over, so ask how it went). Applied to the window line, the call script (the last call was always labelled YESTERDAY, even days later), the voicemail line and the adventure stories. +2 tests.
- **2026-12-03 (75)** — **Zone3: a second song for the room, picked in Settings (Derrick).** "Alien Ocean Waves II" (his second Suno take, 3 min 14 s, re-encoded to 96 kbps with tags stripped, `public/game/room/music-2.mp3`; checked it is a different recording from the first) opens with the "Unlock new music" milestone, now **day 3 or 15 energy, whichever comes first** (was energy only), so music arrives before the pet's egg (day 5 or 20 energy). Settings has a **Music** section listing the songs: tap one to play it (the pick is kept on the device); a song not open yet says "Opens on day 3, or at 15 energy". The first time it opens, a note says "New music for your room. Pick a song in Settings". The milestone reads "Day 2 of 3, or 8 of 15 energy" on the way and "Pick a song in Settings." once done. `ROOM_TRACKS` / `trackFor` in `lib/game/mode.ts`, `musicUnlocked` on the state. +2 tests. Not clicked through signed in (the local test sign-in was blocked); tests and build pass.
- **2026-12-03 (74)** — **Zone3: the daily opener shows Derrick's alien sea-and-sky photos.** Thirty pictures (five sheets of six, every one with the ringed planet in the sky so it reads as another world: clear blue noons, haze, overcast, sunsets, dusks, moonlit and starry nights, a second moon now and then) replace the drawn placeholders at `public/game/daily/day01..30.jpg` (768 square, 1.4 MB in all), mixed across the sheets so neighbouring days look different. The fade behind the daily inspiration is a little deeper and longer, with a firmer shadow on the words, so the quote and its gold last word stay readable on the brightest skies (checked on the hazy and overcast ones; the planet stays visible below the words).
- **2026-12-03 (73)** — **Zone3: 25 milestones (Derrick: "I've already done 11 of 13. I feel like we need more").** Twelve new, each counting something real: 25, 50, 75 and 100 calls; **How you've grown** (a new deep reflection, "How I've grown", in Big picture from day 14: what feels different now, what got lighter, what you do now that you did not, what you want to keep growing); **Everything Orbit needs** (all 30 items); and Seven days in a row (calls; a missed day starts a new run, nothing is lost), Ten things for Orbit, Ten reflections, 50 goals done, Ten adventures, 100 days with Orbit. Counted ones show where you are ("5 of 30 things", "6 of 7 days in a row"). `streakReachedOn`, `itemDates` / `adventureDates` facts, `gameQueries.adventureStarts`, `opensOnDay` on a reflection (the Reflections list hides it until then). +5 tests.
- **2026-12-03 (72)** — **Zone3: an item no longer looks like the reward for a goal that did not earn it (Derrick ticked "Tell a parent I love them" and "Thank someone who helped me" and got the Breathing stone, "for" the Work cooldown reflection).** Two causes, both fixed. (1) No item was earned by a loved-ones goal (only "Check in on an old friend" earned the Signal beacon), so ticking one handed over an older item the player was owed. Any loved-ones goal now earns the **Two-cup kettle** (as well as telling Orbit about someone you love); its line is now "Because you thought of someone you love." (2) When a goal is ticked or a call finishes a reflection, an item that action earned is handed over first (`preferEarnedBy` in `lib/game/items.ts`). Anything else handed over is a catch-up: its card says so ("Because you did a Night reflection. Something from earlier: you did the "Work cooldown" reflection on Dec 2."), dated in the player's own time zone, and an owed item given after a call no longer carries the call (it said "Something new from your call"). Reflection rows are written only when a reflection call is answered, so the card names a reflection the player really did. Spec row 22 updated. +5 tests.
- **2026-12-03 (71)** — **Zone3: an adventure opens each day after the call (Derrick).** Replaces "from day 2": once the player has taken that day's call with their guide (the scheduled call or Call me now; voicemail, a few words, a missed call and friends' door calls do not count, the Insights rule), "Go on an adventure" opens, one a day, in the player's own time zone, so day 1 counts too. Before the call the button reads "Take Orbit's call to send her out" and tapping it has the guide call now ("Orbit is calling you now" while it rings); after today's adventure it waits for tomorrow's call. `answeredCallOn` in `lib/game/adventure.ts`; the view's `opensOnDay` is now `calledToday`. +3 tests.
- **2026-12-03 (70)** — **Zone3: sound starts on, the story's voice always plays on a tap, stories can be archived, and Insights opens at once (Derrick).** (1) **Sound is on whenever the app opens** (it was off, so the story's voice was never loaded and "Hear it in Orbit's voice" did nothing); browsers play nothing before the first tap, so that tap starts the music. Tapping "Hear it" now always plays, even with sound off, and while it plays the button reads **Stop audio**. The walking clip behind a story pauses once the words are up and loses its blur (the app closed when a three-minute story ended on his phone; a blurred video under long audio is the likely strain, not confirmed). (2) **Archive story** under "Go back home" on the story screen: the story leaves the room ("Next adventure tomorrow" until the next day) and a fourth tile, **Adventures** (how many she has gone on), on the guide's screen opens every story heard, newest first; tap one to read it, and hear it again when its voice was made the first time (nothing new is made). New `game_adventures.archived_at` (additive), `GET/POST /api/game/adventure/archive`, `app/game/AdventureArchive.tsx`. (3) **Insights answers from what is saved** (it waited for the model to read any unread call before showing anything, and retried a failed read on every open): new calls are read behind the tab while "Across your calls" says "Updating with your newest call…", a failed read rests an hour, and the last view stays in memory while the app is open so going back to the tab is instant. +3 tests.
- **2026-12-03 (69)** — **Zone3: Vinyl's forest walk is in** (`public/game/room/vinyl/adventure-forest.mp4`, 8.4 s, 3.3 MB, same one-second dissolve loop as Orbit's). Both guides now have their own clip for the forest adventure and their own shore walk for the rest.
- **2026-12-03 (68)** — **Zone3: Vinyl is a guide you can pick; adventures get their own clips; item cards name what really earned them.** (1) **Vinyl's shore walk** (`public/game/room/vinyl/adventure.mp4`, 9.1 s, 2.9 MB) and **Orbit's walk through the glowing forest** (`public/game/room/adventure-forest.mp4`, 8.4 s, 2.8 MB) are in. The camera follows the walker in both, so no frame matches the first; each loop ends in a one-second dissolve back to the start (seam within the normal change between frames). With all four of his clips in, **Vinyl is offered at sign-up**: "Pick your guide", Orbit first. (2) **Each adventure can have its own clip** (`adventureClipFor` in `lib/game/mode.ts`, `byType`): the forest plays Orbit's forest walk, every other adventure the guide's shore walk; Vinyl walks the shore for the forest until his forest clip lands. Derrick read "Orbit is back from the garden" after watching her walk the shore: the away line now reads "{name} is out exploring, on the way to an old walled garden up the coast" (forest: "deep in a glowing forest past the far end of the beach"), and the back card says "back from the walled garden up the coast". (3) **Item cards name what earned them** (Derrick: "I don't think I tidied up a thing today"): items earned by goals and reflections come from anything in the history and are handed over one at a time, so an item can arrive days after the goal. The satchel no longer says "today", and every goal- or reflection-earned card adds the real goal and day, worked out when shown: "Because you tidied one thing. You ticked "Make my bed" on Dec 2." The player's own goals never count toward a category (his medication goal did not earn it). Also: "your items" lowercase in the items pointer. +4 tests.
- **2026-12-03 (67)** — **Zone3 Insights, fixed after Derrick read his own (low energy only on the glitched days; "Technical trouble, 2 calls" under Keeps coming up).** Vapi's logs show the "glitched" calls (Dec 1 10:00, Dec 3 9:00 and 9:30) reached his voicemail, and the voicemail menu ("At the tone, please record your message…") was transcribed as if he said it, which read as low energy. Now: (1) a call that reached a voicemail menu, or where the player said under 30 words or spoke under 12 seconds, gets no mood and no energy, shows as "reached your voicemail" or "a short call, not enough to go on", and counts toward nothing (strip, patterns, usual pace). (2) Energy is judged by what was said, not how much or how fast: poor sleep, being worn down, being hit hard by a family member's health, bad news or a setback, feeling unproductive are low energy even on a long, composed call; pace and pauses only break a tie (a short, halting call is often a bad line), and the reading without the model no longer guesses energy from pace. (3) Nothing about the call itself is ever kept (technical trouble, connection, cutting out, mishearing, the app, the game, the guide): the prompt says so and those topics are dropped. (4) Every reading made under the old rules is read again on next open (`READING_VERSION` 2, saved readings replaced). +4 tests.
- **2026-12-03 (66)** — **Zone3: Insights, the fourth tab (Derrick: "every call, analyze mood, energy and stressors"; plus energy triggers, recurring wins and blind spots).** Step 1, no new service. Each answered call (not missed calls or friends' door calls) gets a card: a mood in gentle words (Bright, Calm, Steady, Tired, Stretched thin, A bit low, Mixed), energy (low / medium / high, three bars), one line the guide noticed, and on tap what came up in the player's own words: On your mind, Went well, Gave you energy, Took your energy, plus how they sounded next to their usual ("You talked for 3 minutes, a little slower than usual and with longer pauses than usual"). The words are read by Haiku from the transcript; the voice signals come from the call's own timing in Vapi (when each sentence started and ended: talk time, words a minute, pause before answering, share of the talking), fetched read-only when the call is read, so past calls get them too. Above the cards: "Your energy, call by call" (the last 14 calls) and, from three read calls, **Across your calls**: Gives you energy and Takes your energy (energy triggers), Keeps going well (recurring wins), Keeps coming up, and **Worth a look** (the blind spot: a worry on three or more calls, never once as something going well, and not on the goals list). Topic labels are reused across calls so patterns line up. A friend noticing, never a score: clinical words never reach the screen, and the tab says it is a guess, not a measurement. Readings are saved encrypted (`game_call_insights`, in the deletion order), read once per call, up to four new calls per open (the tab asks again while more are waiting); a failed read shows a plain timing line and is tried again next time. On narrow phones the four tab pills drop their icons so every label fits. `lib/game/insights.ts`, `app/game/RoomInsights.tsx`, `GET /api/game/insights`. +14 tests. Step 2 (real tone of voice from the recording, an outside voice-emotion service) is not built: it needs Derrick's go-ahead on the vendor, the cost and a privacy page update.
- **2026-12-03 (65)** — **Zone3: Vinyl's window clips are in (Derrick's renders: getting up from the chair, and standing at the window).** `public/game/room/vinyl/window-walk.mp4` (5 s, plays once, 0.97 MB) and `window.mp4` (the loop, 4.4 s, 0.31 MB). The loop is cut from frames 9 to 120 of the render, which nearly match, with a quarter-second blend, so it repeats without a jump (its seam is smaller than the normal change between two frames). A Vinyl guide now sits in his own chair, gets up and stands at his own window. Still Orbit's: the adventure walk. When Vinyl's lands, add its paths and set `ready: true` for a01 in `GUIDE_ROOMS` (`lib/game/mode.ts`), and he appears at sign-up.
- **2026-12-03 (64)** — **Zone3: Vinyl is ready to be a guide the moment his last clips land (Derrick: "Yes, start now").** (1) **His own words:** every line that spoke of Orbit as "she/her" now uses the player's own guide's pronouns (`lib/game/pronouns.ts`: Orbit she/her, Vinyl he/him, anyone else they): the thirty items' "what it does" and "because" lines (written with `{she}`/`{him}`/`{his}` and filled in for the card, Your items, the item note prompts, the window line), the milestones ("His first adventure", "Pick up when he calls"), the energy line ("brings him home 6 hours sooner"), the items pointer and the daily energy ask. The adventure away lines say "on the way to" and the "already out" messages no longer say "She". The item note Orbit falls back to without the model is now first person all the way ("Because you have been with me a whole week", where it read "with her"), and the item picker prompt no longer names Orbit. (2) **His own room clips:** each guide has a clip set (`roomVideoFor` in `lib/game/mode.ts`); Vinyl plays his chair loop now and Orbit's window and adventure clips until his own are in. (3) **Sign-up choice:** the room offers every guide whose clips are all in ("Pick your guide"); today that is Orbit alone, so nothing changes for new players. When his window walk, window loop and adventure walk arrive: add their paths and set `ready: true` for a01 in `GUIDE_ROOMS`, and Vinyl appears at sign-up. The setup API refuses a guide that is not ready, except a player keeping the guide they already have. Checked in the dev build as Vinyl (his chair, "brings him home", "His first story") and as Orbit (unchanged). +10 tests.
- **2026-12-03 (63)** — **Zone3: petting no longer flashes a grey icon over the pet (Derrick, petting Rusty on his phone).** Each tap rebuilt the pet's video to replay the squish, so the clip reloaded and Android showed its own video icon for a second. The clip now stays on screen (checked: the same video keeps playing through taps), the squish replays around it, and the pet's picture stands in while the clip loads.
- **2026-12-03 (62)** — **Vinyl's chair clip is in (nothing uses it yet).** Derrick's render of Vinyl in the same leather chair by the window (for players who pick Vinyl as their guide) is `public/game/room/vinyl/home.mp4` (768 x 1344, 8.3 s, silent, 0.68 MB; poster `home.jpg`), looped between its closest-matching frames (21 and 238) with a 0.75 s blend. Offering Vinyl as a choice also needs his window and adventure clips and a pass over the room's she/her copy (Room, the adventure story, voicemail, item notes, the call script); not built yet.
- **2026-12-03 (61)** — **Zone3: every alien pet has its clip now (Derrick's nine renders, same table and sunset as the Copperbloom).** `public/game/pets/<id>.mp4`, 640 square, silent, 0.4 to 0.5 MB each (4.4 MB for all ten). Each render ends in a different spot from where it began, so its last 0.75 s is blended into its first frames and it repeats without a jump; the Glowarch loops between its two closest-matching frames with a one-second blend, because its glow changes brightness. The burst of movement in the middle of every clip is the pet's happy wiggle (the background holds still), not a camera jolt as noted for the Copperbloom in (58).
- **2026-12-03 (60)** — **Zone3 milestones: "Unlock new music", and finished ones at the bottom (Derrick).** New third milestone: reach 15 energy (not spent) and new music is unlocked; the row counts up ("8 of 15 energy"), then reads "Done Dec 3. The new tracks are on the way." until Derrick's tracks and the music picker land. The unlock is recorded the first time energy reaches 15 (`room_music` in `game_milestones`), so a pet's meal that drops energy below 15 never takes it back. The Milestones tab now lists what is still to do first, and finished milestones under a Done label at the bottom. Also: the Zone 3 Android app (`zone3-android`) now asks for the vibrate permission, so petting buzzes there too (rebuild and reinstall the app to get it).
- **2026-12-03 (59)** — **Zone3: pet your alien pet (Derrick).** On the pet's screen, tap the pet ("Tap Mochi to pet"): it gives a little musical chirp, the phone gives a soft buzz, the pet squishes and a heart floats up; every fourth tap in a row is a happy trill and a longer buzz. The chirp is an original sound made in the browser (`playPetChirp` in `lib/game/sfx.ts`), not a recording: two to four soft chord notes gliding upward, notes picked fresh each time from a five-note scale, with a breathy purr under it; each of the ten pets has its own pitch and tone. It follows the sound switch. The buzz works on Android phones in the browser; iPhones do not let web pages vibrate, and the Android app needs the vibrate permission added before it buzzes there.
- **2026-12-03 (58)** — **Zone3: the Copperbloom's clip is in (Derrick's render, on the walnut side table in Orbit's room).** `public/game/pets/copperbloom.mp4`: 640 square, 7.25 s, silent, 0.56 MB. The original ended in a different spot from where it began, so its last 0.75 s is blended into its first frames and the loop repeats without a jump. The pet screen plays it in place of the picture. A small camera jolt about halfway through is in the render itself. The other nine pets still show their pictures until their clips land.
- **2026-12-03 (57)** — **Zone3: alien pets you hatch (Derrick's ten pets).** Once the pet milestone is ready (day 5 or 20 energy, whichever comes first; hatching costs nothing) the room shows "Orbit found an egg on the shore" with Hatch it. The hatching: a warm egg that wobbles and cracks over three taps, a burst of light, then "Who came out?": pick one of the ten (Mossling, Moonshell, Rolypod, Lopstone, Crystapod, Glowarch, Seaglass, Frostpuff, Copperbloom, Coralpuff), then name it (six suggested names each, or your own, up to 16 letters; encrypted), then "Say hello to {name}". The room then has **Check in on {name}** (shown while Orbit is out too): the pet's screen with its picture (its clip plays instead once `public/game/pets/<id>.mp4` exists), tap the name to rename, how full it is, and **Feed {name} for 2 energy**. A meal fills it for 20 hours; after that it is peckish, and after two days hungry and a little sleepy. It never gets worse, never leaves, and a meal never takes energy below zero. Meals show in the energy breakdown. Pictures cut from Derrick's sheet into `public/game/pets/*.webp`. New `game_pets` + `game_pet_meals` (in the deletion order), `lib/game/petCatalog.ts` (the list, names and rules; browser safe), `lib/game/pets.ts`, `app/game/HatchScreen.tsx`, `app/game/PetScreen.tsx`, `/api/game/pet/**`. The pet milestone ticks on hatching. +7 tests.
- **2026-12-03 (56)** — **Zone3 milestones, round two (Derrick).** "A full day" removed (unclear). Tap any milestone for one line on what it is and how to get it. **Hatch an alien pet** is second on the list: ready on day 5 or at 20 energy, whichever comes first, and energy is never spent to get there; until it hatches the row shows "Day 2 of 5, or 3 of 20 energy", then "Your egg is ready. Orbit is keeping it warm." The adventure line is now "Your 36 (bolt) energy brings her home 6 hours sooner." with the energy icon after the number.
- **2026-12-03 (55)** — **Zone3: Milestones is back as the third tab (Goals, Reflections, Milestones; narrower pills, the fold arrow kept).** Twelve milestones that fit the room, each ticked by what the player has really done, with the day it happened (in the player's own time zone): meet Orbit, the first call, the first goal done, a goal of your own, the first reflection, the first thing for Orbit, her first adventure, the first story heard, a full day of goals, a week together, ten calls, a month together. Nothing to unlock is shown yet (a pet for the guide and a music library are planned, not built, so the tab does not mention them). Also: the adventure line keeps "Your 36 energy brings her home 6 hours sooner" and now adds "and you keep it all" (energy is never spent on it); Orbit's item notes no longer mix up "you" and "her" when she says back why an item came. `lib/game/roomMilestones.ts`, `app/game/RoomMilestones.tsx`, `GET /api/game/room-milestones`, `adventureFirsts` in `lib/db.ts` (read only). +tests.
- **2026-12-03 (54)** — **Zone3: Derrick's review of the items and adventures.** (1) **One item per call at most** (he got three after one call): a pass gives the call's own item, else one earned by goals or reflections; between calls nothing new is added while an item still waits to be opened. (2) **Item notes are Orbit's own, in the first person:** every item is hers, for life on the planet (explore, get stronger, meet the others); the note says what *she* can now do ("Now when someone finds their way to my door, I can sit with them"), never "you can", and never guesses the end of a cut-off quote. Notes written under the old prompt are written again on next open (voice too). (3) **The card's reply button is fixed and plain** by group (Go and explore / Proud of you / Go say hello); the model-written label read "Tell him I called". (4) **Closing an item opened from Your guide returns to Your guide**, not the room. (5) **The first item closed shows a pointer** under Orbit's name: she keeps everything you give her, tap her name for Your items (Got it / Show me; once per device). (6) **Adventures:** the away line matches the coast clip ("Orbit is walking the coast, on her way to an old walled garden up the coast"), and **energy brings her home sooner**: 10 minutes off per energy point, counted live, never under an hour ("Your 36 energy brings her home 6 hours sooner."). +5 tests.
- **2026-12-03 (53)** — **Zone3: "Back to the room" is now "Go back home" (Derrick).** On the after-call screen, the adventure story, the guide's screen and the add-goal screen.
- **2026-12-03 (52)** — **Zone3: voicemail leaves a warm message, and a missed call is never punished (Derrick, after this morning's call reached his voicemail).** Vapi's logs show both morning calls (9:00 and 9:30, before the call pass went live) talked to the voicemail menu and recorded "I think there's been a mix up" and "your phone might be doing something weird"; since the call pass, voicemail was detected but the message was only "I'll call again tomorrow." Now the guide leaves a message built when the call is placed: "Hey Derrick, it's Orbit. Sounds like you're busy, and that's completely fine. I was just calling for our usual chat." then one line to brighten the day or think about, drawn lightly from the last conversation (Haiku, 3.5 s at most, else one of seven kind lines), then "Talk soon." No promise to call back, no mention of the miss. The call script's backstop (if detection misses) leaves the same kind of message and never talks to the menu, and the guide never brings up a missed call. The Steady staff item now counts five answered calls; a missed one no longer resets it. `lib/game/voicemail.ts`; +5 tests. Vapi still waits up to 30 s for the beep (its default; left as is).
- **2026-12-03 (51)** — **Zone3: Adventures are built (Derrick).** From day 2, "Go on an adventure" sends the guide out for 8 hours: one of five adventures at random, never the same as the last (glowing forest, alien garden, strange flora, a tide pool at low water, a ridge to see where the roads go). While she is out the room plays her walking clip with "Back around 7:35 PM"; when she is back a card offers her story, short (about a minute) or whole (about three minutes), in her voice with the words on screen. Each story says Day N, how long she has known the player, that she landed alone, and carries one insight tying what the player said on recent calls to her day out there (Haiku, cached; a written story per adventure when the model is away). 2 energy the first time it is opened; one a day. New `game_adventures` (encrypted, in the deletion order), `lib/game/adventure.ts`, `app/game/AdventureScreen.tsx`, `/api/game/adventure/**`. +11 tests. Spec §5bd.
- **2026-12-03 (50)** — **Adventures: the walking clip is in (nothing uses it yet).** Derrick's render of Orbit walking the alien shore (from the image prompt of 2026-12-03) is saved as `public/game/room/adventure.mp4` (768 x 1344, 9.3 s, silent, 2.7 MB; poster `adventure.jpg`). The loop is cut where her stride matches the first frames (frame 224 of 243, found by frame comparison) with a six-frame blend, so it repeats with no jump. The feature itself (day-2 gate, 8-hour adventure, the story she brings back) is not built; Derrick is deciding the story design.
- **2026-12-03 (49)** — **Zone3: goals of your own, and the four categories from Finch's list (Derrick, reading Finch reviews: people use it as a daily task list).** "+ Add your own goal" under today's list (and in All goals, Mine) opens a screen of its own over the room: the words (up to 60 characters), a grid of 60 icons from the silver-and-copper set to pick from, Save. The goal is a tap goal worth 1 energy, joins today's list when there is room (else it waits under Mine), can be removed and re-added like any goal, and deleted (energy earned stays, old breakdown rows keep their words). Up to 30 of your own; words encrypted; `game_custom_goals` (in the deletion order); `custom:<n>` ids resolve through `resolveGoal` everywhere a goal id is read (list, plan, bonus, completion, energy breakdown). Categories: Gratitude, Hygiene, Nutrition and Productivity added with five or six goals each (28 new catalog goals); brush my teeth, wash my face, shower and change clothes moved to Hygiene, the gratitude call and list to Gratitude, the focus block to Productivity, the healthy meal to Nutrition; the welcome answers (gratitude, focus, nourish) now point at them. Item award rules are untouched (none keys on a moved goal's old category). `lib/game/customGoals.ts`, `customGoalIcons.ts`, `app/game/AddGoalScreen.tsx`, `POST/DELETE /api/game/goals/custom`. +7 tests. Spec §5bc.
- **2026-12-03 (48)** — **Zone3: Orbit's call, a ten out of ten pass (audit `specs/zone3-call-quality.md`, grade 5/10 before).** Three bugs in the call settings, found in Vapi's logs of Derrick's 15 calls: (1) the 1.4 s wait before she speaks never reached production (the `assistantOverrides` path dropped `startSpeakingPlan`, so she answered 0.1 s after any full stop: 11 overlaps in one call); (2) v1's trading keyword boosts rode on every game call, turning a friend's name into Gamma and Orbit into Credit; (3) she had no way to hang up, so every call ended with Derrick hanging up on "You too." exchanges. Now: the wait goes out, the transcriber boosts the two names only, her last words are always "Bye for now, {name}." and that phrase ends the call; her own idle lines (15 s / 30 s, call ends at 45 s), voicemail detection (a voicemail call ends as missed after one line), no v1 tools on game calls. Script: a short opener (no note read aloud), two sentences a turn, one question, quote their words, no "Got it" openers, a friend not a coach, no promises, the close capped at three sentences. All additive in `lib/vapi.ts` (`CallTuning`, `tuningOverrides()`); v1 calls unchanged. +9 tests. Recordings could not be listened to (private Vapi bucket; the in-app replay likely fails the same way): the things to listen for are listed at the end of the audit and the PR. Vijay: `lib/vapi.ts` touched, sync down.
- **2026-12-03 (47)** — **Zone3: every new thing in the room is one of Orbit's thirty planet items, and the card says why.** Derrick's first real call gave him a picnic table "because my dad got better"; now the room awards only the thirty items from `specs/zone3-orbit-items.md`, each earned once by one rule (`lib/game/items.ts`): calls by theme or by what was said (good news, looking after your health, gratitude for a person, the sky; the model picks against the rules, keywords as the fallback, "nothing this time" when nothing fits), goals by category, streak and total, reflections by tab, the full day, a week with her, five calls in a row, 25 energy, a friend invited. Awards run after a call, a goal tick, a reflection, the gift and an invite (`lib/game/planetAwards.ts`, two non-call items a pass) and arrive as the same quiet card; the card shows the picture, "Because you..." and the player's own words, and Orbit's note is about what she can now do out there. The call script, her notes and her line at the window know she has landed on a new planet (the window line is told what she has gathered so far, in room mode only). **The guide's screen** (tap Orbit's chip; `GuideCardBody`) lists **Your items**, newest first, picture, name and the because line, tap to open the card, old rows with their old art, and **Still to find**: the thirty as quiet slots by group (Explore / Strength / Connect, "N of 10"), no unearned item ever named. Old rows (picnic table, embers) still render; the town keeps its old engine when it is switched on. +45 tests. Spec §5bb.
- **2026-12-03 (46)** — **Zone3: no emoji left on a Goals or Reflections row (Derrick: Take out the trash, Vacuum one room and every reflection were still the old look).** Seven more goals and eighteen reflections reuse an icon from the set that says them; the rest (16 goals, 36 reflections) show their category's icon as a stand-in (`goalIconSrc` / `reflectionIconSrc` in `app/game/GoalIcon.tsx`). Checked at phone width: 87 of 87 goal rows, 54 of 54 reflection rows. Their own pictures are sheets 12 to 20 in `design/icons/IMAGE-PROMPT.md`.
- **2026-12-03 (45)** — **Zone3 room: the guide's card is a screen of its own (Derrick: tapping Orbit's name opened her card inside the Goals tab, with the tabs still on top).** Tapping the chip now opens a full screen over the room ("Your guide": picture, tagline, age and days together, traits, energy / calls answered / goals done, × or Back to the room). New `app/game/GuideCard.tsx` holds the card body in one place (the parked town's Home sheet uses the same body), so the coming "Your items" section lands there. The voice row and the renaming note are gone (icons session, 852bbee).
- **2026-12-03 (44)** — **Zone3: the energy breakdown draws the icons and loses the yellow.** Ledger rows carry `kind` + `goalId` (additive, `lib/game/energyLedger.ts`); the panel shows each goal's silver-and-copper icon, the gift and the microphone for reflections (emoji kept where no icon exists: pond, letters, milestones, adjustments). The Tailwind yellow (#facc15 / #fbbf24 / rgba(250,204,21)) on the stat boxes, positive amounts, the after-call "+N energy" (room screen and town card), the item card's "Because you said", the delivery card and the first-steps card is now copper via `--z3-energy`, `--z3-energy-tint`, `--z3-energy-border` in the `.zone3` block. Left as is: the opener's amber last word and the bolt's glow (brand amber), the gratitude tree boxes (town only).
- **2026-12-03 (43)** — **Zone3: sheets 7 to 11 of the icon set (30 icons): the settings gear, Video / Switch camera, Pause / Resume daily calls, and thirty more goals (49 of 78 catalog goals now have a silver-and-copper icon; map in `app/game/GoalIcon.tsx`). Still emoji: 29 goals, the reflection rows, the welcome answer pills (`design/icons/ICON-AUDIT.md`).**
- **2026-12-03 (44)** — **Zone3: the chat is gone (Derrick: focus the player on voice; the call with Orbit is the product).** The 💬 button, the chat screen (`app/game/ChatPanel.tsx`), `POST/GET /api/game/chat` and the chat persona (`lib/game/chat.ts`) are deleted, on phones and in the parked town alike. Calls and the door call no longer drop notes into the thread, and the window line no longer reads the chat. The `game_messages` table stays for the rows players already have and for account deletion; nothing writes or reads it. The after-call screen, the item cards with Orbit's spoken note, the window line and the reflections are the ways she talks between calls. -3 tests (chat), 2 adjusted.
- **2026-12-03 (43)** — **Zone3 room: the window loop froze on Derrick's phone (she got up, reached the window, and the picture stopped).** The at-the-window loop was mounted only after the getting-up clip ended and was left to autoplay, which not every phone does for a clip added while hidden. Now the loop is mounted (buffering, hidden) the moment the walk starts, is played by hand when the walk ends, reveals itself on its first frame of playback, and after 1.2 s is shown and asked to play again if it has not reported playing; the walk clip then fades out over it. `app/game/Room.tsx`.
- **2026-12-03 (42)** — **Zone3: the whole icon set is in, and the purple is gone.** Derrick's five further silver-and-copper sheets (`design/icons/sheet-{1,2,4,5,6}-*.webp`, cut by `export-icons.py`) give thirty more icons in `public/game/art/icons/`: the room's top bar (energy bolt, handset, chat bubble, sound on/off), the Goals and Reflections tabs (notebook, microphone), the phone menu, the delivery card (gift / spark), the window and chair buttons, the done check on goal and reflection rows, every category chip (goals and reflections), the calls list states, the photo album and capture buttons, and four more goals (outside, sunlight, one line, make my bed; handset and sunrise reused for the call and get-up goals). The ⚡ after energy numbers is the bolt icon everywhere in the room version. **Colour:** a `.zone3` scope at the bottom of `app/globals.css` (on the `/game` layout and the friend's door page) re-derives every indigo token and alias as the icons' copper (#b8775a; buttons `#bd7753 → #955840` with cream text), so the v1 dashboard keeps its indigo. Still emoji (no icon made yet): ⚙️ settings, 🎥 video and 🔄 switch camera, the 54 reflection rows, the welcome-question answer pills, about sixty catalog goals, the energy breakdown lines, the settings sheet. List in `design/icons/ICON-AUDIT.md`. ⚠️ Design (`app/globals.css`): additive block only; Vijay/Design sync down.
- **2026-12-03 (42)** — **Zone3: the thirty item pictures are in.** Derrick's renders of all thirty of Orbit's planet items (one per item, transparent, 1024 square, in the spec's order) are saved as WebP at `public/game/items/<slug>.webp` (5.5 MB in all). Nothing uses them yet: rewiring the catalog to the thirty items and their earning rules (`specs/zone3-orbit-items.md`) is the next piece of work.
- **2026-12-03 (41)** — **Zone3 room: the item card's reply button wraps (it ran off the card with a long reply); and the thirty-item spec.** Derrick's new concept after the picnic table: Orbit has just landed on a new planet, and what the player does in real life gives her what she needs to explore, get stronger and meet others. Thirty items with earning rules and a picture brief for the illustrator in `specs/zone3-orbit-items.md`. Not wired into the catalog yet (waits on the pictures).
- **2026-12-03 (40)** — **Zone3 room: back from a call is a full screen (Derrick: the card over the room was cluttered).** In the room, the after-call moment is now a full screen in the daily opener's look: "After your call with Orbit", ⚡ counting up, "+N energy", what changed, then **Open it** (opens the newest thing from the call) or **Back to the room**. It waits for a tap (the town's card still fades on its own). Behind it the sheet folds to its title bar, so the room and the "Something new from your call" card are what you come back to. `app/game/AfterCallScreen.tsx`; `foldKey` on `Room`. Spec §5az.
- **2026-12-03 (39)** — **Zone3 room: the daily opener (Derrick, after Finch's day screen).** The first time the room is opened on a day (per device, local date) a full screen comes first: "Day N", one introspective line (never a weekday pun), a square picture with the Daily inspiration on it (last word in amber), ⚡ with "Help Orbit fill up on energy today, so she can get out to explore and grow" (pronoun per guide; others "they"), and Start today, which fades into the room. Thirty days of lines in `lib/game/dailyOpener.ts` (day 31 wraps; no line names a count, the Day line does). Pictures are placeholders in the room's palette at `public/game/daily/day01..30.jpg` until Derrick's land (same names, square). +4 tests. Spec §5az.
- **2026-12-03 (38)** — **Zone3 room: the clips show their full width.** The chair clip was cropped at the sides on phones (object-fit cover), cutting Orbit's arms. The clips now fit the screen's width from the top, and the strip below them (under the goals sheet) is a blurred still of the room, so the screen stays full and nothing of her is cut. Same for the window clips.
- **2026-12-03 (37)** — **Zone3 room: the window loop no longer snaps.** Derrick's at-the-window clip ends with Orbit standing taller than it starts, so every loop restart jumped her height (and the hand-off from the getting-up clip jumped too). The loop is now the clip played forward then backward (the first three settling frames trimmed), so it is seamless at both ends, and the room keeps each previous clip on screen and dissolves the next one in once it is playing (chair loop under the getting-up clip, that clip frozen under the window loop). Checked frame by frame: the loop seam is waves only. `window.mp4` 0.55 MB, 9.75 s.
- **2026-12-03 (36)** — **Zone3 room: ⚡ in the top bar, the guide's row out of Goals, a sheet that keeps its height (Derrick's review).** Energy now sits in the top bar next to Orbit's chip (pulses when it goes up; tap for the breakdown); the Goals tab no longer repeats her picture and name, and tapping her chip opens her card. The sheet has a fixed height, so switching to Reflections no longer shrinks and regrows it while the list loads. Orbit's tagline matches her new picture. Also shipped today: Orbit's new portrait (b556eef).
- **2026-12-03 (35)** — **Zone3 room: background music slot.** The room loops one track from `public/game/room/music.mp3` while sound (🔊) is on: fades in to a low level, drops lower under the guide's voice, a card or any panel, and is silently off when the file is missing. The track is Derrick's own "Alien Ocean Waves" (3 min 14 s, re-encoded to 96 kbps, 2.3 MB, tags and cover art stripped); his earlier lofi file was a YouTube rip of someone else's mix and did not ship. Verified on a production build at phone width: plays after one tap on 🔊, drops under the chat, stops on mute. `ROOM_MUSIC` in `lib/game/mode.ts`.
- **2026-12-03 (34)** — **Zone3 is now the room (Derrick's pivot: "there's a lot going on in the game"; stimulated, not overwhelmed). The whole experience on a phone is a looping portrait video of Orbit, the guide, in her chair by the window over the sea (`public/game/room/home.mp4`), a small top bar (📞 call me now / history, 💬, 🔊, ⚙️) and a sheet over the lower half with two tabs, Goals and Reflections (the same `HomePanel` and `ReflectionsPanel`, embedded). "Look outside the window" plays the getting-up clip once, then the at-the-window loop, with Orbit's line over it (same `window-line` API; no walk); "Back to the chair" returns. Things from calls (the welcome gift included) arrive as one quiet card above the sheet with Open; the gift lands 20 s after the welcome questions. Everyone new starts with Orbit as their guide (no companion pick; `GUIDE_AVATAR_ID`), and the player-facing word is guide; a companion of the player's own comes later, once Orbit knows them (not built, not promised). The call script, chat, item reflections and window line speak of the room, never the town. The town (plaza, 3D Home, pond, garden, tree, mailbox, harbour, storage, milestones) is parked, not deleted: `NEXT_PUBLIC_ZONE3_TOWN=1` at build time brings it all back (`lib/game/mode.ts`). Desktop shows the room as a phone-width column. Clips re-encoded silent and small (1.4 MB + 0.9 MB + 0.45 MB). +3 tests. Spec §5ay.** Existing accounts keep their pick (Vinyl's name and voice over Orbit's video) until Settings → Change call time → Continue, which moves them to Orbit.
- **2026-12-03** — **Zone3 daily copy check: 9 false lines fixed.** "Edge calls you once a day" (welcome screen), "Edge needs a phone number" (setup error) and the after-call chat fallback "Edge told me…" now name the companion, who makes the calls; the age question no longer says it "helps Edge pitch the calls right" (the answer is not used); "Pick up: one question, up to three minutes" now says talk as long as you like (no time limit since 2026-12-02); the chat companion no longer claims calls change it as well as the town (body items are paused); the call ending style that hinted the sky might change names the sky only when the player talked about the weather (the only time it changes); the welcome gift on the memory wall says it was left on the lawn, not "after one of our calls"; the signpost line no longer says the signs will fill in. New guards in `copyTruth.test.ts`.
- **2026-12-02 (35)** — **Zone3 chat remembers the calls. The chat companion was only given the questions from recent calls, never what was said, so it drew a blank when Derrick asked about one. It now gets the last part of the latest three answered calls (speakers named, about 1,400 characters each) and talks about them as its own memories; the prompt also stops saying Edge does the calling.**
- **2026-12-02 (34)** — **Zone3: (1) game taps get their own rate limit (`gameWrite`, 600/hour; additive to Security's `lib/rateLimit.ts`). They shared the old to-do limit of 60/hour, so a busy evening silently dropped taps; Derrick's welcome gift never registered as opened (still "new", no ⚡). (2) The welcome gift goes to new players only (it reached every existing player once, with "I cannot wait for our first call"), and it sits at (3,7), out from under the gratitude tree. (3) "Calling you now" ends the moment the phone hangs up (Vapi status-update `ended` → `call_hung_up` event; additive branch in the webhook, game calls only), then "is thinking about your call…" until the result lands. ⚠️ Vijay: sync down (`lib/rateLimit.ts`, `app/api/vapi/webhook/route.ts`).**
- **2026-12-02 (29)** — **Zone3 Home: "All done today. Up for one more?" now works with a full list. Add was greyed out because the list was at its 7-goal limit; extras are now today-only bonus goals on top of the list (up to 3 a day, tap or photo goals, never added to the saved list), marked "Extra for today".**
- **2026-12-02 (33)** — **Zone3 first-day pass (Derrick's review of a brand-new account).** The starter plan is built from the welcome answers (goals from the categories the answers point at, then easy wins) and always has 7; after the welcome questions the player lands in Home with a first-steps card (earn ⚡: tick goals or do a reflection) until the first ⚡; ticking a goal plays the energy chime and counts the number up (as a call already did); the pond is one run a day (no Play again; a run that crosses nothing still uses the day; "come back tomorrow"); at the window a brand-new account hears a forward-looking line (fresh angles and fallbacks, chat left out of the prompt, never "what you said earlier"); a **welcome gift** with the player's name on the tag lands on the lawn by the front door 20 s after they first leave Home (3D box with a bow and a name tag, 2D sprite, the companion's note written from their answers, +3 ⚡ on opening, ledger line, message panel "a delivery"; `lib/game/welcomeGift.ts`, `POST /api/game/welcome-gift`); the **signpost** is a landmark: press E and the companion says a line about the roads in its own voice (`lib/game/signpost.ts`, `GET /api/game/signpost/voice?i=N`); Reflections "Call me" buttons match the quiet Goals ones; the Home shelving ivy no longer pokes through the walnut; landing page: step 3 shows Vinyl lighting the workshop lantern and the real-life section the man at his desk (two halves of the workshop picture; the hero's right half is no longer reused); Vinyl's ElevenLabs voice is now `sB7vwSCyX0tQmU24cW2C` (add it to My Voices). +5 tests. Spec §5ax.
- **2026-12-02 (28)** — **Zone3: item cards in the 3D town stay open after one tap on phones. The ✦ button opens the card on finger-down, and the lift landed on the card's "Nice" button in the same corner, closing it at once while the voice started anyway. "Nice" now only closes for a press that began on the card, and the voice never starts for a card that is already closed. Applies to every item.**
- **2026-12-02 (27)** — **Zone3 pond game: from level 4 the frog started out of sight. The pond picture was sized once for level 1's four rows of water and never grew when later levels added rows, so the start bank and the frog were drawn below its bottom edge. It now resizes whenever the row count changes.**
- **2026-12-02 (32)** — **Zone3 Settings: "Back to Edg3" (a link to the v1 dashboard) replaced by a Sign out button (clears the session, lands on the Zone 3 sign-in); the settings line no longer promises three-minute calls. Gabby's door video is at `/game/door/gabby.mp4` (named file, not the token: the GitHub repo is public).**
- **2026-12-02 (31)** — **Zone 3 landing page + open sign-up for the friends beta.** `www.zone3.ai` now opens a landing page (`app/zone3`, a rewrite in `proxy.ts` so the address stays `/`): Derrick's five sections (hero, how it works with the record-player example, real-life value, companions, close) in the logo's navy / cream / amber, with image slots that show a quiet placeholder until the art is in `public/zone3/` (`logo.png`, `hero-split.jpg`, `orbit-call.jpg`, `memory-leaf.jpg`, `workshop-split.jpg`, `cast.jpg`). No waitlist (Derrick): both buttons go to `/game/join`, a Zone 3 page with Create account / Sign in on the existing auth APIs (no email verification), landing in the town's setup. Setup now offers only **Vinyl and Orbit** (`PLAYABLE_AVATARS`; the setup API refuses any other id), says Zone 3, and no longer promises a three-minute answer. Signed-out visitors to `/game` go to `/game/join`. Browser tab titles for `/game` and `/game/join` read Zone 3. +1 test. Spec §5aw.
- **2026-12-02 (30)** — **Zone3 moves to its own domain, zone3.ai.** `zone3.ai` and `www.zone3.ai` are custom domains on the Railway `edg3` service (DNS at GoDaddy still to be set by Derrick: CNAME `www` → `wg52tcvw.up.railway.app` + TXT `_railway-verify.www`; the bare domain needs CNAME flattening, so Cloudflare, or GoDaddy forwarding to www). On that host the root opens the town (`proxy.ts` 308 → `/game`); friend links read `https://www.zone3.ai/door/…` once the player is on zone3.ai, and keep the current origin elsewhere. `NEXT_PUBLIC_APP_URL` stays `www.edg3.ai` (calendar/Whoop callbacks are registered there and proxied by edg3-ai).
- **2026-12-02 (29)** — **Zone3: "A friend leaves something at your door" is built.** Milestones → ✉️ Invite a friend: type a first name, get a 7-day link (3 open at a time, 3 rings a link, one letter). The friend's page (`/door/<token>`, public, rate-limited) greets them by name in the companion's voice (or a video dropped at `public/game/door/<token>.mp4`), says plainly who calls, that the call is recorded and becomes a letter, and that the number is used once and never stored; "Call me now" places one outbound call (companion voice, own script, one question, ~3 min cap, works while daily calls are paused). The transcript becomes a short first-person letter (Haiku, their words only; nothing if they declined, and the link reopens). New mailbox on the front lawn (3D prop: limestone post, brass box, flag up + "!" while a letter waits; 2D fallback): walk up, press E, the companion reads it aloud, 5 ⚡ per letter, first letter completes the milestone. New `game_door_invites` + `game_letters` (encrypted, in the deletion order), `lib/game/{mailbox,door}.ts`, `app/game/DoorPanel.tsx`, `/api/game/door/**`, `/api/door/[token]/**`; door calls never show in call history or question memory. +14 tests. Spec §5au.
- **2026-12-02 (28)** — **Zone3: the pond is playable — Lily-pad hop.** Stand at the pond's edge and press E / tap ✦: a frog hops across moving lily pads (arrows / WASD / on-screen buttons), 10 levels that get faster and narrower, 3 lives a run. 1 ⚡ per level crossed (level 10 = 10 ⚡), banked once a day by the first run that crosses a level; later runs are practice and say so. New `lib/game/pond.ts` + `pondRun.ts` + `app/game/PondGame.tsx` + `GET/POST /api/game/pond`; reuses the daily goal-log pattern (no new tables, additive `lib/db.ts` queries). Spec §5at.
- **2026-12-02 (27)** — **Zone3 on iPhone: the page could zoom in (a double tap on the HUD, or Safari's focus zoom on a text box) and stayed zoomed, so the top bar ran off the left edge and the D-pad sat under the toolbar. The game now locks the page scale while it is open (viewport meta set to maximum-scale 1 on mount, restored on leave; setting it also snaps an existing zoom back) and the game root has `touch-action: manipulation`.** Spec §5as.
- **2026-12-02 (26)** — **Zone3: call recordings play again (the audio route redirected to the recording's external address, which the page's media policy blocks; it now streams the recording through the server, with seeking); the 📞 menu opens to the right of its button so it stays on screen on phones (it ran off the left edge); the window voice preloads from the game's own address (the blob clip from (23) would have been blocked by the same policy).**
- **2026-12-02 (23)** — **Zone3 Home window: the companion's line is prepared while she walks (text and voice fetched when "Look outside" is tapped), so it plays the moment she reaches the glass instead of seconds later; the caption stays until "Back to the chair" (it used to fade after 8 to 16 seconds).**
- **2026-12-02 (25)** — **Zone3: the three cafés stood tilted 14° into the ground (a chained `.rotation` on the house group's overridden `add()`, which returns the group, so the awning strips' tilt landed on the whole building); planter soil no longer flashes (the solid rim slab and the inner lip shared one top face; the rim is now a frame of four bars round an open top with a dark lining and the soil 7 cm down).** Spec §5as.
- **2026-12-02 (24)** — **Zone3: Orbit v4 (`orbit-v4.glb`): seated with her palms flat on her thighs, knees together and both soles on the rug (Orbit's own seated pose via `SitOverrides`, solved against the posed skeleton; the shared clip had the arms swung out, and her short arms mean the wrists turn rather than the elbows bend), one leg tube through the knee (the capsule thigh bulged into a ball when bent), matte skin and hair materials with the suit keeping its gloss, hair clumps sampled per clump (no more streaks), fingers curling toward the palm.** Spec §5ar.
- **2026-12-02 (23)** — **Zone3 Home: the companion speaks at the window. Look outside now ends with one spoken line in the companion's own voice, written fresh each press from what the player said on recent calls, in the chat and on today's list, from a random angle, with the last eight lines kept as never-repeat (`lib/game/windowLine.ts`, `POST /api/game/window-line`, caption above the button; Back to the chair stops it). Audio only when `ELEVENLABS_API_KEY` holds the `sk_` secret.** Spec §5aq.
- **2026-12-02 (22)** — **Zone3: calls no longer cut off at 4 minutes (the hard cap was 240 s and the script said "three minutes"; now a 15-minute safety ceiling only, and the companion closes when the player is done); item reflections end at a full sentence (were chopped mid-word at 420 characters; older chopped ones are repaired and re-voiced); one reflection per item even when its card opens twice at once (two parallel writes made the voice read a different version from the screen).**
- **2026-12-02 (21)** — **Zone3 PROD FIX: the Home room showed only the top-left quarter of the picture on phones (companion cut off at the bottom-right). The "sharper picture" change drew at 2× pixels with no on-screen size on the canvas, so 2× screens displayed it at double size; the canvas is now pinned to 100% of its host (as the town already was). Desktop at 1× was unaffected, which is why it slipped through.**
- **2026-12-02 (20)** — **Zone3 Home: the window and record corner rebuilt to Derrick's hi-fi sheet (recessed walnut frame with deep jambs, bevelled nine-pane mullions and a projecting sill; Fresnel glass; one continuous coastal backdrop behind every pane, horizon at eye height for both cameras, a painted stand-in until his photo lands at `public/game/art/home/coast.jpg`; linen curtains with real folds, hem and rings on an aged-brass rod; the brass fan as satin metal on a cord; a floor-standing record console with drawers and door; a walnut turntable with an open smoked dust cover and record sleeves). New `app/game/three/homeKit.ts`.** Spec §5ao.
- **2026-12-02 (20)** — **Zone3: Orbit v3 (`orbit-v3.glb`): gloves with a palm, fingers and a thumb (the hands were one stretched sphere); the nose sculpted into the skull (a separate nose sphere drew a ring) and the face narrowed to the sheet's outline; boot sole and heel on the boot's own footprint (the sole was a rounded-rectangle plate), taller shaft with the pant cuff bloused over it, longer rounder toe box. Both scenes load the one file; no runtime attachments.** Spec §5ap.
- **2026-12-02 (19)** — **Zone3: house doors and windows were hidden inside the solid wall box (recessed openings); they now sit on the wall face inside proud stone surrounds; foundation stone reads as stone, planters as limestone boxes; the 📞 icon opens a menu (Call me now / Call history) and Calls left the Home list.** Spec §5an.
- **2026-12-02 (18)** — **Zone3: Orbit's square feet fixed.** The boots in `orbit.glb` were two box blocks whose outer faces sampled the turnaround's gray background; v2 (`orbit-v2.glb`, builder in `orbitBuilder.ts`) has lofted boots with a rounded toe, a fitted shaft, a continuous sole with a heel block, the pant cuff over the shaft, lower-leg samples moved onto the drawn legs (no more gray strip on the shins), and the glove cuff meets the hand. Verified standing, walking and sitting in the dev build. Spec §5am.
- **2026-12-02 (17)** — **Zone3 Home room: the lamp sits on its table (chained `group.add` had lifted it), the companion is centred in the part of the screen the docked panel leaves open, the picture is sharper (2× pixels, grainy AO pass off), rug / tweed / walnut from Derrick's furniture sheet, and a "Look outside" button walks the companion round the chair to the window to look at the coast (and back to the chair to sit).** Spec §5al.
- **2026-12-02 (16)** — **Zone3: gratitude leaves in plain words (fillers and stammers removed; the AI writes each leaf as what you said you're grateful for, or no leaf); tap ⚡ for a full energy breakdown; roads and land fade into the horizon with hazy hamlets down each road; the companion speaks a line at the end of every road.** Spec §5ak.
- **2026-12-02 (15)** — **Zone3: the roads lead out of town (each path that meets the hedge continues as a cobble road to the lawn's edge, with a gap in the hedge; scenery only).** Spec §5aj.
- **2026-12-02 (14)** — **Zone3: game text must be true. First leaf milestone is built (Go opens the tree; no more "still being built"), garden milestone text matches the real garden (no watering/photo flowers), milestones get a `go` target (`built` ⇔ `go`), `copyTruth.test.ts` guards it on every change, and a daily copy check (`specs/zone3-copy-check.md`) reviews every line of game text.** Spec §5ai.
- **2026-12-02 (13)** — **Zone3: the sky changes only when the player talks about the weather/sky; every answered call still changes the town (falls through to any theme's unfound object, last resort a warm glow); Gratitude Tree leaves finally exist (one glowing brass leaf per gratitude call, past calls included, tap the tree to read them in your own words); town messages wrap; ✦ cards no longer close on the same tap; the tree no longer tilts as you walk past.** Spec §5ah.
- **2026-12-02 (12)** — **Zone3: every answered call changes today's sky (sunnier / starry / golden by theme); back from a call a chime plays and the energy counts up; memory-wall frames show a picture of the item with "why it's here" on tap; bigger, lighter ▾ / × on the Home panel.** Spec §5ag.
- **2026-12-02 (11)** — **Zone3: call endings are new every time (10 rotating hint styles by call count, no stock example lines, the last three calls' endings listed as never-repeat).** Spec §5af.
- **2026-12-02 (10)** — **Zone3 Home on phones: the goals sheet can be minimised to its title bar, and the room camera stands back and frames the whole seated companion in the part of the screen the sheet leaves open (was a close crop of the chair back).** Spec §5ae.
- **2026-12-02 (9)** — **Zone3: the companion jumps on Space or right mouse button.** Spec §5ad.
- **2026-12-02 (8)** — **Zone3: empty garden is a timber raised bed (was a brown disc); the planted frame rests on the lawn (pivots on its bottom edge, leans to the camera) instead of floating; found why companions are silent in prod (Railway `ELEVENLABS_API_KEY` holds the key ID, not the `sk_` secret); gratitude tree leans to the camera (no more thin streak); browser cache headers for the game's art/model folders.** Spec §5ad.
- **2026-12-02 (7)** — **Zone3 review fixes: fountain water pale aqua (was black), the pond rebuilt as a rounded sheet with an earth bank (it was hidden under the lawn and read as a grey fenced slab), a real wall-mounted basketball hoop with a bouncing ball.** Spec §5ac.
- **2026-12-02 (6)** — **Zone3: Home furniture rebuilt to Derrick's render; coastal village pass (atlas ground, limestone/timber kit with foundations, gutters, flashing, recessed openings, landscape beyond the hedge); plaza props retargeted to the prop sheet (limestone fountain, oak/iron bench, iron lamppost, limestone planters, oak signpost, cobble plaza + curb).** Spec §5ab.
- **2026-12-02 (5)** — **Zone3: animal cutouts arrive by day (framework; PNGs pending), goal buttons quieted, rowboat on a visible pond edge.** Spec §5aa.
- **2026-12-02 (4)** — **Zone3: the garden (plant once, grows a frame a day for 10 days from Derrick's pack, companion's note, test clock), wall/water placement classes (hoop on a house wall, rowboat on the pond), today's item never goes to storage.** Spec §5aa.
- **2026-12-02 (3)** — **Zone3 storage: item pictures instead of pins, Look walks the companion back to the item and opens its card there; reflections open conversationally with a per-item reply button.** Spec §5z.
- **2026-12-02 (2)** — **Zone3 day-2 review: tree moved to open lawn, companion card legible, memory wall photos centred + tap to zoom, day-2 bunny + birds, editable today's goals (reorder/remove), session handoff brief (`specs/zone3-handoff.md`).** Spec §5z.
- **2026-12-02** — **Zone3: Derrick's gratitude tree art is in** (`public/game/art/sprites/gratitude-tree.png`, 1200×800 with the file's own alpha; stands at tile (20,5) beside the workshop, brass leaves lit by the lamps).
- **2026-12-01 (late, 23)** — **Zone3: Milestones (first-month path, open by day or for ⚡) + the Harbour, the first visitable town with three resident companions you can knock for; Home Activities section; room no longer rebuilds every refresh (blink + lag); door-step fix.** Spec §5y.
- **2026-12-01 (late, 22)** — **Zone3: companion card (age, traits, days together, voice; no renaming), goal inventory in Finch-style categories + Suggested, Calls history with transcripts + audio (recording on), 54 Reflections (guided calls, six tabs, original scripts, ⚡), town + Home window follow the local clock, memory wall on the left wall (photos + call mementos), per-companion voices (Orbit), Home realism pass.** Spec §5v–§5x.
- **2026-12-01 (late, 21)** — **Zone3 Home review: seat fixed, Vinyl's face re-measured, goal inventory + recommendations, storage + photo album as full-width Home buttons, first photos framed on the wall, doorway tree cleared; Orbit face pass 2; PROD FIX: the 3D town crashed on load for ~1 h (an unguarded dev-only hook; `?renderer=2d` still worked).** Spec §5v–§5w.
- **2026-12-01 (late, 20)** — **Zone3: Orbit 3D companion pilot + "companion" wording + Vinyl's voice.** First non-Vinyl 3D character (roster a04) built on a new shared rig kit (`avatarKit.ts` + `orbitBuilder.ts`): real head geometry (cheeks, jaw, brows, eyelids, nose, ears) textured from the turnaround, clipped hair cap + clumps, measured body; exported `orbit.glb` loads for a04 with the sprite as fallback, verified idle → walk in the plaza. Dev page approval sheet (rest + idle, clay + textured). Paused for face approval. Player-facing copy now says companion (Derrick). Vinyl's calls and reflections use ElevenLabs voice PIGsltMj3gFMR34aFDI3 (add it to My Voices). Spec §5v.
- **2026-12-01 (late, 19)** — **Zone3 Home is a 3D living room.** Real-time room (armchair, lamp, rug,
  shelving, record player, Art Deco window over blue-hour hills) with Vinyl seated via a new Sit clip;
  fade from town, controls docked right / bottom sheet on phones; clutter clears when a room goal is
  done. Photo album in Home replaces the quest picker; "Check in on an old friend" call goal; Calling…
  only on the goal being called; reflections only in the avatar's voice. Spec §5u.
- **2026-12-01 (late, 18)** — **Zone3 Home + energy + avatar voice.** 🏠 Home lists up to 7 daily goals
  from the starter plan (call / photo / check) with ⚡ energy per completion (`game_goal_log`,
  `game_players.energy`); goal calls ask their own question (`game_calls.goal_id`). Calls are now with the
  avatar ("it's Vinyl"), not Edge. Top bar trimmed (no envelope, no worn items, camera only in Home, video
  hidden). Item cards now carry a spoken first-person reflection from the avatar (Haiku text cached
  encrypted; ElevenLabs voice when `ELEVENLABS_API_KEY` is set, else device speech). Spec §5t.
- **2026-12-01 (late, 17)** — **Camera permission fix (⚠️ Security sync).** `next.config.ts`
  `Permissions-Policy` was `camera=(), microphone=()`, which blocked the Zone3 camera on every browser
  before it could ask. Now `camera=(self), microphone=(self)` (own origin only; geolocation still off).
  Vijay: sync down. The capture modal now tells the player how to re-allow a browser that was told no.
- **2026-12-01 (late, 16)** — **Zone3 onboarding.** Finch-style questionnaire (4 sections, 12 questions,
  avatar guide, emoji pills, multi-select, generating beat, pinned starter plan) curated for the daily
  call + town; answers encrypted on `game_players`, starter plan built from them, sensitive health
  answer never surfaces. Spec §5s.
- **2026-12-01 (late, 15)** — **Edg3 Game: Vinyl face at gameplay distance.** Head pitched toward the
  raised follow camera in idle + walk, hairline back off the brow, walking camera slightly lower.
- **2026-12-01 (late, 14)** — **Edg3 Game: scenery audit + house kit.** Inventory of every scenery type
  (spec §5r). Homes and cafés rebuilt as two variants of one kit in the prop packs' language (teal
  standing-seam roofs, brass trim, warm mullioned windows, stone plinth/step/apron, wall lanterns,
  café awning + sign + flower boxes); planters are graphite pots with the realism-pack shrub. Doors,
  collision, facing and lights unchanged. Remaining: signpost/railings, non-Vinyl avatars, catalog
  objects (generated art covers them once the key is set).
- **2026-12-01 (late, 13)** — **Edg3 Game: photo → town item.** A saved photo plus a quest becomes one
  idempotent submission; a background job strips metadata, asks the OpenAI image edit model for a
  transparent cutout of the subject, verifies the PNG really has a background and a subject, stores it
  encrypted and stands it on the quest's easel (or plate) in the town. Camera review gained "Put it in
  my town as…" / Use photo; My captures shows progress with Visit item / Try again. Needs
  `OPENAI_API_KEY` on `edg3` for real generations; dev stub verified the whole path. Spec §5q.
- **2026-12-01 (late, 12)** — **Edg3 Game: camera captures.** 📷 opens a camera modal: photo (JPEG) or
  short video (≤ 20 s, with sound), review + caption, explicit Save. Saved into `game_captures`
  (owner-only, bytes + note encrypted at rest with new binary crypto helpers, in the deletion order),
  listed in a "My captures" panel with delete. Privacy page updated. Quest review / auto-complete is
  the next step. +6 tests. Spec §5p.
- **2026-12-01 (late, 11)** — **Edg3 Game: Vinyl face fix, chat toggle, gratitude tree.** Distortion traced
  to the low reveal camera + a skull underside that ran on into a bare second chin (plus a nose ball
  sampling the side view); jaw rebuilt as a flat chin plane sampling the chin row, nose as a low
  painted bump, reveal camera at eye level. Game loads `vinyl-head-fix.glb`. Desktop chat rail can be
  hidden (remembered). Gratitude tree placed as an upright plaza-facing cutout with its own shadow and
  a trunk interaction zone (PNG to be dropped in by Derrick). Spec §5o.
- **2026-12-01 (late, 10)** — **Edg3 Game: generated item art.** Catalog objects without pack art get a
  style-matched sprite from the OpenAI Images API on first need (`lib/game/itemArt.ts`, cached per
  catalog object in `game_item_art`, served by `GET /api/game/art/[itemId]`, swapped onto the 3D
  billboard; silent fallback to the procedural drawing). Needs `OPENAI_API_KEY` on the `edg3` service.
  Admin regen route. +6 tests. Spec §5n.
- **2026-12-01 (late, 9)** — **Edg3 Game: Vinyl v4 head/neck, pond, scroll zoom.** Vinyl's skull reshaped
  to the turnaround (full cheeks, round jaw, chin flowing into a short neck under a raised collar), hair as
  its own dark-curl material, JPEG textures + indexed mesh (GLB 1.3 MB); swapped into the game after
  gray/textured diagnostics and idle/walk checks. The lawn pond is now sunken dark water with banks, lily
  pads and reeds (was a flat cyan slab). Mouse wheel zooms the town out to a near-overview. Spec §5m.
- **2026-12-01 (late, 8)** — **Edg3 Game: storage.** Found town items leave the lawn in batches of
  three (server rule `assignStorage`; avatar/ambient items never) and live in a new 🗃️ Storage panel
  with a Look button; new items keep appearing on the lawn. Toast when a batch is tidied. +3 tests.
  Spec §5l.
- **2026-12-01 (late, 7)** — **Edg3 Game: grass replacement pack.** Pack turf maps at 1 m per repeat
  with a broad world-space variation (no visible grid), blue-hour lighting supplies the cool cast and
  lamps bring it back to olive; fine vertex-coloured tufts scattered sparsely along paving edges and
  planter bases (half as many on phones). Fixed `flattenByMaterial` dropping vertex colours (black
  blades). More design backlog logged in spec §7b: object-tied audio snippets, micro-moment prompts,
  the four-chapter real-life checklist (voice-verified, no deadlines, swap-quest). Spec §5k.
- **2026-12-01 (late, 6)** — **Edg3 Game: plaza prop pack.** Derrick's bench, tiered fountain and
  lamppost GLBs replace the procedural props at the same spots and scale; fountain cascades flow
  downward (scrolling highlight on the pack's stream meshes), the particle plume is gone in favour of
  soft basin ripples, and every lantern casts an amber pool on the paving. Collisions and interactions
  unchanged; fallbacks kept. Verified desktop + phone. Design backlog (momentum meter, gratitude
  fountain, skill trees, avatar-chat micro-quests) logged in `specs/edg3-game.md` §7b. Spec §5j.
- **2026-12-01 (late, 5)** — **Edg3 Game: fixes from Derrick's first real calls.** (1) "Calling…"
  no longer sticks: the page refreshes on tab return/focus, polls every 5 s while a call is in
  flight, and an unfinished call row counts as in flight for 6 min, not 15. (2) Body-attached
  (avatar) items are paused (`AVATAR_ITEMS_ENABLED=false`): town + ambient changes only, since an
  unseen "guitar on his back" reads as a bug. (3) Same topic two calls running → Edge opens by
  offering a change of subject; "something else" always leads to a fresh question from another
  theme and never back to the first one (`nextQuestionFor().altText`, prompt CHANGING THE SUBJECT
  rule). (4) The "!" bubble disappears once an item is viewed (3D renderer refreshes item state).
  (5) Chat: em dashes become ", " (was "soft,it's"); the avatar is told to use natural phrasing.
  +3 tests. Character builder v3 (sheet-projected textures) exported for approval, not swapped in.
- **2026-12-01 (late, 4)** — **Edg3 Game: Vinyl character builder (dev tool).** In-browser builder
  that sculpts, textures (painted 2048² atlas), skins (17 bones) and animates (Idle/Walk) Vinyl from
  the turnaround and exports a GLB via GLTFExporter + a dev-only asset route; renders + walk clip
  produced from the exported file. **Swapped into gameplay on Derrick's go-ahead** (headphones
  re-fitted to the new rig's collar; walk/turn/reveal verified in game). Spec §5h.
- **2026-12-01 (late, 3)** — **Edg3 Game: workshop realism pack.** `workshop-detail.glb` (mapped
  masonry) at the existing workshop anchor; pack trees/shrubs/grass replace the placeholder foliage
  along the fountain→workshop route (flattened, instanced, cutout leaves); graphite paving maps on
  the plaza; CSP allows `blob:` so embedded GLB textures load; reveal near eye level with a warm
  window spill on the stone. Map, collision, controls and call flow unchanged. Spec §5g.
- **2026-12-01 (late, 2)** — **Edg3 Game: rigged Vinyl + reveal polish.** `vinyl.glb` (humanoid
  rig, Idle/Walk clips) replaces the procedural character in gameplay; feet at the existing ground
  point, collision untouched; pack headphones fitted to its chest bone, verified front/side/back.
  Reveal lowered to waist-up, chat rail collapses during the shot, particles softened, one
  translucent panel beside him. Walk/turn/reveal clip + screenshots delivered. Spec §5f.
- **2026-12-01 (late)** — **Edg3 Game: 3D starter pack integrated.** Derrick's `workshop.glb`,
  `fountain.glb`, `record-player.glb` and `headphones.glb` (`public/game/models`) replace the
  procedural placeholders at the same positions/scale (placeholders stay until each file loads or if
  it fails). Workshop `WorkshopWindow` materials ramp to amber with the existing music unlock; the
  record player spins its Platter+RecordLabel pivot while its card is open; headphones are fitted to
  Vinyl's neck bone. Added a dim environment map so the pack's brass reads. Pack terrain textures were
  already in use (identical files). Before/after + reveal verified on desktop and phone with the dev
  simulate route; unlock state survives reload. Spec §5e.
- **2026-12-01 (night)** — **Edg3 Game: playable 3D town (Three.js).** `/game` renders the plaza in
  3D by default (2D canvas kept as the `?renderer=2d` / no-WebGL fallback). Same tile map, state and
  API: `lib/game/layout3d.ts` derives fountain, cross walkway, 7 buildings (home/café/workshop),
  lamps, benches, trees + a BFS pathfinder that shares the collision rules (+5 tests). Materials per
  brief: damp graphite paving, teal metal roofs, brushed brass, warm windows, cyan water. Vinyl is a
  rigged procedural character (bones, idle/walk/sit clips, distinct materials, headphones as a
  separate neck-bone mesh; a GLB at `public/game/models/vinyl.glb` overrides it). Raised follow
  camera + an authored waist-up reveal shot framing the workshop or fountain. New message view
  (`MessagePanel`: slate-blue glass, beside Vinyl on desktop, bottom sheet on phones, one action:
  Take me there / Show me / Call me now, no call content). Daily loop demoed end to end locally.
  Also: typing in the chat no longer moves the avatar (`lib/game/input.ts`). Spec: `specs/edg3-game.md` §5d.
- **2026-12-01 (evening)** — **Edg3 Game: full-body avatar sprites.** Derrick's 20-sprite pack
  (`public/game/avatars/body`) replaces the chibi-body + portrait-head composite in the town.
  `lib/game/avatarSprite.ts` maps roster ids to files by character design (not position), draws
  from the pack's foot anchor at the existing player position at one common scale; movement,
  collision, sorting and the HUD/picker portraits are untouched. Accessory overlays removed from
  the in-world sprite; a fitted-variant hook (`AVATAR_VARIANT_FILES`) is ready for scarf/headphone
  art, and earned items show in the reveal card + a top-bar inventory until then. +4 tests.
- **2026-12-01 (later)** — **Edg3 Game: art pack, call voice/script, avatar chat.** (1) Derrick's plaza art
  pack wired in (`lib/game/art.ts`): blue-hour terrain, home/café/workshop on the V1 house footprints,
  fountain, trees, lamps, benches, planters, bollards/railings, puddles; record player now beside the
  workshop, which lights up on the music unlock; camera pulled in for phones; procedural map stays as
  the pre-load fallback. (2) Game calls use the Edg3 AI ElevenLabs Edge voice + 1.4s start-speaking wait
  (`initiateCall` `callTuning`, additive; v1 briefings still on the TEMP Azure voices) after Derrick heard
  the Azure voice as robotic; script now asks 2–3 specific follow-ups (never "say more"), allows small
  talk, closes with a mysterious hint naming the avatar. (3) Chat with your avatar: `game_messages`
  table (encrypted, in deletion inventory), `lib/game/chat.ts` (Haiku in character; never reveals
  unfound changes), `/api/game/chat`, right-hand panel on desktop / full-screen 💬 on phones; Edge's
  call events + the avatar's mysterious after-call note land in the thread; "Call me now" lives there.
  +11 tests (2631 green). Vapi live-call behaviour of the new script still needs a real call.
- **2026-12-01** — **Edg3 Game MVP (branch `game`, PM session "Edg3 Game").** A browser town that
  changes after a daily one-question phone call. Reuses the whole outbound stack (`initiateCall` with
  `promptOverride`, the scheduler tick, the webhook's transcript fetch + encryption + idempotency);
  game rows (`briefings.is_game=1`) skip the briefing memory pipeline and go to `lib/game/engine`
  (Haiku → theme/echo/next question, keyword fallback; idempotent per call; missed = no change).
  New: `game_players` / `game_calls` / `game_world_items` / `game_events` tables, `lib/game/*`
  (catalog of 13 themes × accessories/objects/ambients/questions, 32×22 town map, engine, prompt,
  calls, WebAudio sfx), `/game` page (canvas town, keyboard + touch, reveal UX), `/api/game/*`
  (state/setup/discover/call/pause/metrics + dev simulate). 20 avatars sliced into
  `public/game/avatars`. +50 tests (2650 green; `lib/briefing.test.ts` "last I heard" was already
  red on master before this work). Full spec + go-live checklist: `specs/edg3-game.md`.
- **2026-11-03** — **Daily calls PAUSED (founder request) + prod incident (PM).** New kill switch
  `AUTO_CALLS_PAUSED=1` (set on the `edg3` Railway service) skips the daily briefing loop + the Whoop
  gratitude auto-call; user-initiated + inbound calls unaffected. Delete the variable to resume.
  ⚠️ INCIDENT: the deploy from a Windows checkout shipped CRLF `scripts/start.sh` → container crashloop
  ("set: Illegal option -"), v1 down ~8 min (15:20–15:28 ET). Fixed (LF) + `.gitattributes` forces LF on `*.sh`.
- **2026-06-13** — **Call-time reminder sync + research misheard-address fix (Core).**
  - **[T1 BUG FIX] Call-time change now syncs the calendar reminder.**
    - **ROOT CAUSE:** `POST /api/onboarding/call-time` updated `call_time` in the DB (scheduler
      reads it live so calls moved) but never re-synced the "Edg3 Morning Briefing" recurring
      calendar block — it kept showing the old time.
    - **Fix:** `buildBriefingReminderBody(callTime, timezone, now?)` — pure helper extracted to
      `lib/calendar.ts`. Returns the full Google Calendar event requestBody. No I/O; testable.
      Exported alongside `BRIEFING_REMINDER_TITLE` and `findBriefingReminderMasters(cal)` so the
      reminder route uses the same builder (no drift).
    - `resyncBriefingReminder(userId)` — new exported helper. ONLY-IF-EXISTS: finds existing
      reminder masters; if none → no-op (never force-creates for users who skipped the reminder).
      Deletes + recreates at the current `call_time`/`timezone`. Called fire-and-forget from the
      call-time route after `updateCallTime`.
    - `app/api/calendar/reminder/route.ts` refactored to import `buildBriefingReminderBody`,
      `findBriefingReminderMasters`, `BRIEFING_REMINDER_TITLE` from `lib/calendar.ts`.
    - 4 new tests for `buildBriefingReminderBody` in `lib/calendar.test.ts`.
  - **[T2 PROMPT FIX] Research no longer gives up on local-business NORESULTS.**
    - **ROOT CAUSE:** STT heard "1 Yassen Avenue"; `researchToEvent` searched it → NORESULTS →
      Edge reported "nothing came up" without retrying.
    - **Fix** (`lib/vapi.ts`): (4) use stored profile/home address for "near me"/"nearby" —
      not a freshly-transcribed street name; confirm uncertain addresses before searching.
      (5) NORESULTS on local search → re-confirm location/terms and retry; only report
      "nothing found" after a second attempt; NEVER save a NORESULTS block as research.
  - 471/471 green, tsc clean, next build clean.
- **2026-06-13** — **Mobile responsiveness pass (Design).** Dashboard: `flex-col md:flex-row` layout; sidebar `w-full md:w-60` with horizontal icon-only scrolling tab nav on mobile; sidebar widgets `hidden md:flex`; main `p-4 md:p-8 min-w-0`. Onboarding: `py-8 md:py-16` outer, `p-5 md:p-8` card, StepIndicator tightened, CalendarStep false "read-only" copy corrected, inline rgba → token substitutions. `.no-scrollbar` added to `app/globals.css`.
- **2026-06-13** — **Dashboard token polish + RecoveryCard sidebar spacing (Design).** `app/dashboard/page.tsx`: re-applied lost inline-color tokenization (UTF-8 safe, Edit tool only) — `rgba(99,102,241,0.2/0.15/0.08)` → `--edg-accent-20/15/08`, `#6366f1` → `--edg-indigo`. RecoveryCard sidebar wrapper restructured: card fills full sidebar width, status/disconnect row stays at `px-2` indent for alignment with calendar section.
- **2026-06-13** — **`cleanupDuplicates` tool + meal-time awareness (Core).**
  - **`cleanupDuplicates` Vapi tool** (`app/api/vapi/tool-call/route.ts`): scans a date window
    (default: today through today+14 days; override with optional `startDate`/`endDate`). Groups
    events by normalized title + start time (to-the-minute UTC). Keeps the earliest-created copy
    of each group, queues the rest for deletion. Single `confirmToken` gate (same pattern as
    `cleanupEvents`). `recordUndo` per deleted event. Returns spoken summary:
    "Found and removed 8 duplicates — 2 morning walks, 2 breakfasts, ..." If none found, says so.
  - **`findDuplicateGroups<T>(events)` pure helper** added to `lib/eventMatch.ts`:
    `DuplicateEventLike` interface (extends `EventLike`; adds `id`, `created`). Groups by
    `normalizeTitle(summary)|<UTC-minute-key>`. Sorts each group by `created` (ascending) then `id`
    as tiebreaker. Returns `{ key, keep, remove[] }[]`. 9 new tests in `lib/eventMatch.test.ts`.
  - **Prompt** (`lib/vapi.ts`): `CLEAN UP DUPLICATES` block — when user says "delete the
    duplicates"/"clean up duplicates"/"remove the extras" → call `cleanupDuplicates`, NOT
    one-by-one `deleteEvent`. `MEAL TIMES` block — breakfast ≈ morning (<10 AM), lunch ≈ midday
    (~noon–1 PM), dinner ≈ evening (~6–8 PM). `CONFIRM BEFORE DELETING` updated to mention
    `cleanupDuplicates`. Placeholder `cleanupDuplicates` toolId added (commented out).
  - 450/450 green, tsc clean, next build clean.
  - ⚠️ **External step (PM):** Create `cleanupDuplicates` Vapi dashboard tool.
    Params: `startDate` (string, optional), `endDate` (string, optional), `confirmToken` (string, optional).
    Paste UUID into `lib/vapi.ts` toolIds (commented placeholder is there) and uncomment.
- **2026-06-13** — **Whoop V3 — Proactive recovery defense + correlations (Core).**
  - **Part A — Proactive recovery defense:** `detectRecoveryDrop(todayScore, history)` pure helper
    in `lib/whoopTrends.ts`. Fires on: red tier (≤33%) OR sharp drop (≥20pt below trailing-7d avg).
    Requires ≥3 history points for the avg; degrades to null on thin data. Returns `RecoveryAlert`
    `{ reason, todayScore, trailing7dAvg, dropMagnitude }`.
    `formatRecoveryAlertForBriefing(alert)` → RECOVERY ALERT block injected into `whoopContextBlock`
    in `lib/briefing.ts`: identifies the heaviest deferrable block and offers to move or shrink it;
    act when the user says yes. RECOVERY ALERT live-call note added to `lib/vapi.ts` so Edge can
    proactively offer mid-call when briefing flagged it.
  - **Part B — Correlations:** new `lib/whoopCorrelations.ts` (pure, 0 I/O). Inputs: recovery
    history points + `CalendarDay[]` (date + latest timed-event end hour in user tz).
    Checks: meetings running past 7 PM → lower next-day recovery? Sample/confidence gate:
    ≥10 paired days, ≥3 in each group, ≥5pt diff — returns null otherwise. Returns
    `CorrelationInsight { pattern (plain English), sampleDays }`.
    New `getPastCalendarDays(userId, days, timezone)` in `lib/calendar.ts` fetches past 14 days
    from Google (no new DB storage — live API call). In `lib/briefing.ts`, added to the main
    `Promise.all`; maps to `CalendarDay[]`; correlation injected into `whoopContextBlock`
    when non-null (surface ≤1 pattern, closing / alignment section).
  - `specs/whoop-integration.md` updated with shipped status for V3 A+B.
  - 15 new tests. 437/437 green, tsc clean, next build clean.
- **2026-06-13** — **[BUG FIX] Gym-move recurring-all crash (Core).**
  - **ROOT CAUSE:** `moveEvent` with `recurringScope='all'` patches the master event
    using `newStartDateTime` from the model, which carries the occurrence's date (e.g.
    June 18). Google 400s because the master series is anchored to a different base date
    (e.g. June 16 — the original Monday). The date in the patch must match the RRULE
    anchor, not any later occurrence.
  - **Fix:** new `recurringAllTimeShift(masterStartDT, newStartDT, newEndDT)` pure helper
    in `lib/time.ts`. Extracts the master's base date (`slice(0,10)`) and the model's
    requested time (`slice(11,19)`), returns `{ startDateTime, endDateTime }` using the
    master date + new time. No date arithmetic — just string compositing, which is what
    makes it safe across DST.
  - Route.ts path 3: when `recurringScope === 'all'`, fetches the master event to get its
    base `start.dateTime`, runs it through `recurringAllTimeShift`, then patches with the
    corrected datetimes. Falls back to `found.event.start.dateTime` if the master fetch
    fails (better than crashing). Single-occurrence path unchanged.
  - 4 new tests covering: mid-series occurrence date (Gym scenario), UTC-Z suffix, multi-week
    recurring series, same-date (first occurrence) edge case. 422/422 green, tsc clean, next build clean.
- **2026-06-13** — **Voice-behavior fixes + Whoop Trends wired (Core).** (`9b9da87`)
  - **[1] WORKING HOURS**: `lib/vapi.ts` — new WORKING HOURS block; defaults all suggestions to
    weekday daytime (9 AM–6 PM Mon–Fri). When today is Sat/Sun, prompt explicitly tells Edge
    never to suggest "do it tonight"/this weekend — always "when you're back at it Monday."
    Never recommend evenings or weekends unless user has stated they work those hours. Addresses
    live-call issue where Edge pushed writing the 90-day plan on a Saturday evening.
  - **[2] NO JARGON**: New NATURAL LANGUAGE bullet forbids "the system", "friction point",
    "not confirming", tool names, or any internal mechanics. Speak like a trusted advisor.
  - **[3] NEVER PUNT**: Removed all "do it in your calendar" / "do it yourself" phrasing from:
    `lib/vapi.ts` BE DECISIVE + CONSOLIDATE step 4; `tool-call/route.ts` editEvent read-only,
    deleteEvent read-only (single + batch), moveEvent read-only + patch-failure messages.
    Each replaced with own-it-honestly language or an offer to help another way.
  - **[4] RECURRING moveEvent**: New RECURRING EVENTS prompt bullet — when tool returns a
    recurring-scope question, ask user, then re-call with `recurringScope:'this'` or `'all'`.
    Directly addresses the gym-move failure where Edge said "not confirming the shift."
  - **[5] WHOOP TRENDS wired**: `lib/briefing.ts` — imports `getRecoveryHistory/getSleepHistory/
    getStrainHistory` (Security shipped); adds 3 parallel fetches to `Promise.all`;
    maps to `WhoopHistoryPoint` arrays; calls `computeWhoopTrends` + `formatTrendForBriefing`;
    injects trend line into `whoopContextBlock` when notable. `lib/vapi.ts` — WHOOP TRENDS
    note added so Edge can reference 2-week trends mid-call.
  - 418/418 green (includes Security's new tests), tsc clean, next build clean.
- **2026-06-13** — **RecoveryCard component (Design).** `components/ui/RecoveryCard.tsx` — self-contained presentational card: color-coded 36px score, tier label + energy dot, sleep/strain stat row, inline SVG sparkline with area fill + end-cap dot (falls back to placeholder before history loads). Exports `RecoveryCard`, `RecoveryCardProps`, `RecoveryTier`, `RecoveryHistoryPoint`. Added sparkline tokens to `app/globals.css`. Spec in `DESIGN.md §7`. Core: import from `@/components/ui`, derive tier with `s >= 67 ? 'high' : s >= 34 ? 'medium' : 'low'`.
- **2026-06-13** — **Dashboard Whoop display (Core).** (`030d94a`)
  - `/api/whoop/status` extended: fetches `getLatestRecovery`, `getLastSleep`, `getRecentStrain` in
    parallel (all `.catch(→null)`) when Whoop is connected; returns
    `{ connected, recovery: {score, tier} | null, sleep: {durationMs} | null, strain: {strain} | null }`.
    `recoveryTier()` maps score to 'green' (≥67) / 'yellow' (34–66) / 'red' (≤33).
    Degrades to `{ connected: false, recovery: null, … }` when not connected; always user-scoped.
  - Dashboard sidebar: `whoopSummary` state; on `loadData` the Whoop status fetch now sets both
    `whoopConnected` and `whoopSummary`. Whoop connected section updated: shows recovery score (tier
    color — green/amber/red), sleep (`Xh Ym`), and strain inline below the "● Whoop" header.
    `fmtSleep(ms)` pure helper added. `TODO` comment marks the `<RecoveryCard>` import slot for
    when Design ships `components/ui/RecoveryCard.tsx`.
  - 406/406 green, tsc clean, next build clean.
- **2026-06-13** — **Whoop Trends — pure analysis layer (Core).** (`0aec055`) ⏳ *wiring pending Security history fetch (now landed)*
  - `lib/whoopTrends.ts` (pure, 0 I/O): `computeWhoopTrends(recoveryHistory, sleepHistory, strainHistory)`
    → `WhoopTrendSummary { recoveryAvg7d, recoveryDirection, flags[] }`.
    Flags: `RECOVERY_DECLINING_3D` (last 3 days monotonically declining), `RECOVERY_LOW_STREAK`
    (last 3 days all < 40%), `SLEEP_DEBT` (7-day avg sleep < 6.5h, input in ms),
    `HIGH_STRAIN_STREAK` (last 3 days all > 14 on Whoop's 0–21 scale).
    Direction: recent 3d avg vs prior 3d avg (≥5pt delta → up/down, else flat).
    Sorts input by date regardless of order. Returns null when all inputs empty.
  - `formatTrendForBriefing(trend)` → one honest sentence or null. Priority:
    DECLINING_3D > LOW_STREAK > SLEEP_DEBT+HIGH_STRAIN combined > SLEEP_DEBT > HIGH_STRAIN > direction.
  - 35 new tests. 406/406 green, tsc clean, next build clean.
- **2026-06-13** — **Whoop V2 — energy-matched time-blocking (Core).** (`40155fd`)
  - `buildEnergyMatchingBlock(preferences, recovery)` pure function in `lib/briefing.ts`.
    Scans preference-category facts for energy-profile keywords (peak, trough, deep work,
    admin, afternoon dip, flow state, focus block, etc.). Returns null when no energy
    profile is stored — degrade silently, briefing never blocked.
  - Combines user's stated energy preferences with today's Whoop recovery as the daily
    modulator (green ≥67% → full capacity; yellow 34–66% → proceed; red ≤33% → protect
    peak, lean toward admin). Includes honesty guard: never claims Whoop measured intraday.
  - Briefing injection: ENERGY PROFILE block injected after whoopContextBlock when facts
    exist. Section 5 (CALENDAR BLOCKS) updated to match deep/creative work to stated peak
    window and batch low-energy tasks to stated trough. Scale to today's recovery tier.
    Example: "Recovery's high and it's your nine to eleven peak — want me to block
    vibe-coding there? I'll push email to your two PM dip."
  - Soft invite: if Whoop connected but no energy profile yet, adds one line at the end
    of the closing section inviting the user to share their peak/trough hours.
  - Live-call support: ENERGY MATCHING note added to CALENDAR TOOLS in `lib/vapi.ts` —
    when recommending or creating blocks mid-call, match to energy profile + recovery.
  - 8 new tests. 371/371 green, tsc clean, next build clean.
  - **How it activates:** user tells Edge their energy profile mid-call ("my peak is nine
    to eleven, vibe-coding is high-energy, email is admin") → `rememberPreference()` stores
    as preference facts → next morning's briefing automatically does energy-matched blocking.
- **2026-06-13** — **Prompt consolidation + privacy Whoop section (Core).** (`bc843f6`)
  - `lib/vapi.ts` trimmed ~30% with no behaviour dropped. Anchor: GROUNDED & DECISIVE (only
    state what the data gives you, only ask what you don't know, act, refine, never fabricate).
  - PREFERENCES: ~90→55 words. BE DECISIVE: absorbed ANTI-LOOP (~160→75 combined).
  - HONEST FAILURE: ~100→50 words. researchToEvent guidance: ~180→90 words (rules intact).
  - NEVER INVENT FACTS + GROUNDED OBSERVATIONS + NO INVENTED NUMBERS → single GROUNDED &
    DECISIVE anchor block. 363/363 green, tsc clean, next build clean.
  - `app/privacy/page.tsx`: added "Whoop Health Data" section (recovery/sleep/strain,
    read-only, encrypted at rest, disconnect any time). Required before Whoop rolls to users.
- **2026-06-13** — **Whoop V1 — recovery-aware briefings + Connect UI (Core).** (`7412561`)
  - Consumes Security's `lib/whoop.ts` (`getLatestRecovery`/`getLastSleep`/`getRecentStrain`).
  - `buildWhoopSection()` pure helper in `lib/briefing.ts`: formats recovery/sleep/strain into
    a compact line ("RECOVERY: 34% · SLEEP: 5h12m · STRAIN: 14.2"); returns null when all
    inputs null — health section omitted silently. 7 new tests.
  - Whoop fetches run in parallel with the calendar fetch (`.catch(() => null)` guards) so
    ANY failure degrades silently — briefing never blocked.
  - HEALTH DATA block + recovery-tier pacing guidance injected into the briefing prompt when
    connected (green ≥67% → push hard; yellow 34–66% → normal; red ≤33% → keep lighter,
    defer deep work). Model weaves one pacing note into section 1 + factors recovery into
    section 3 priority/defer call.
  - Dashboard: `whoopConnected` state, `/api/whoop/status` polled on load, `connectWhoop()`/
    `disconnectWhoop()` handlers, "⚡ Connect Whoop" / connected + Disconnect UI mirroring
    the Google calendar controls.
  - 363/363 green, tsc clean, next build clean.
  - ⚠️ **External step (user):** Create Whoop developer app at developer.whoop.com →
    set `WHOOP_CLIENT_ID` + `WHOOP_CLIENT_SECRET` on Railway, redirect URI =
    `https://<app>/api/whoop/callback`. Then connect from the dashboard sidebar.
- **2026-06-13** — **Research quality guidance (Core).** (`7e59ee2`)
  - **ROOT CAUSE FIX for wrong-side results (SpotHero on "rent OUT parking spot").** Edge
    grabbed a plausible brand without registering the user's actual role (supplier vs consumer).
  - RESEARCH QUALITY block added to `researchToEvent` in `lib/vapi.ts`:
    1. Nail exact role/direction first: "rent OUT"/"list"/"host" = supplier → listing platforms;
       "find"/"book" = consumer. Build the query around the user's actual goal.
    2. Apply known context (location, preferences, facts) before the first search.
    3. Relevance-check results before saving: verify each result fits the intent; drop
       mismatches; refine and re-search if off. Never save results that contradict the user's goal.
  - Folds into the existing "grounded + capable" cluster. Prompt-only; 335/335 green.
- **2026-06-13** — **moveEvent organizer check (Core).** (`704f4d0`)
  - **ROOT CAUSE FIX for "couldn't move it" on other people's meetings.** `moveEvent`
    checked the CALENDAR's accessRole but not the EVENT's organizer — Google 403s
    time changes from non-organizers.
  - `canUserReschedule(event)` added to `lib/calendarWritable.ts`: returns `true` if
    `organizer.self === true` OR `guestsCanModify === true`; benefit-of-the-doubt `true`
    when organizer field is absent. 7 new tests.
  - Pre-patch check inserted after the calendar-level `isWritable` check: if user
    isn't the organizer, returns honest message naming them
    ("'Faiza CIBC meeting' was set up by Faiza — Google only lets the organizer
    reschedule it…") + offer to draft a reschedule request via draftEmail.
  - Generic patch-failure fallback improved: now explains organizer/restricted-calendar
    possibility and offers the draft path.
  - `draftEmail` prompt note added: when moveEvent bounces on organizer, call draftEmail
    with `recipients:[{name, email}]` from the organizer info in the failure message.
  - 335/335 green, tsc clean, next build clean.
- **2026-06-11** — **cleanupEvents batch delete + resolveEventExact + Edg3 self-name (Core).** (`b66b20f`)
  - **ROOT CAUSE FIX for consolidation failures.** Two compounding causes found from live call:
    (1) 3 originals with different titles required 3 separate `deleteEvent`+confirm-token handshakes
    — one "yes" can't fulfill all three. (2) Fuzzy-title collision: newly-created "Tax and expenses"
    matched query "tax", causing disambiguation bail instead of clean delete.
  - **`resolveEventExact`** (`lib/eventMatch.ts`): resolves by EXACT startDateTime (60s tolerance),
    not fuzzy title. When `startDateTime` is provided, applies tolerance even for a single candidate
    — the merged event at a different time is never returned. Falls back to title-only for single
    unambiguous matches when no startDateTime given; `startDate` for all-day events.
  - **`cleanupEvents` tool** (`app/api/vapi/tool-call/route.ts`): takes a list of
    `{title, startDateTime?, startDate?, targetEndDate?}` specs; resolves each by exact datetime;
    read-only check; SINGLE confirm-token gate for the whole batch; batch delete loop; undo per
    deleted event.
  - **Consolidation playbook updated** (`lib/vapi.ts`): step 1 now requires noting exact
    startDateTimes before creating the merged event; step 3 calls `cleanupEvents` with those
    exact times so the merged event is never confused with originals.
  - **Self-name fixed**: "You are Edg3 (pronounced 'Edge')" for brand consistency.
  - 8 new `resolveEventExact` tests. 317/317 green, tsc clean, next build clean.
  - ⚠️ **External step**: create `cleanupEvents` tool in Vapi dashboard.
    Params: `events` (array of `{title, startDateTime?, startDate?, targetEndDate?}`),
    `confirmToken` (string, optional). Paste UUID into `lib/vapi.ts` toolIds comment and uncomment.
- **2026-06-13** — **Whoop OAuth integration (Security).** Foundation layer for Whoop health
  data in briefings. New `whoop_tokens` table (encrypted at rest — health PII); `whoopQueries`
  in `lib/db.ts`. `lib/whoop.ts`: OAuth flow (`getAuthUrl`, `exchangeCode`), auto-refresh,
  cached fetch primitive (`getLatestRecovery` / `getLastSleep` / `getRecentStrain`). Four new
  routes: `/api/whoop/connect`, `/api/whoop/callback`, `/api/whoop/disconnect`,
  `/api/whoop/status`. Degrades to null when env vars unset. 21 new tests. 311/311 green.
  **Remaining:** PM sets `WHOOP_CLIENT_ID`/`WHOOP_CLIENT_SECRET` on Railway. Core integrates
  `lib/whoop.ts` into `lib/briefing.ts` + adds "Connect Whoop" UI to dashboard.
- **2026-06-11** — **Issues A+B+C — all-day ambiguity + location + endDate guidance (Core).** (`7424c53`)
  - **ISSUE A [BUG] All-day event deletion/move ambiguity**: `deleteEvent` and `moveEvent` now
    accept an optional `targetEndDate` param that pre-filters same-title all-day events to the
    one whose last inclusive day matches before disambiguation. `describeOptions` now shows
    `"Conrad Las Vegas" (all-day Jun 25–Jun 28)` instead of `at all day` so the model can
    identify which span to target. Ambiguous all-day responses direct the model to re-call with
    `targetEndDate` rather than `currentTime` (which is meaningless for all-day events). New
    `prevDay` helper in `lib/time.ts` (companion to `nextDay`; converts Google's exclusive
    `end.date` to last inclusive day). 6 new tests (3 for `prevDay`, 3 for all-day `selectEvent`
    ambiguity branch). ⚠️ **External step**: add `targetEndDate` (string, optional) to the
    `deleteEvent` and `moveEvent` Vapi dashboard tools.
  - **ISSUE B [prompt] Multi-day all-day endDate guidance**: ALL-DAY & MULTI-DAY system-prompt
    guidance now includes an explicit worked example ("Conrad Las Vegas June 25–28" →
    allDay:true, startDateTime:2026-06-25, endDate:2026-06-28) and explicitly forbids omitting
    endDate for multi-day events. DISAMBIGUATION updated to describe the `targetEndDate` path
    for all-day events vs `currentTime` for timed events.
  - **ISSUE C [param+prompt] Location param for createEvent**: `createEvent` now accepts
    optional `location` (string) and writes it to the Google Calendar event. System prompt adds
    LOCATION guidance: set real street address for hotels/venues (e.g. "3000 S Las Vegas Blvd,
    Las Vegas, NV 89109" for Conrad Las Vegas); omit rather than guess. HONEST FAILURE
    reinforced: never claim a field was set unless the tool confirmed it. ⚠️ **External step**:
    add `location` (string, optional) to the `createEvent` Vapi dashboard tool.
  288/288 tests, tsc clean.
- **2026-06-11** — **T4 + T5 + firstName bug (Core).** (`f668d69`, `f138fb1`)
  - **T4 [feature] View-transcript link in Call Summary**: New owner-only
    `GET /api/briefing/[id]` returns the decrypted transcript (enforced via
    `AND user_id = ?`; 404 for any other user). Calendar Call Summary appended
    with `▶ Full transcript: <APP_URL>/dashboard?briefing=<id>`. Dashboard
    handles `?briefing=<id>` deep-link: auto-expands the matching briefing and
    switches to the Briefings tab on load.
  - **T5 [config] Graceful hold instead of silent hangup**: `messagePlan` added
    to both inline-assistant and assistantOverrides with 3 idle messages at 10s
    intervals ("Still here — take your time." / "No rush…" / check-in).
    `silenceTimeoutSeconds` extended 30 → 40. Applied to both briefing and
    open-call modes. ⚠️ Needs live-call validation (idle behaviour can't be
    unit-tested; Vapi field names confirmed against docs but verify on first call).
  - **BUG firstName**: `initiateCall` now derives `firstName` from `userName` and
    uses it in all addressing spots. Edge says "Derrick" not "Derrick Fung".
  282/282 tests, tsc clean.
- **2026-06-11** — **Dogfooding fixes — 3 tickets (Core).** (`d08e7f5`)
  - **T1 [HIGH BUG] Read-only-calendar mutations**: delete/move/edit/research/color
    now check calMeta.accessRole before calling the Google API. Events on
    subscribed/shared read-only calendars return an honest "you can only view that
    calendar — edit it there directly" instead of the misleading "reconnect" 403
    message. calMetaCache replaces calIdsCache (stores id+accessRole+summary).
    `isWritable()` extracted to `lib/calendarWritable.ts` (tested). Added
    console.error with calId+accessRole on deleteEvent/moveEvent failures for
    prod diagnosis. ⚠️ If logs show 403s on WRITABLE calendars, escalate to
    Security (potential scope regression).
  - **T2 [prompt] Briefing opener skips routine events**: GREETING instruction
    now explicitly excludes breakfast/lunch/dinner/gym/meal-prep/daily-habit blocks.
    Opener must land on a meaningful, time-sensitive event; falls back to the top
    priority if nothing qualifies.
  - **T3 [prompt+param] Consolidation description**: `createEvent` handler accepts
    optional `description` param (passed to Google Calendar). System prompt
    CONSOLIDATE guidance: when merging events, pass a description recording what
    was combined. ⚠️ External step: add `description` (string, optional) to the
    createEvent Vapi dashboard tool so the model can pass it.
  282/282 tests, tsc clean.
- **2026-06-11** — **Tasks Open/Completed/All filter + UpdateBox removal (Core).**
  Tasks tab: segmented Open | Completed | All filter (default Open). Open = today/tomorrow
  incomplete + carried-over; "Complete all" and progress badge scoped to Open. Completed =
  last 30 days sorted by `completed_at DESC`. All = full 30-day set. /api/tasks widened 7→30d.
  Removed "Chat with Edge" async note box (CEO decision, pre-launch scope reduction — fully
  reversible from git). UpdateBox component + submitUpdate handler removed from dashboard;
  `app/api/memory/update/route.ts` deleted; `lib/vapi.ts` voice prompt updated so Edge no
  longer references the removed box (says "I'll pick it up on tomorrow's briefing" instead).
  tsc clean. 276/276 green. (`1893a72`)
- **2026-06-11** — **Activity tab migration — audit_log + rich labels + expandable rows (Core).**
  New `lib/activityLabels.ts` (pure, 0 imports): `buildLabel` derives rich one-line labels per
  action type ("Created 'Las Vegas' · all-day Jun 12–15", "Moved 'X' · Jun 8 → Jun 9 at 2 PM",
  etc.); `buildDetail` builds expandable section/diff objects from args+snapshots (research text
  from `snapshot_after.description`, before→after field diffs for edits, full context for all
  others); `buildActivityItems` assembles items from raw audit+undo rows — filters read-only
  actions, time-matches undo rows within ±2 s for per-row undo buttons, respects limit.
  New `GET /api/activity` (user-scoped, no schema changes — time-based undo join in app layer).
  `ActivityTab` refactored: expandable rows with inline detail panel + ▼/▲ chevron; undo button
  uses `e.stopPropagation()` so clicking it does not trigger expand. 31 new tests. 276/276 green.
  (`ba68b64`)
- **2026-06-10** — **Memory UX + fetch reliability (Core).** Call notes list in Memory tab
  now paginates at 20 items/page (Prev/Next + "Page X of Y"; page resets on tab switch or
  data reload). Structured fact categories with >15 items show a "Show all (N)" / "Show less"
  expander. Separately: applied retry-on-transient (3x backoff) to `/api/onboarding/priorities`,
  `/api/memory`, and `/api/tasks` fetches in `loadData` — same class of silent-blank-on-cold-start
  bug as the briefing history fix (9ce624c). tsc clean. 245/245 green. (`14fb440`)
- **2026-06-10** — **Compounding Memory Part C — Visible memory tab (Core).** Memory tab renamed
  "What Edge knows". API route now returns `facts` alongside raw memories. Dashboard renders
  structured facts first, grouped by category (Goals / Projects / People / Preferences / Facts),
  with the entity bolded and a "learned MMM d" provenance stamp per fact. Raw call notes remain
  below under "Call notes". Empty state unchanged. tsc clean. 245/245 green. (`ee2e309`)
  Parts A+B shipped earlier this session (see below).
- **2026-06-10** — **Core-loop features #5–#6 (Core).** #5: call streak — new `lib/streak.ts`
  (pure, client-safe) computes consecutive days with a completed briefing. Dashboard sidebar
  shows 🔥 N-day streak under the Next-call card (≥ 2 days); briefing section 1 weaves in
  one warm acknowledgment ("five mornings straight — momentum"). History API bumped to 30
  for accuracy. 8 new tests. #6: priority-drift refresh — priorities GET now returns
  `getMostRecent` (any week) so the dashboard always shows the latest priorities + `week_of`
  for staleness. New `POST /api/priorities/keep` refreshes `week_of` to the current week
  without text changes. Dashboard sidebar: compact "Still your top priorities?" banner when
  stale (>7 days), [Update] → priorities tab, [Keep] → keep endpoint. Briefing appends one
  gentle nudge at the end of the closing question when stale. 231/231 green.
- **2026-06-10** — **Core-loop features #2–#4 (Core).** #2: briefing section 3 now names a
  specific free slot when offering to block time for an under-served priority ("Want me to
  block Tuesday at two PM for fundraising?"); `lib/vapi.ts` gets a PRIORITY BLOCKING
  instruction so Edge calls `createEvent` immediately when the user says yes — no re-asking.
  #3: new `detectHygieneFlags()` in `lib/alignment.ts` (pure local, no LLM call) — detects
  two patterns: a day with 3+ back-to-back meetings (< 15 min gap), or 3+ busy days with no
  90-min focus block. Result injected into briefing as `CALENDAR HYGIENE FLAG`; section 4
  surfaces it as one punchy item with an offer to fix. 8 new tests; degrades safely to null.
  #4: briefing now opens ACTION ITEMS with one accountability line ("Yesterday you committed
  to X — did that happen?") when `source='edg3'` incomplete tasks from yesterday exist.
  No new DB table — reuses the existing `tasks` table + `extractTasksFromTranscript` pipeline.
  223/223 green.
- **2026-06-10** — **Priority↔calendar alignment (Core).** The briefing's "ALIGNMENT CHECK"
  section was a vague LLM aside; now it's data-backed. New `lib/alignment.ts`: one Haiku call
  classifies the week's events against stated priorities, sums hours per priority, and surfaces
  the biggest unaligned time-sinks. Result injected into the briefing prompt as structured facts
  ("P1 'fundraising' = 0.0h (⚠ none scheduled); unaligned = 6.0h — biggest: 'Team sync' 2.0h").
  The model's section 3 instruction updated to use these facts for a single concrete, empathetic
  observation + one blocking action item. Degrades to null on any failure; briefing falls back
  to the one-line behavior when alignment is unavailable. 8 new tests. 215/215 green.
- **2026-06-10** — **`checkReplies` voice tool (Core).** Derrick could ask "did anyone reply?"
  mid-call but Edge had no tool for it — reply tracking only ran at briefing time. New handler in
  `tool-call/route.ts` calls `checkOutreachReplies(userId)` live and returns a spoken-friendly
  string (up to 3 replies summarized). Crucially distinguishes missing Gmail read scope from "no
  replies" — if scope not granted, tells the user to reconnect in the dashboard instead of silently
  reporting empty. `formatRepliesForVoice` extracted to `lib/replies.ts` so it's unit-testable.
  System prompt updated so Edge knows when to call the tool. 6 new tests. 207/207 green.
  ⚠️ **External step:** user must create a `checkReplies` tool in the Vapi dashboard (no required
  params), then paste the UUID into `lib/vapi.ts` toolIds (placeholder comment is there) and deploy.
- **2026-06-10** — **Two live-dogfooding trust fixes (Core).** Ticket 1: brief's "Edge's actions"
  block now shows plain-English labels ("Added 'X' to your calendar") instead of raw
  `readCalendar · Found 10 event(s)` lines. Read-only/internal calls filtered out; only ok=true
  mutations shown. Helper centralized in `lib/actionSummary.ts` (client-safe) — used by both
  the dashboard and `saveCallSummaryToCalendar` in the webhook route so both surfaces agree.
  Ticket 2: outreach email name correction — `correctRecipientNames()` in `lib/outreach.ts`
  now cross-checks the event title's capitalized tokens against STT-transcribed names and prefers
  the user-typed spelling (e.g. "Email Derrick" + notes "Derek" → drafts greet "Derrick"). Also
  handles the case where the recipient is the user themselves (profile name used). Reduces, does
  not eliminate, STT name errors. 18 new tests. 190/190 green.
- **2026-06-10** — **Added a third lane: 🎨 Design** (UX/UI). New worktree `edg3-design`
  / branch `design` / `ROADMAP-DESIGN.md` + asset pack `DESIGN.md`. Ownership: Design owns
  `app/globals.css` (the design system); page UI files are **Shared** (Core owns behavior,
  Design owns look — coordinate via Status Board). PM/CTO clarified as the product+technical
  lead; a separate Chief of Staff agent owns founder focus. Shared filter = trusted/usable
  launch by early September.
- **2026-06-09** — **INCIDENT — all calls failing** with `anthropic-400-bad-request-
  validation-failed`. **TRUE root cause (found by replaying all 15 tools against the
  Anthropic API with the user's key):** the `moveEvent` Vapi tool had a parameter
  named `"newStartDate "` **with a trailing space** (added via the Vapi editor with
  the all-day fields) — Anthropic requires property keys to match `^[a-zA-Z0-9_.-]{1,64}$`,
  so it rejected EVERY call (all tools sent each turn). Fixed by renaming the key via
  the Vapi API (no redeploy). The trailing space had ALSO silently broken the all-day
  *re-date* feature (handler reads `newStartDate`, model was passing `"newStartDate "`).
  `draftEmail` was a **red herring** — it validated fine on its own; re-enabled after
  verifying all 15 tools pass Anthropic (HTTP 200). Earlier note about `default:""`
  was a real-but-minor cleanup, not the cause. **Hardening (Core):** sanitize Vapi
  tool schemas — trim whitespace in property keys + strip empty defaults — before use.
- **2026-06-09** — **Email feature DEPLOYED.** Pushed master to production (Railway)
  and wired the `draftEmail` Vapi tool ID (`e62078db…`) into `lib/vapi.ts`. Also
  set `DATA_ENCRYPTION_KEY` on Railway (encryption now active). **Remaining for the
  user:** reconnect Google (grant Gmail) + test on a call.
  ⚠️ **NEW Core ticket — privacy policy is inaccurate & blocks Gmail verification:**
  `app/privacy/page.tsx:45` claims calendar access is "read-only" and Edge "never
  modifies/deletes" events — but the app has `calendar.events` write scope and
  creates/moves/deletes events. It also says nothing about **Gmail**. Must be
  corrected to reflect actual calendar read-write use + Gmail draft creation
  (required for Google OAuth verification + basic accuracy). Route to Core.
- **2026-06-09** — **Email drafting feature is code-complete & merged to master,
  green (61/61, tsc clean).** Full pipeline: Core composition (`lib/outreach.ts`)
  → Security guarded draft-only `createDraft` (`lib/gmail.ts` + `lib/google-auth.ts`)
  → `draftEmail` tool wired in `tool-call/route.ts` + `lib/vapi.ts`, undo via
  `deleteDraft`. Resolved the dual-`gmail.ts` collision (Security owns the access
  primitive; Core owns composition in `lib/outreach.ts`). Remaining = go-live
  config (see checklist above): deploy, create the Vapi `draftEmail` tool, user
  re-consents Google.
- **2026-06-09** — User added the all-day tool params (`endDate` on createEvent;
  `newStartDate`/`newEndDate` on moveEvent) in the Vapi dashboard → the multi-day
  all-day fix is now **fully live**, pending a confirming voice-call test.
- **2026-06-09** — Core's first two tickets (multi-day all-day + research-replace)
  **merged to master & verified green** (tsc clean, 33/33 tests). One external
  step remains for the user: add the new tool params (`endDate` on createEvent,
  `newStartDate`/`newEndDate` on moveEvent) in the **Vapi dashboard** — they live
  there, not in the repo. Route degrades safely until then. Email drafting is the
  new top priority (Security Gmail scope gates it).
- **2026-06-09** — Established the PM + two-engineer model. Renamed the features
  lane to **Core** (branch `core`, folder `edg3-core`, `ROADMAP-CORE.md`).
- **2026-06-09** — Split the single roadmap into two lanes governed by this
  constitution. Adopted git-worktree isolation (one folder + branch per lane) and
  small/frequent direct merges to `master`.
