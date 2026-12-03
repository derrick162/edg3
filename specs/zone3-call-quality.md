# Zone 3: Orbit's call, a ten out of ten pass (audit, 2026-12-03)

Derrick removed the in-app chat on 2026-12-03 so that the daily phone call is the product, and asked for the call to be
"as close to 10 out of 10 as possible". This is the audit of his real calls, the grade, and what was changed. The code
changes are in `lib/game/prompt.ts`, `lib/game/calls.ts` and (additively) `lib/vapi.ts`; the spec entry is
`specs/edg3-game.md` section 5bb.

## What was looked at

Every Zone 3 call in Vapi's call log since 2026-11-28, read with the production API key from `.env.local` (read only; the
key and the phone number never left the machine and are not in this file): 15 game calls between 2026-12-01 21:51 UTC and
2026-12-03 19:43 UTC, 11 of them Orbit's, 4 Vinyl's. For each call Vapi keeps every turn with start and end timestamps,
the per-turn latency breakdown (transcriber, model, voice, endpointing) and the assistant configuration that actually
reached it. The transcript lines for Orbit are Deepgram's transcription of her audio, not the model's text, so "Derek",
"Vinal" and "1 question" in them are transcription artefacts, not what she said.

**Recordings.** Every call has a recording, but the files live in a private Vapi bucket (`hipaa-recordings`) that answers
a plain download with an authorization error, so none could be listened to from here. The timing analysis below is built
from Vapi's turn timestamps instead; anything only ears can judge (how "Derrick" is pronounced, how the voice sits in the
ambient track, how a 1.4 s pause feels) is listed at the end as a thing to check on the next real call. The same bucket
is what the in-app replay (`/api/game/calls/:id/audio`) streams from, so that replay most likely fails today as well; see
"Not from our side".

## The calls

| When (UTC) | Who | Length | How it ended | Her first word | Opener | Overlaps / cut-ins | Longest turn |
|---|---|---|---|---|---|---|---|
| 12-01 21:51 | Vinyl | 78 s | he hung up | 1.7 s | 41 words, 18.5 s | 0 / 2 | 41 words |
| 12-01 21:53 | Vinyl | 76 s | he hung up | 1.8 s | 35 words, 17.3 s | 1 / 2 | 36 words |
| 12-02 00:30 | Orbit | 9 s | he hung up on the opener | 1.5 s | 18 words | - | - |
| 12-02 01:01 | Orbit | 3 s | ElevenLabs voice not found (Orbit's voice not yet in My Voices) | - | - | - | - |
| 12-02 01:02 | Orbit | 86 s | he hung up | 0.2 s | 21 words, 9.9 s | 1 / 6 | 26 words |
| 12-02 02:45 | Orbit | 92 s | he hung up | 1.9 s | 22 words, 10.9 s | 0 / 1 | 39 words |
| 12-02 02:50 | Orbit | 182 s | he hung up | 1.9 s | 34 words, 14.5 s | 0 / 2 | 70 words, 8 sentences |
| 12-02 14:00 | Orbit | 133 s | he hung up | 1.8 s | 22 words, 9.6 s | 0 / 4 | 40 words |
| 12-02 16:50 | Orbit | 172 s | he hung up | 2.0 s | 33 words, 15.7 s | 0 / 3 | 35 words |
| 12-02 22:11 | Orbit | 240 s | cut by the 240 s cap, mid-sentence | 1.9 s | 16 words, 7.5 s | 11 / 9 | 19 words |
| 12-03 02:28 | Vinyl | 113 s | he hung up | 1.7 s | 33 words, 8.8 s | 0 / 2 | 48 words, 7 sentences |
| 12-03 02:48 | Orbit | 239 s | he hung up | 1.8 s | 35 words, 18.1 s | 3 / 3 | 35 words |
| 12-03 14:00 | Orbit | 103 s | voicemail; he never picked up | 1.7 s | 24 words | - | 44 words to a menu |
| 12-03 14:30 | Vinyl | 97 s | voicemail; he never picked up | 2.1 s | 32 words | - | 32 words to a menu |
| 12-03 19:43 | Orbit | 212 s | he hung up | 1.8 s | 30 words, 13.9 s | 3 / 10 | 45 words, 4 sentences |

"Overlaps" is Orbit starting to speak while his words were still coming in; "cut-ins" is him talking over her. Her first
word comes 1.5 to 2.1 s after pickup on every call (fine; the 0.2 s one started before the line had settled, which is why
it opened "Derek Derrick").

### What the calls sounded like, in order of damage

**1. She talks over him.** Vapi's own metric puts her endpointing at about 100 ms on most calls: she answers a tenth of a
second after any full stop in the live transcript. On the "best version of yourself" call that is 11 overlaps and 9 cut-ins
in four minutes; her lines are fragments ("Take your time." over him, "So back then," / "you were driven." while he is still
talking, "Whoop", "Go", "Wait", "So"). The cause is a configuration bug: the game asks for a 1.4 s wait before speaking,
but production places calls through Vapi's `assistantOverrides`, and that object never carried `startSpeakingPlan`, so the
dashboard assistant's v1 default applied: 0.3 s wait, 0.1 s after punctuation. Derrick's pauses between clauses run 0.5
to 1.5 s ("I called my brother. I kind of ... freaked out"), so she lands in nearly every one.

**2. She mishears him.** The transcriber on every game call was v1's: Deepgram with the trading vocabulary boosted
("gamma", "credit", "strike", "theta", "SPY", "NVDA", "Whoop", "Edg3"). In his transcripts that gives "my friend Gamma"
(a friend's name, which Orbit then repeated back to him until he spelled it), "Thanks, Credit" (Orbit), "Strike,
energizing" (super), "15 calls theta you put", "watching the world go by on SQQQ". She answers what she reads, and
so does the engine that turns the call into an item and the "yesterday" echo.

**3. She never hangs up.** All 13 answered calls ended `customer-ended-call`: Derrick hung up every time. Her goodbye has
no mechanism to end the call (the end phrases on the call were v1's "have a focused day" / "have a great day" /
"goodbye", which she is told not to say as a stock line), so every close trails into "Thank you." / "You too." /
"Alright." / "You got it." / "Bye" until he gives up.

**4. The close runs on and preaches.** Up to 70 words and 8 sentences ("Getting knocked over is not the story. Getting
back up even slowly, even different than before, that's what matters..."), and on 2026-12-03 a rhetorical question in the
goodbye ("that changes the air in a room, doesn't it?"). Until the 2026-12-02 rotation fix, seven calls in a row ended on
the identical "I learned a bit more about you today ... Come take a look when you get a minute. Talk tomorrow."

**5. The opener is long and reads a note aloud.** 30 to 41 words, the question landing 10 to 18 s in. The middle sentence
is yesterday's item note read verbatim, and the note is written in his first person: "I've been thinking about what you
said about ... believing in what I'm doing" (Orbit saying "what I'm doing" about his life), or a list of adjectives with
no verb. It is the echo stored on an item, not a sentence meant to be spoken.

**6. Two questions in one breath.** 14 turns across the calls ask two things or offer a menu: "What made you notice it
today? Were you outside already or just looking out a window?", "Is it time? Or is it something else?", "Was that
something you made? Did you grab it somewhere?". He answers the last one or neither.

**7. Filler and repeats.** "Got it" 19 times (14 of them opening a turn), "That matters" 5, "That's real" 4, "I hear
you/that" 4, "That's heavy / huge / big" 5. On the 2026-12-01 calls "Got it" opened almost every turn.

**8. Coaching drift on heavy topics.** When he brought up something heavy, she slid from friend to therapist: "What
would it look like if you did let yourself finish processing it? Like, what does that actually mean to you?", "If you
could tell one person what you figured out in that call, who would that be?", "Not because you're weak, but there's
something still unfinished in there that needs to happen before you can actually move forward clean."

**9. Promises she cannot keep.** "I will." (to "follow up with me on this tomorrow morning"), "I've got that. [a friend's name] is in
there now." (there is no note-taking), "I'll try you again soon" and "I'm gonna hang up and try you back in a minute" (to
his voicemail; game calls never retry).

**10. Voicemail.** Both scheduled calls on 2026-12-03 (09:00 and 09:30 ET) reached his voicemail. With no voicemail
detection she talked to the menu for 97 and 103 seconds ("Derrick, I think your phone might be doing something weird on
your end"), and the menu's words went to the engine as his answer.

**11. The idle lines are v1's, and nag.** "Still want me to hold, or should I let you go? You can always call me back."
fired 10 s into his pause while he was thinking of his third grateful thing (he answered "No. No. No. Hold."); "No rush,
I'm still on the line" fired 10 s into the very first question of a first call. The first line has an em dash in it.

**12. Already fixed before this pass:** the 240 s hard cap cut the 2026-12-02 22:11 call mid-sentence (now 900 s, a
safety ceiling only); the stock closing line (now ten rotating styles plus a never-repeat list).

**Also seen.** v1's 39 calendar and task tools ride along on every game turn (35,000 prompt tokens on the four-minute
call, for 724 tokens of her speech; a stray tool call was possible, none happened). Deepgram's own latency spiked to 1.5
to 5 s on about one turn in five (Vapi's `transcriberLatency`), which reads as her going quiet for a beat; the model
(about 450 ms) and the voice (about 600 ms) are steady, so a normal reply comes 1.1 to 1.5 s after he stops.

**What was good.** Her follow-ups were mostly specific and showed she heard him (the kind of soup, the dive spot, who noticed the
sunshine first, how long the walk would be). Her first word is fast. She let him change the subject when he pushed back
("isn't everything normal?"). The 2026-12-03 closes were new each time.

## The grade: 5 out of 10

What costs points, in order, and where each is fixed:

| Points | What | Where it is fixed | Done in this pass |
|---|---|---|---|
| 1.5 | She talks over him (the 1.4 s wait never reached Vapi) | Vapi call settings | yes: `startSpeakingPlan` now goes out on the override path, game calls only |
| 1.0 | She mishears him (v1's trading vocabulary boosted in the transcriber) | Vapi call settings | yes: the game call boosts the two names on the call and nothing else |
| 0.5 | She never hangs up; the goodbye trails off | Script + call settings | yes: a fixed two-word sign-off, "Bye for now, Derrick.", is an end phrase |
| 0.5 | The close runs on and preaches | Script | yes: at most three short sentences, no question, then the sign-off |
| 0.25 | The opener reads a note aloud for 10 to 18 s | Script | yes: greeting, one lead-in, the question; yesterday stays as mid-call context |
| 0.25 | Two questions in one breath | Script | yes: one question per turn, no menus |
| 0.25 | Filler ("Got it" x19) and repeats | Script | yes: never open with it; "that's real" and friends once a call |
| 0.25 | Coaching drift on heavy topics | Script | yes: a friend, not a coach; no "what would it look like if" |
| 0.25 | Promises she cannot keep | Script | yes: no remember / note / follow up / call back / try again |
| 0.25 | Talks to voicemail for 100 s; voicemail becomes the answer | Vapi call settings + script | yes: `voicemailDetection` (ends as missed) + a one-line voicemail message; the script says to say only the sign-off to a machine |
| (0) | Idle lines nag | Vapi call settings | yes: hers, two at most, 15 s apart, 45 s to end |
| (0) | 39 unused tools on every turn | Vapi call settings | yes: no tools on game calls |

Not from our side (nothing to change in the repo):
- A reply arrives 1.1 to 1.5 s after he stops, and some turns later, from Deepgram spikes. That is the ElevenLabs plus
  Haiku plus Deepgram pipeline; a faster voice model (`eleven_flash_v2_5`) would shave about 0.3 s at some cost to tone.
- Pronunciation and tone cannot be judged from text. Orbit's ElevenLabs settings (stability 0.5, similarity 0.75, speed
  0.95) are unchanged.
- Recordings cannot be downloaded without authorization, and the in-app replay streams the same URL. Something to check in
  the Vapi dashboard (organization storage or HIPAA setting) and in the app; the fix is not in the call.
- The 2026-12-02 01:01 call died at 3 s with "eleven-labs-voice-not-found" (Orbit's voice had not been added to My
  Voices yet; it has since).

Expected after this pass, once the next real call confirms the settings land: about 8. The last two points are the
reply gap and whatever only a real call can show.

## What changed

- `lib/vapi.ts` (additive): `CallTuning` is now a named, wider type (transcriber, idle lines, silence, end phrases,
  start-speaking wait, voicemail detection and message, no tools). `tuningOverrides()` turns it into assistant fields with
  v1's exact defaults when the tuning is null, and both call paths (inline assistant and `assistantOverrides`) read from
  it. The override path now sends `startSpeakingPlan` when a wait is set. v1 briefing calls build the same payload as before.
- `lib/game/calls.ts`: `gameCallTuning(avatarId, { firstName, avatarName })` returns the whole tuning for a game call;
  `transcriberKeywords()` keeps only names Deepgram accepts (letters and digits).
- `lib/game/prompt.ts`: the shorter opener; "HOW YOU TALK" (two sentences, one question, quote their words, vary reactions,
  no coaching, no promises, voicemail); the close capped at three sentences with the fixed sign-off `Bye for now, {name}.`
  which `GAME_END_CALL_PHRASES` turns into the hang-up; `closingsFromTranscripts` no longer lists the sign-off as a repeat.
- Tests: `lib/game/prompt.test.ts` (opener, rules, sign-off, the tuning, v1 untouched), `lib/game/copyTruth.test.ts` (what
  she says is plain and true).

## To check on the next real call

New Vapi fields can be rejected with a 400 without the test suite noticing; the first call after deploy is the test.

1. **The call connects at all.** If "Call me now" fails with "Could not reach the calling service", the Railway log for
   `[game] Vapi game call failed` names the field Vapi rejected. The candidates are `voicemailDetection: { provider: 'vapi' }`,
   `voicemailMessage`, and `startSpeakingPlan` inside `assistantOverrides`.
2. **She waits.** Say a sentence, pause for a slow count of one, carry on: she should not come in. Vapi's call page should
   show `endpointingLatency` around 1,400 ms, not 100.
3. **Names.** Say a friend's name and "Orbit" in an answer; the transcript on the call page should keep "Orbit" and
   not turn the friend into a Greek letter (only the two names on the call are boosted; other names are plain Deepgram).
4. **The hang-up.** When you are done, she should say two or three sentences, then "Bye for now, Derrick." and the line
   should drop within a second. If the call keeps going after those words, `endCallPhrases` did not reach the call.
5. **Idle.** Stay silent after the question: "Take your time. I'm right here." at about 15 s, "No hurry, Derrick. Still
   here." at about 30 s, and the call ends at about 45 s. No "should I let you go".
6. **Voicemail.** Let a call go to voicemail once: the game should mark it missed within a minute, with at most the one line
   "Hey Derrick, it's Orbit. I'll call again tomorrow." left on the machine.
7. **Her turns.** Count the questions per turn (one) and listen for "Got it" opening a turn (none).
8. **The replay.** Open Call history and play the call. If it sits at 0:00, the recording bucket needs attention in the
   Vapi dashboard.
