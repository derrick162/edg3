# Edg3 Game — MVP spec (built 2026-12-01, branch `game`)

A browser town that changes after a daily one-question phone call. Edge calls, asks one
question, listens for up to three minutes. The answer becomes a small avatar change, a small
town change and an ambient change, waiting in the game whenever the player next opens it.
Play at **`/game`** (requires an Edg3 login).

## 1. Existing voice flow → what the game reuses

| Step | Existing piece | Reused as-is? |
|---|---|---|
| Phone number + outbound dial | `lib/vapi.ts` `initiateCall` (Vapi phone-number id, voice, Deepgram transcriber, quiet hours ≥7 AM, idle/silence plans) | **Yes.** Game passes its prompt as `promptOverride` (same path as journaling) plus a new optional `maxDurationSecondsOverride` (240 s). |
| Scheduling | `lib/scheduler.ts` minute cron + dispatch lock | **Yes.** The tick now also runs `checkAndInitiateGameCalls` (own call time, own once-a-day guard, 5-min grace, no auto retry). |
| Call record | `briefings` row keyed by `vapi_call_id` | **Yes.** Game rows are flagged `is_game=1` (+ `is_open_call=1` so they never count as the morning briefing). |
| Transcription + encrypted storage | Vapi webhook `end-of-call-report` → full-transcript fetch (3 retries) → `encryptField` → `briefings.transcript` | **Yes.** |
| Webhook idempotency | `claimWebhookEvent(callId, type)` + `status !== 'completed'` gate | **Yes**, plus the engine's own anchor (`game_calls.status` flips once; items are `INSERT OR IGNORE`). |
| Missed-call handling | `MISSED_CALL_REASONS` / `<20 s` gate | **Yes**, but game rows take a new branch: mark missed, **no re-dial**, world unchanged. |
| Post-call processing | facts / tasks / open loops / episodes / calendar summary | **Not used.** Game rows return early into `lib/game/engine` — a game answer never feeds the briefing memory. |
| Auth, rate limits, admin auth | `getSession`, `checkRateLimit`, `checkAdminAuth` | **Yes.** |

### Gaps found (and filled here)
1. No way to cap a call at 3 minutes → `maxDurationSecondsOverride` on `initiateCall` (additive).
2. A completed non-briefing call blocks the morning briefing unless `is_open_call=1` → `markGame` sets both flags.
3. The webhook's missed path re-dials via `scheduleBriefingCall` → game rows short-circuit before it.
4. Nothing stored "what to ask tomorrow" → `game_calls.next_question` (encrypted), built from the answer.
5. No analytics table without call content → `game_events` (event + counts only).

Still open (needs a deploy + a real phone): the live-call behaviour of the game prompt (Edge
asking exactly one question, closing at ~3 min) — unit tests cover the prompt text, not Vapi.

## 2. Data model (all additive, `lib/db.ts`)
- `briefings.is_game` (migration) — routes the row to the game engine.
- `game_players` — `user_id` PK, `avatar_id`, `call_time` HH:MM (user's effective timezone), `active`, `last_seen_at`.
- `game_calls` — one per call: `briefing_id` UNIQUE (idempotency anchor), `call_date` (local), `question_id/text`, `trigger` scheduled|manual, `status` calling|answered|missed|failed, `theme_id`, `next_question` (encrypted).
- `game_world_items` — `kind` avatar|town|ambient, `item_id`, `theme_id`, `note` (encrypted echo of the answer, ≤12 words), `applied_at`, `discovered_at`; UNIQUE(user, kind, item).
- `game_events` — pilot analytics. Events: `player_setup`, `call_placed`, `call_answered`, `call_missed`, `call_failed`, `world_update_applied` (+item count), `player_returned` (+pending count), `change_discovered` (+kind), `calls_paused/resumed`. **Never call content.**
- All four tables are in `USER_SCOPED_DELETE_ORDER` (account deletion cascades; drift test passes).

## 3. Content (`lib/game/catalog.ts`)
- 20 avatars from the supplied sheet → `public/game/avatars/a01…a20.webp` (portrait) + `h01…h20.webp` (head crop used as the in-game sprite's head).
- 13 themes: music, cooking, nature, art, writing, movement, reading, people, travel, making, water, play, stars, plus `spark` (fallback). Each theme: 2 avatar accessories, 2 town objects (fixed tiles on the map in `lib/game/town.ts`), 1 ambient (particles + sound bed), 3 follow-up questions. Tier 1 unlocks on the first answer on a theme, tier 2 on the next; an exhausted theme borrows from `spark`.
- Opening question is the one from the brief; the music day-2 follow-up is the brief's "What's a song you wish you could play with someone again?".

## 4. Post-call pipeline (`lib/game/engine.ts`, `lib/game/interpret.ts`)
1. Webhook stores the transcript → `applyGameCallOutcome(briefingId, transcript, completed)`.
2. Player side of the transcript (`User:` lines) → one Haiku call returns `{theme, echo, nextQuestion}` as strict JSON. Any failure (no key, bad JSON, unknown theme, repeated question) falls back to the keyword classifier + curated questions, so a call is never left unprocessed.
3. `chooseDelta(theme, owned)` picks the next unused avatar / town / ambient item; rows are inserted `INSERT OR IGNORE`; the call flips to `answered` with theme + next question. Retried events return `already_processed`.
4. Missed / declined / <10-char answers → `missed`, nothing inserted.

## 5. The game (`app/game`)
- Setup once: choose avatar, call time, phone (if the account has none). `POST /api/game/setup`.
- Town: one 32×22-tile 2D map on `<canvas>` (procedural, pre-rendered base layer at 2×; capped DPR 2 for older phones). Chibi avatar with the portrait head and vector accessories; WASD/arrows + E, or on-screen d-pad + ✦ (touch). Camera follows; painter's-order sprites; ambient particles; night tint for evening ambients.
- Reveal: banner "Something changed since your call", an edge-of-screen ▲ pointing at the nearest undiscovered object, a bobbing `!` over it, "✨ N new" panel listing everything. Interacting opens a card: name, *Because you said: "…"*, flavour text, and a short synthesized loop (WebAudio, no files). `POST /api/game/discover` marks it found.
- Sound: all synthesized (`lib/game/sfx.ts`): footsteps, ambient beds (birds/wind/crickets/rain/waves), 28 object loops, UI blips. Off until the player taps 🔊.
- Panels: calls history + next question + **Call me now** (`POST /api/game/call`, manual trigger for the demo); settings: pause/resume daily calls, change avatar/time.
- Polls state every 30 s while visible, so a reveal lands if the tab is left open.
- Dev only: `POST /api/game/dev/simulate {answer}` fakes a completed call through the real engine (404 in production).

## 5b. Art pack, voice and chat (added later on 2026-12-01)
- **Art:** `lib/game/art.ts` maps Derrick's plaza pack (`public/game/art`) onto the V1 map: terrain textures per tile, 7 buildings (home/café/workshop cycle; index 2 = the workshop at the top-right), fountain, border/interior trees, decor list (lamps with glow, benches, planters, signpost, bollards, railings, puddle decals). Solid decor joins the collision map; a test keeps decor off paths, object tiles and the spawn. The record player sits beside the workshop, which gets window glow + an entrance light pool once a music item exists.
- **Voice:** game calls pass `callTuning` to `initiateCall` = the Edg3 AI project-call voice (ElevenLabs Edge, `VOICES_11LABS.daniel`) + `startSpeakingPlan.waitSeconds 1.4`. Briefing calls are untouched.
- **Script:** `buildGameSystemPrompt` now: headline question → 2–3 specific follow-ups built from details the player said (never "say more") → brief small talk allowed → mysterious close ("I learned a bit more about you today, and I have a feeling {avatar} might be getting a few more keys"), never naming the change.
- **Chat:** `game_messages` (role player|avatar|system, kind chat|call_summary|call_event, encrypted text). `POST /api/game/chat` saves the player's line and asks Haiku to answer as the avatar (persona + world description + last 16 turns; never transcripts; never reveals unfound items). The engine posts the avatar's after-call note (the interpreter's `summary`, mysterious) and a system note for missed calls; placing a call posts "Edge is calling with today's question". UI: desktop right panel (340px), phone full-screen via 💬; "Call me now" + next call time in the header.

## 5c. Full-body avatar sprites (2026-12-01, pack of 20)
- `public/game/avatars/body/<name>.png`: one 256×256 standing frame per character. `lib/game/avatarSprite.ts` maps roster ids to files **by design** (a01 Vinyl → `vinyl.png`, a03 Kitsune → `kiln.png`, a05 Comet → `glide.png`, a06 Bloom → `aster.png`, a07 Lumen → `folio.png`, a08 Echo → `decibel.png`, a10 Tide → `current.png`, a11 Melody → `marquee.png`, a12 Biscuit → `moonbun.png`, a13 Nova → `solstice.png`, a14 Hopper → `tag.png`, a15 Summit → `drift.png`, a17 Spark → `voltage.png`, a19 Breeze → `kite.png`, a20 Boulder → `cairn.png`; the rest share their name). Never by array position; a test checks every id resolves to a distinct existing 256×256 file.
- The canvas draws the sprite from its foot anchor (128, 248 source px) at the player's existing world position at one common scale (0.25 → 64 px frame, ≈1.7 tiles tall, calibrated on Vinyl). Collision, camera, painter's sort and interactions are unchanged (all keyed off the same ground point). Walking = small bob + lean on the single frame; facing flips it. Portraits stay in the HUD and picker.
- Accessory overlays are gone from the in-world sprite. `AVATAR_VARIANT_FILES` (`avatarId:accessoryItemId` → file) is the hook for fitted scarf/headphone variants; until one exists the base sprite stays and the earned item shows in the reveal card ("New for Vinyl … Vinyl keeps it close") and as a tappable icon beside the avatar's name in the top bar.

## 5d. The 3D town (2026-12-01, Three.js)
- **Renderer:** `/game` now renders the plaza in 3D by default (`app/game/Town3D.tsx`, Three.js 0.180). The 2D canvas stays as the fallback: `?renderer=2d`, or automatically when the device has no WebGL. Both renderers share the same props contract, state, API calls and tile rules.
- **Layout = the 2D map.** `lib/game/layout3d.ts` (pure, tested) derives every 3D position from the 32×22 tile map: the fountain on the F block, the cross walkway on `=`, the plaza on `P`, the 7 house footprints (home / café / workshop cycle; index 2 = the workshop, index 0 = the player's home), lamps, benches, planters, bollards, railings and trees from the decor list. Collision uses the same `walkable()` the pathfinder uses, so "Take me there" can never walk into something the player can't.
- **Materials** (`app/game/three/town.ts`): damp graphite paving (pack `path.png` as map, low roughness), plaza stone, painted teal metal roofs (hip on homes, dark teal on cafés, low shed roof on the workshop), brushed brass trim/lamps/railings, warm emissive windows + point lights, cyan basin water with an animated map and a spray particle system. The workshop's windows, strip window and door light ramp from dark to lit when `workshopActive` (a music town object exists).
- **Vinyl** (`app/game/three/vinyl.ts`): a rigged character, bones hips→spine→chest→neck→head, shoulders→arms, thighs→shins→feet, body parts parented to the bones, distinct materials for jacket (teal), gold trim, shirt, pants, boots, skin, hair. Three clips authored on the bones: `idle`, `walk` (0.8 s), `sit` (bench pose). Headphones are a separate group on the **neck** bone, shown when `av_headphones` is equipped. `loadVinylRig()` prefers `public/game/models/vinyl.glb` (clips named idle/walk/sit, a node named *headphone*) when an artist delivers one; the procedural rig is the fallback. Other avatars appear as their full-body sprite billboard until they get a model.
- **Cameras:** raised follow camera, fixed north-facing yaw (W = north so the cross walkway reads; 60° FOV in portrait). Reveal: when a card opens the camera eases (0.8 s smoothstep) to an authored waist-up shot, placed on the far side of the nearest landmark so the lit workshop (when ≤7 tiles away) or the fountain sits behind him; Vinyl turns to face the shot. Movement sub-steps on real elapsed time so a throttled tab or a slow phone covers the same ground.
- **Message view** (`app/game/MessagePanel.tsx`): translucent slate-blue panel over the live town. Opens from the ✉ button or automatically when a load brings new pending changes (the post-call reveal). Desktop: docked beside the character (the renderer projects the head position each frame). Phone: bottom sheet. Copy is non-private (kinds + location only, e.g. "something new showed up near the workshop"; never the call echo) with ONE action: **Take me there** (auto-walk along a BFS path to the tile beside the object, cancelled by any input), **Show me** (opens the reveal) or **Call me now** when nothing is pending.
- **Objects** (`app/game/three/objects.ts`): the record player is real geometry (cabinet, brass legs, platter that spins while its card is open, tonearm, brass horn, floating ♪). The other 27 catalog objects reuse the existing 2D procedural art rendered to a texture and shown as a billboard on a stone plinth, with the same "!" badge / ground ring cues.
- **Benches:** walk up to a fountain bench and press E / ✦ to sit (sit clip); any movement stands up.
- **Demo loop (verified locally, desktop 1200×800 + phone 375×812):** before the call the workshop is dark and Vinyl wears the base outfit → `POST /api/game/dev/simulate` with a music answer (`{reset:true}` wipes the tester's world first) → reload: Vinyl has headphones, notes drift, the workshop lights up, the message panel opens → Take me there → he walks to the record player → E → reveal shot + card → saved via the existing discover flow (count drops, badge gone after reload).

## 5e. 3D starter pack (2026-12-01, `public/game/models`)
- **Loader:** `app/game/three/assets.ts` (`loadGlb` cached per URL, `cloneGlb` with per-instance materials, `meshesWithMaterial`, `nodeByName`). A missing or failed file resolves to null and the procedural placeholder simply stays, so the plaza never goes blank.
- **Workshop** `workshop.glb` (front faces +Z = the group's door side) scaled 0.72 onto the 3×3 footprint; the procedural shell is removed when it loads, the point lights, door interaction point (`doorOf`) and tile collisions are untouched. Its `WorkshopWindow` material instances ramp from dark to amber (color + emissive) with the existing `workshopActive` flag, on real elapsed time, next to the door and window lights.
- **Fountain** `fountain.glb` at the same centre, scale 1; `WaterBasin` / `WaterLowerTier` / `WaterUpperTier` take the renderer's animated cyan water material (UV offset shimmer) and the spray particles now start from the top tier (y 1.8). The basin lamps stay.
- **Record player** `record-player.glb` replaces the procedural prop at the same tile; `Platter` + `RecordLabel` are re-parented under a pivot at their common centre and spin while the card is open; the floating ♪, "!" badge, ground ring, near prompt and `discover` save are unchanged.
- **Headphones** `headphones.glb` are fitted to Vinyl's **neck bone** (scale 1.55, tilted back so the band sits behind the neck and the cups rest at the collarbones); they move with him and show once `av_headphones` is equipped. Checked from the front (reveal shot and walking toward the camera); the procedural pair remains the fallback until the file loads.
- **Textures:** the pack's four terrain PNGs are byte-identical to `public/game/art/terrain` already used as the ground maps (verified by md5), so nothing changed there.
- **Metals:** a dim `RoomEnvironment` PMREM (`scene.environmentIntensity 0.16`) was added so the pack's brushed brass and teal enamel reflect instead of rendering black; blue hour still leads.
- **Vinyl** stays the procedural rig this pass; `references/vinyl-turnaround.png` is the brief for the future `vinyl.glb`, which `loadVinylRig` already prefers when present.

## 5f. Rigged Vinyl + reveal polish (2026-12-01, `public/game/models/vinyl.glb`)
- `loadVinylRig` now binds the artist GLB: skinned mesh "Vinyl Body" (origin at the feet, +z front, 1.88 tall), skin of 14 joints, clips **Idle** (2 s) and **Walk** (1 s) crossfaded by the existing movement state. No sit clip in this file, so the bench prompt hides when the rig can't sit (`canSit`). The procedural rig remains the fallback and still carries its own sit pose.
- The GLB has no headphones, so the pack's `headphones.glb` is fitted to the **chest** bone (offset to the neck, scale 1.75, tilted so the band sits behind the neck); they ride with the torso and toggle with `av_headphones`. Checked front, side (walking) and back.
- Reveal: camera lowered to a waist-up shot (height-relative: eye line ≈ 0.7·H, look at the sternum, 1.35 units out, workshop or fountain behind him). During the reveal the desktop chat rail collapses (`.game-chat-desktop.collapsed`, width → 0), ambient particles drop to 22% and use soft round sprites (the fountain spray too), and the card is one translucent slate-blue `RevealPanel` docked beside him (flips to the left when there is no room; bottom sheet on phones).
- Dev: `?fixeddt=0.1` steps the simulation a fixed amount per frame so clips can be captured frame by frame in a throttled tab; `window.__town.debug()` exposes the unlock ramp.

## 5g. Workshop realism pack (2026-12-01, fountain → workshop route)
- **Workshop:** `workshop-detail.glb` (mapped graphite masonry, roof seams, sill + doorway detail) replaces `workshop.glb` at the same position/scale (0.72) with the same door anchor, collisions and `WorkshopWindow` unlock ramp; `workshop.glb` is the fallback if the detail file fails. The file's "Standing roof seams" strip extrudes ~4 m past the facade, so that one node is dropped when its bounds exceed the footprint.
- **Foliage:** `tree-green.glb` / `tree-gold.glb` replace the cone/sphere trees (border hedge: every other hedge spot at 0.55–0.75 scale with jitter; gold trees on the interior tree tiles and the decor spots). `shrub.glb` / `ornamental-grass.glb` cluster on grass tiles that touch the route (path edges, plaza edge, both sides of the workshop door), hugging the tile edge that faces the path; placement is deterministic (`hash01`), decorative only, never on a walkable tile the route needs. Each model is flattened to one mesh per material (`flattenByMaterial`), leaves are double-sided alpha-test cutouts, instances share geometry/material. Procedural trees stay until the files load.
- **Paving:** the plaza uses `graphite-paving-{basecolor,normal,roughness}.png` (sRGB base; linear data maps; normalScale 0.45; one texture per tile).
- **CSP:** `connect-src` now allows `blob:` (GLTFLoader hands embedded textures to the browser as blob URLs; without it every textured GLB loads untextured).
- **Reveal:** camera near eye level (0.84·H) looking at the sternum, 1.5 units out, workshop behind him. On the unlock, besides the window emissive ramp, a spot from the facade and a soft amber ground decal at the threshold ramp in so the window light reads on the stone.
- Textures `grass/path/water.png` in this pack are identical to the ones already used. `fountain`, `record-player`, `headphones` unchanged from the starter pack.

## 5h. Vinyl character builder (dev tool, 2026-12-01)
- `app/game/three/vinylBuilder.ts` builds Vinyl in code from the turnaround: a hand-painted 2048² atlas (face with eyes/brows/smile/goatee, curly hair, teal satin bomber with gold dragon embroidery on sleeves and back, rib-knit collar/cuffs/hem with gold stripe, gold zipper, black tee with the record patch, charcoal cargo pants with orange zipper pulls, black-and-gold high-tops on a cream sole), parametric body parts merged into one `SkinnedMesh` with blended bone weights at every joint, a 17-bone humanoid rig, and in-place **Idle** (2.8 s) and **Walk** (1 s) clips. Three materials: skin/hair, teal satin, charcoal twill.
- `/game/dev/vinyl` (dev only) previews it, exports `vinyl-v2.glb` with GLTFExporter to `public/game/dev-out/` through `POST /api/game/dev/asset` (dev only, flat safe filenames, gitignored folder), reloads the exported file into the viewer, and renders front/profile/back, a waist-up close-up and 16 walk frames (stitched with ffmpeg). The game loads it through the existing `loadVinylRig` path once it is copied to `public/game/models/vinyl.glb`.
- **Swapped in (Derrick's go-ahead, 2026-12-01):** `public/game/models/vinyl.glb` is now the builder's export (3.4 MB; Derrick's earlier file is kept at `public/game/dev-out/vinyl-derrick-backup.glb`, untracked). `loadVinylRig` fits the pack headphones relative to the rig's height (neck base ≈ 0.81·H above the chest bone, scale 1.4) so they rest around the collar on this rig. Verified in game: walk cycle, turn, back view, eye-level reveal; a dev capture hook (`window.__view.render()`) renders a frame on demand for frame-exact captures.

## 5i. Call-flow + UI fixes from the first real calls (2026-12-01)
- **"Calling…" sticking:** `inFlightCall` window 15 → 6 min (a game call is capped at 4); the page polls every 5 s while a call is in flight (30 s otherwise) and refreshes at once on `visibilitychange`/`focus`, so the button flips back without a manual reload.
- **No body-attached items for now:** `AVATAR_ITEMS_ENABLED = false` in `lib/game/engine.ts` → `chooseDelta` returns `avatar: null`; only town objects and ambient effects are added. Existing avatar items stay in the inventory.
- **Same topic twice → offer a change:** `nextQuestionFor` returns `sameTopicStreak`, `themeId` and `altText` (a not-yet-asked question from the generic pool or another theme, never the opening question). After `SAME_TOPIC_OFFER_AFTER` (2) calls on one theme the opener is "We've been on music the last couple of calls. Want to keep going with that, or try something new today?"; the prompt's CHANGING THE SUBJECT rule switches to `altText` whenever the player wants something else and forbids going back to an earlier question.
- **"!" bubble:** the 3D renderer now refreshes each item's state on every frame, so the badge and ring vanish once an item has been viewed.
- **Chat text:** em/en dashes from the model become ", " (the previous replacement dropped the space); the avatar prompt asks for natural phrasing ("take a walk down it"), not "walk it".
- **Character builder v3** (`vinylBuilder3.ts`): the turnaround sheet is cut into front/side/back views (`public/game/dev-out/ref-*.png`, edge-extended), the body is shaped to measured silhouettes (torso rings, puffy A-pose sleeves), curls are clumps over the scalp, and every triangle samples the view matching its normal. Exported as `vinyl-v2.glb` + renders for approval; **not swapped in** until Derrick approves the side-by-side.

## 5j. Plaza prop pack (2026-12-01)
Derrick's `plaza-bench.glb`, `plaza-fountain.glb`, `plaza-lamppost.glb` (`public/game/models`) replace the procedural bench, fountain and lamp shells at the same positions and scale (0.85 for lamps/benches; collisions, interactions and the bench "sit" prompt unchanged). Fountain: the pack's static water gets the scrolling water material; its `Rim cascades` meshes get a scrolling highlight texture so the water reads as falling; the old spray plume is hidden and replaced by 7 soft expanding ripples on the lower basin (GLTFLoader renames nodes with spaces to underscores: `Lower_basin`). Lamps: diffuser emissive amber, point light at the lantern's height, plus an additive soft amber pool decal on the paving under every lantern. Starter-pack fountain and procedural shells stay as fallbacks if a file fails to load. Verified desktop + phone (`public/game/dev-out/props-before-after.jpg`).

## 6. Analytics
`GET /api/game/metrics?days=30` (admin auth): players, calls placed/answered/missed/failed, world updates applied, return visits (and how many players came back to something new), changes discovered.

## 7. Go-live checklist
1. Merge `game` → `master`, deploy (Railway). No new Vapi dashboard tools — the game call uses `promptOverride` only.
2. Tester logs in, opens `/game`, picks an avatar + time (phone must be on the account).
3. Demo path: Settings → Calls → **Call me now** (manual) → answer → reopen `/game` → find the change. Repeat next day (or Call me now again) for the second change.
4. `AUTO_CALLS_PAUSED=1` (the briefing kill switch) does **not** gate game calls; players opt in per-player and can pause in the game. Quiet hours (no calls before 7 AM local) still apply.
5. Test the reveal on an older Android phone early: `/game` at the deployed URL; sound needs one tap on 🔊.

## 7b. Design backlog (Derrick, 2026-12-01 — discuss before building)
- **Momentum, not energy decay (agreed direction):** a bar that only rewards. Calls, walking around, interacting with objects and chat activity all raise it. Low momentum = the town settles into cozy twilight / gentle rain (never a red warning, never guilt); high momentum = golden-hour light, fireflies, bustle. "Overcharge" perks later (faster build animations, a travelling merchant, bonus skill XP).
- **Gratitude fountain:** when a call mentions thanking someone or appreciating a moment, a glowing gratitude coin or floating lantern spawns at the fountain (personal; shared version later).
- **Life-experience skill trees:** the call interpreter quietly tags themes into soft skills (Resilience, Clarity, Curiosity, Empathy…); levelling a skill unlocks a town district. Needs a discussion before rollout.
- **Avatar chat with a distinct job:** "mirror and coach": the avatar remembers call content and names patterns the player misses ("you sounded more energized about the design project than the finance roles"); **micro-quests** around town: it points at objects from past calls and proposes a 3-minute action beside them.

## 8. Not in the MVP
Multiplayer / friends, tap-to-move pathfinding, sprite art, sharing, Vapi tools being hidden on game calls (the calendar tools are still attached; the prompt forbids using them).
