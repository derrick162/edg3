# Zone3 — session handoff (read this first in a new session)

You are joining Derrick's Zone3 work mid-stream. Derrick is a non-technical founder and CEO (he/him). Explain things plainly, in business terms, no jargon. He gives direction in short messages; ship small, verify in the browser, deploy, report in plain words. He dislikes em dashes in copy. Never ask him to paste API keys into chat: keys go into `.env.local` locally and into Railway's Variables tab.

## What Zone3 is
A browser town (`/game` in this repo) that changes after a short daily phone call with the player's **companion** (never "avatar" in player-facing copy; code ids are still `avatarId`). Live at `https://www.edg3.ai/game` → served by the Railway service `edg3` (this repo, branch `master`, auto-deploys on push). The bare domain `edg3.ai` is unverified and fails; always use `www`.

The repo is otherwise the frozen Edg3 v1 product (the daily-briefing assistant); do not touch the briefing/calendar code. Zone3 lives in `lib/game/**`, `app/game/**`, `app/api/game/**`, `public/game/**`, with additive touches to `lib/db.ts`, `lib/vapi.ts`, `lib/scheduler.ts` and the Vapi webhook. Everything is free; no paywall ever.

## Read these for the real state
- `specs/edg3-game.md` — the full spec; §5 is a dated changelog of every shipped slice (§5a → §5ad), §7b is the design backlog Derrick has approved for later.
- `ROADMAP.md` → Changelog (top entries) — one line per shipped batch with the spec section.
- `lib/game/catalog.ts` (20 companions with age + traits), `lib/game/onboarding.ts` (goal catalog, 7 categories), `lib/game/reflections.ts` (54 guided calls), `lib/game/milestones.ts` (first-month path), `lib/game/harbour.ts` (first visitable town), `lib/game/daylight.ts` (time of day from the device clock).

## How things work (short)
- **Calls**: Vapi dials the player; `lib/game/calls.ts` builds the prompt (`lib/game/prompt.ts`) in the companion's voice (`COMPANION_VOICES`: Vinyl a01 and Orbit a04 have their own ElevenLabs voices; others borrow Vinyl's). The webhook stores the transcript; `lib/game/engine.ts` turns an answered call into a town change and completes Home goals.
- **Home** (🏠): 3D living room (`app/game/HomeScene.tsx`) with the companion seated, daily goals with ⚡ energy, an Activities section (Reflections, Photo album, Calls with transcripts + audio, Storage), the companion card (tap the header), and a memory wall (first photos + mementos from calls).
- **Milestones** (🗺️ beside Home): open by day or by spending ⚡. "Visit another town" takes you to the Harbour, where three companions live and you can knock on doors.
- **Characters**: Vinyl and Orbit are code-built GLBs (`app/game/three/vinylBuilder3.ts`, `orbitBuilder.ts`, shared kit `avatarKit.ts`). Derrick has judged them distorted up close; the agreed fix is a generated 3D body per companion from his image-to-3D tool, rigged, dropped in via `loadAvatarRig()`. Waiting on him for Orbit's model.
- **Art**: Derrick generates prop packs (GLB) and sprites; they replace procedural placeholders (see `app/game/three/town.ts`, `assets.ts`). Pasted images may already carry transparency: check the file's alpha before keying a background.

## Gates before every push
```
npx tsc --noEmit -p .
npx vitest run lib/game
npx next build
```
Then `git push origin master` and poll Railway: `railway deployment list --service edg3 --json` until the pushed commit shows `SUCCESS`. One known red test elsewhere (`lib/briefing.test.ts` "last I heard") predates Zone3; ignore it. After a deploy that touches `/game`, load the live 3D page signed in; `next build` cannot catch a crash in the 3D code (the dev-only `window.__view` hook took production down once).

## Local dev
- `npm run dev -- -p 3001`. Test account in `data/dev-game-tester.txt` (gitignored). `.env.local` has a REAL Vapi key: never press "Call me now" locally.
- Dev URL params on `/game`: `?hour=14` (time of day), `?spawn=x,z`, `?fixeddt=0.05` (frame-stepped), `?visit=harbour`, `?critters=1`, `?homeao=1|0`. `POST /api/game/dev/simulate` fakes a call; `window.__view.render()` / `window.__home.render()` capture frames; `POST /api/game/dev/asset?name=` saves a file to `public/game/dev-out/` (gitignored, 10 MiB cap).
- Dev character builder: `/game/dev/vinyl?avatar=orbit` with an "Approval sheet" button.

## Things only Derrick can do (do not work around them)
- `ELEVENLABS_API_KEY` on the `edg3` Railway service. As of 2026-12-02 it holds the ElevenLabs key **ID** (64 hex chars) and ElevenLabs answers 400 `api_key_id_used_as_api_key`; the real key starts with `sk_` and is only shown in the popup when a key is created. Until the real key is in, every companion voice (reflections, garden note) is silent by design: there is no device-voice fallback. Check with `railway logs --service edg3 | grep elevenlabs`.
- `OPENAI_API_KEY` on `edg3` (generated item art and the photo-to-town-item pipeline stay off until then).
- The six animal PNGs (rabbit, chickadee, squirrel, chipmunk, robin, bunny) go to `public/game/art/animals/<id>.png`; `app/game/three/critters.ts` is wired by day (2/5/8/12/15/20) and simply omits a missing file.
- New ElevenLabs voices must be added to his account's My Voices.
- A generated 3D body for Orbit (then the rest of the roster).
- A furniture pack (GLB) if the living room is to look real.

## Latest state (2026-12-02, end of the desktop session)
Shipped today, all on `master` and deployed (spec §5z to §5ad): storage with item pictures and Look walks back to the item; conversational reflections with a per-item reply button; the garden (plant once, grows a frame a day for 10 days, test clock `GET /api/game/garden?now=`); wall/water placement classes (hoop on a house wall as real geometry, rowboat on the pond); today's item never goes to storage; Home furniture rebuild; coastal village pass (ground atlas, limestone/timber house kit, plaza props retinted to Derrick's prop sheet); overhead cleanup; fountain water pale aqua; pond rebuilt as a rounded sheet with an earth bank; empty garden is a timber raised bed; garden frame and gratitude tree pivot on their base and lean to the camera; browser cache headers for `/game/art|avatars|models`; **jump** on Space or right mouse button (`JUMP_KEYS` in `lib/game/input.ts`).

Rules learned the hard way (keep them):
- The lawn plane sits at y -0.01: nothing sunk below it is visible. Any flat 2D sprite standing in the 3D town must pivot on its bottom edge and `lookAt` the camera each frame (`town.update(..., cameraPos)`), or it floats and goes thin from above. Crossed planes and canopy discs looked worse.
- Never add big ground discs (mounds, earth patches): the overhead camera reads them as circles.
- A ShapeGeometry laid on the ground needs points as (x, -z) with `rotateX(-Math.PI / 2)`, or its normal faces down and it is culled.
- Images Derrick pastes mid-task do not arrive as files; his sheets usually sit in his Downloads folder (desktop only). In a cloud or mobile session ask him to commit the files or attach them at the start of a message.
- Water Derrick approved: pale translucent aqua (fountain `0xaadfe3`, opacity 0.72), never dark or metallic (reads black at dusk).

Known limits he has accepted for now: companions distort up close (needs generated 3D bodies); the gratitude tree is a cutout (needs a 3D tree); the living room is hand-built geometry (needs furniture GLBs); the cobble plaza shows mirror-tile seams.

## Working from a cloud or mobile session
A cloud session has the repo but not Derrick's machine: no Railway CLI login, no Downloads folder, no local `.env.local`, no browser pane. Work on a branch, run the three gates, open a PR; Derrick merges it on GitHub from his phone and Railway deploys `master` on its own. Do not try to deploy any other way. Verify 3D changes by reasoning plus `next build`, and say plainly what could not be checked in a browser. Never commit secrets; keys go only in Railway Variables.
