# Zone 3 icon audit (3 December 2026)

What this is: a walk through every screen the room version of Zone 3 shows today, listing each icon a player
sees, where it comes from in the code, how big it really is, and what to do with it. Six Goals icons from
Derrick's brushed silver and copper sheet are already live (commit 733e0d8). Everything else is unchanged;
this is a report, and Derrick will supply the artwork.

How the screens were checked: the dev server at localhost:3001, signed in as the local test player, phone
size (375 x 812), dark theme. Captures live in `design/icons/audit/` (committed, small) and in
`public/game/dev-out/` (not committed).

## The house style

- Set: brushed silver bodies, muted copper accents, soft 3D shading, no outlines, transparent background.
- Export: 96 x 96 PNG, longest side 88 px, shown at 24 px in list rows. Top-bar buttons need the same
  icons at 20 px; big cards need 56 px. One 96 px file covers 20 to 32 px; make a 128 px file for 56 px.
- Backgrounds the icons sit on: top bar glass `rgba(12,14,24,0.72)`, the sheet `rgba(17,17,24,0.82)`,
  list cards `#111118`, primary buttons an indigo gradient (`#6366f1`), the letter paper `#f6efe2`.
- Amber glow (`#f2a52b`) is reserved for energy and anything "new": the bolt, the gift, a new letter.

## Screens, as they are today

| Screen | Capture |
| --- | --- |
| The room, top bar, delivery card, Goals tab (five new icons in place) | `icon-audit-room-top.jpg`, `goal-icons-mobile-goals.jpg` |
| A goal ticked off | `icon-audit-goal-done.jpg` |
| All goals (notebook icon in the heading, category chips) | `goal-icons-mobile-all-goals.jpg` |
| Reflections tab | `icon-audit-reflections.jpg` |
| Energy panel | `icon-audit-energy.jpg` |
| Calls menu and call history | `icon-audit-top-bar-calls-menu.jpg`, `icon-audit-call-history.jpg` |
| Chat | `icon-audit-chat.jpg` |
| Settings | `icon-audit-settings.jpg` |
| Delivery card (welcome gift) | `icon-audit-gift-card.jpg` |
| Companion card (About Orbit) | `icon-audit-companion-card.jpg` |
| Photo capture and photo album | `icon-audit-photo-modal.jpg`, `icon-audit-photo-album.jpg` |
| At the window | `icon-audit-window-view.jpg` |
| Welcome questions | `icon-audit-onboarding.jpg` |
| The six new icons on dark, at 96 px and 24 px | `goal-icons-contact.png` |

Not reachable from the room today, but still in the code: Milestones (`MilestonesPanel.tsx`), the mailbox
and friend invites (`DoorPanel.tsx`), Your storage, the gratitude tree and the What changed panel. They only
open in town mode (`NEXT_PUBLIC_ZONE3_TOWN=1`). Their icons are listed at the end so nothing is lost, but
they are not in the "next icons" list.

## The table

One row per unique icon. "Size" is the rendered size on a phone; "bg" is what it sits on. Action is one of:
**custom** (new artwork), **reuse** (one of the six Goals icons, or a custom icon from another row),
**keep** (stay as it is).

| # | Proposed asset | Represents | Where it appears (screen, state) | Today: glyph, file | Size, bg | Action | Motif for a custom icon |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `energy-bolt` | Energy, the one currency | Top bar pill (always); every goal row "+1 ⚡"; Done rows; welcome card; energy panel title, three tiles and ledger amounts; companion card stat; reflections rows; toasts after a call or goal | ⚡ as text, coloured `#fbbf24` in the bar; `Room.tsx` line 97, `HomePanel.tsx` lines 191, 212, 235, 258, `page.tsx` 767 to 791, `ReflectionsPanel.tsx` 58 | 14 px in the bar pill, 12 px in row meta, 22 to 40 px in the panel and after-call count; glass and card bg | **custom** | A short, thick lightning bolt in brushed silver with a copper core and a restrained amber glow at the tip. The only icon in the set allowed to glow. Make 96 px and a 128 px version for the after-call count. |
| 2 | `calls` | Calls with the companion | Top bar phone button (always); "Call me now" in the phone menu and in Chat; call history title; answered call rows; "Take Orbit's call" goal; the "calls you once a day" line in onboarding | 📞, `Room.tsx` 101 and 106, `CallsPanel.tsx` 61 and 68, `ChatPanel.tsx` 94, `onboarding.ts` 139 | 17 px in a 40 px glass button; 14 px in buttons; 20 px in rows | **custom** | A classic handset, silver body, copper earpiece and mouthpiece, tilted a little as if just picked up. Must read at 17 px, so no cord. |
| 3 | `chat` | Messages with the companion | Top bar chat button (always) | 💬, `Room.tsx` 112 | 17 px in a 40 px glass button | **custom** | A single rounded speech bubble in silver with one small copper dot inside. |
| 4 | `sound-on`, `sound-off` | Room music and the companion's voice on or off | Top bar sound button (two states) | 🔊 / 🔇, `Room.tsx` 113 | 17 px in a 40 px glass button | **custom** (pair) | A small silver speaker cone; "on" has two copper sound arcs, "off" has one copper diagonal bar. Same silhouette so the button does not jump. |
| 5 | `settings` | Settings | Top bar gear (always) | ⚙️, `Room.tsx` 114 | 17 px in a 40 px glass button | **keep** for now | Familiar control. If the other three bar buttons go silver, a plain silver gear with a copper centre keeps the row even; low priority. |
| 6 | `call-history` | Past calls | Phone menu "Call history" | 🕘, `Room.tsx` 108 | 14 px in a secondary button | **custom** | A small clock face in silver with copper hands, one hand pointing back. Not the hourglass: that now means a focus block. |
| 7 | `gift` | Something arrived (the welcome gift, a delivery) | Delivery card above the sheet; the gift card when opened | 🎁, `Room.tsx` 126; the opened card uses `ItemIcon` in `page.tsx` 869 (art if the item has it, otherwise an emoji) | 22 px on the glass delivery card; 56 px on the opened card | **custom** | The open storage box from the Goals set, closed, with a copper ribbon and a faint amber glow under the lid. Keeps the two boxes in one family. Export 128 px as well for the card. |
| 8 | `new-from-call` | Something new after a call | Delivery card when it is not a gift ("Something new from your call") | ✨, `Room.tsx` 126 | 22 px on glass | **custom** | A four-point spark in silver with a copper centre and the amber glow. Reads as "new" without being a star rating. |
| 9 | `window-sea` | Look outside the window | Button above the sheet, room view | 🌅, `Room.tsx` 136 | 14 px in a glass pill button | **custom** | A tall window frame in silver, two panes, a copper sun sitting on a flat horizon line. The door-with-sunrise icon is close, but that one means "step outside"; the window should have no door leaf. |
| 10 | `armchair` | Back to the chair | Same button, window view | 🛋️, `Room.tsx` 136 | 14 px in a glass pill button | **custom** | A side view of Orbit's armchair in silver with a copper cushion. One simple silhouette. |
| 11 | `goal-all` | Goals (the tab), the All goals list | Goals tab pill (always); All goals heading and button | 🏠 on the tab, `Room.tsx` 144; the notebook already shows on the heading and button, `HomePanel.tsx` 175 and 266 | 15 px on the tab; 24 px on the heading and button | **reuse** the notebook with a checkmark on the tab too | Already made. The house emoji on the tab is left over from the town. |
| 12 | `microphone` | Reflections, the companion's voice | Reflections tab pill (always); "Try a reflection" on the welcome card; "Orbit's own voice" row on the companion card | 🎙️, `Room.tsx` 144, `HomePanel.tsx` 169 and 222 | 15 px on the tab; 13 px in a button; 13 px in a row | **custom** | A studio microphone on a short stand, silver grille, copper band. Upright so it reads at 15 px. |
| 13 | `check-done` | A goal or reflection done today | Done goal rows; done reflection rows; opened milestones | ✓ in a 36 px indigo circle (`#6366f1`), `HomePanel.tsx` 243, `ReflectionsPanel.tsx` 60 | 36 px disc on card bg | **custom** | A silver disc with the same copper checkmark as the notebook icon. The indigo disc is the only strong colour on the Goals list and it is not a brand colour. |
| 14 | `goal-focus` | One 25-minute focus block | Goals list, All goals, Up for one more | Live: `public/game/art/icons/goal-focus.png` via `GoalIcon.tsx` | 24 px in a 32 px slot | done | |
| 15 | `goal-grateful` | Name three things you're grateful for | Same | Live, `goal-grateful.png` | 24 px | done | |
| 16 | `goal-step-out` | Step outside once | Same | Live, `goal-step-out.png` | 24 px | done | |
| 17 | `goal-squats` | 5 squats | Same | Live, `goal-squats.png` | 24 px | done | |
| 18 | `goal-put-away` | Put away one thing that is out of place | Same | Live, `goal-put-away.png` | 24 px | done | |
| 19 | `goal-call` | Take Orbit's call (first goal on every new list) | Goals list, All goals | 📞, `onboarding.ts` 139 | 24 px | **reuse** `calls` | |
| 20 | `goal-walk` | Take a walk (every new list) | Goals list, All goals | 🚶, `onboarding.ts` 166 | 24 px | **custom** | A walking figure in the same style as the squat figure, mid stride, copper shorts. |
| 21 | `goal-teeth` | Brush my teeth (default fill) | Goals list, All goals | 🪥, `onboarding.ts` 144 | 24 px | **custom** | A toothbrush, silver handle, copper bristles. |
| 22 | `goal-water` | Drink a glass of water (default fill) | Goals list, All goals | 💧, `onboarding.ts` 142 | 24 px | **custom** | A short tumbler, silver glass, copper water line. Not a drop: drops will be wanted for other things. |
| 23 | `goal-breaths` | Take 3 deep breaths (default fill) | Goals list, All goals | 🍃, `onboarding.ts` 150 | 24 px | **custom** | Three soft copper wind lines over a small silver leaf outline. The gratitude leaf is already taken, so this one must not be a solid leaf. |
| 24 | `goal-photo` | Take one photo of your day (default fill) | Goals list, All goals | 📷, `onboarding.ts` 154 | 24 px | **reuse** `camera` (row 33) | |
| 25 | `goal-happy` | Do one thing that makes me happy (default fill) | Goals list, All goals | 😊, `onboarding.ts` 220 | 24 px | **custom** | A small silver sun with a copper smile curve under it. No face. |
| 26 | `goal-outside` | Step outside for five minutes, photo the sky (default fill) | Goals list, All goals | 🌤️, `onboarding.ts` 187 | 24 px | **custom** | A copper sun half behind a silver cloud. |
| 27 | `goal-sunlight` | Get five minutes of sunlight (default fill) | Goals list, All goals | ☀️, `onboarding.ts` 188 | 24 px | **custom** | A copper sun with short silver rays. Pairs with the door-sunrise sun. |
| 28 | `goal-one-line` | Write one line about today (default fill) | Goals list, All goals | ✍️, `onboarding.ts` 196 | 24 px | **custom** | A silver pen nib over one short copper line. |
| 29 | `goal-bed` | Make my bed (default fill) | Goals list, All goals | 🛏️, `onboarding.ts` 198 | 24 px | **custom** | A side view of a bed, silver frame, copper blanket. |
| 30 | the other 60 catalog goals | Everything else in All goals | All goals list only, by category | Emoji per goal, `onboarding.ts` 139 to 221 | 24 px | **keep** for now | A later batch, one category at a time. Keep the `GoalIcon` id map, add a file per goal id. |
| 31 | `cat-easy`, `cat-sleep`, `cat-move`, `cat-loved`, `cat-presence`, `cat-tidy`, `cat-mind`, `cat-suggested` | Goal categories | All goals chips | 🐣 🌙 🏃 💛 🍃 🧹 🧠 💡, `onboarding.ts` 131 and `HomePanel.tsx` 182 | 13 px in pill chips | **custom** (set of 8) | Tiny, flat-ish silhouettes: a hatching egg, a crescent, the walking figure, a heart, a feather, a broom, a head profile, a bulb. Copper accents only, no glow. Must read at 13 px. |
| 32 | `refl-night`, `refl-calm`, `refl-deep`, `refl-energize`, `refl-morning`, `refl-big` | Reflection categories | Reflections tab chips | 🌙 🫧 🌊 🔥 🌅 🔭, `reflections.ts` 10 to 15 | 13 px in pill chips | **custom** (set of 6) | Crescent, three bubbles, a wave, a flame, a sunrise (sun on a horizon, no window), a telescope. Reuse `cat-sleep` for Night so moon is one asset. |
| 33 | `camera` | Taking and keeping photos | Photo mode button and title in the capture modal; "New capture" and the album title; photo captions in the album; the Photo goal (row 24) | 📷 📸, `CapturePanel.tsx` 157, 245, 247, 278 | 13 px in buttons, 18 px in the title, 12 px captions | **custom** | A compact camera, silver body, copper lens ring. |
| 34 | `camera-flip` | Switch camera | Capture modal | 🔄, `CapturePanel.tsx` 161 | 13 px in a secondary button | **keep** | Familiar control; revisit with the camera. |
| 35 | `call-missed` | A call that was not picked up | Call history rows | 📵, `CallsPanel.tsx` 68 | 20 px | **custom** | The `calls` handset with a small copper diagonal bar. |
| 36 | `call-failed` | A call that did not connect | Call history rows; album items that could not be made | ⚠️, `CallsPanel.tsx` 68, `CapturePanel.tsx` 255 | 20 px; 18 px in a 44 px tile | **custom** | A silver triangle with a copper exclamation mark. Rare, so last in the queue. |
| 37 | `goal-focus` | Waiting, in progress | Call history rows (a call in progress); album items still being made | ⏳, `CallsPanel.tsx` 68, `CapturePanel.tsx` 255 | 20 px; 18 px | **reuse** the hourglass | |
| 38 | the 56 reflection rows | Each guided call | Reflections tab, per category | Emoji per reflection, `reflections.ts` 38 to 258 | 24 px in a 32 px slot | **keep** for now | A later batch. Start with the six under Night (the default tab): a cooling cube, a notepad, a heart with a pulse, a smile with a spark, a dropped tear, a clock. |
| 39 | `ItemIcon` fallbacks | A town-era item in a card or the energy ledger | Energy ledger rows (town sprites drawn on a canvas, or `/api/game/art/<id>`); the opened card | Town art, else 🧢 🌤️ 📍, `page.tsx` 869 | 32 px in the ledger, 56 px on the card | **keep** until the ledger is reworked | The room has no town items, so these rows only show for older players. Not worth artwork. |
| 40 | Back `←` `‹`, Close `×` `✕`, chevrons `›`, fold `▾ ▴`, reorder `▲ ▼ ✕`, send `➤`, pause `⏸` and resume `▶` | Controls | Chat back, every panel's close, row chevrons, the sheet fold button, Edit list, Chat send, Settings | Text glyphs in `HomePanel.tsx`, `ChatPanel.tsx`, `Room.tsx`, `page.tsx`, the `Sheet` and `Modal` components | 12 to 26 px | **keep** | Familiar controls in the existing style. |
| 41 | Welcome questions options | Answers in onboarding | One-time questionnaire cards; "what happens next" trio (📞 🛋️ 🧠) | Emoji per option, `onboarding.ts` 28 to 87, `Onboarding.tsx` 127 to 129 | 22 to 24 px on cards | **keep** for now | Seen once. When the set grows, reuse `calls` and `armchair` for the trio and make a `memory` icon (a head profile with a copper spark). |
| 42 | Settings pause and resume | Daily calls on or off | Settings | ⏸ ▶ text glyphs, `page.tsx` 758 | 14 px | **keep** | |
| 43 | Letter paper buttons, mailbox rows | Letters from friends | Mailbox (town mode only) | ✉️ 📄 💌 🔗 ⌛ 🔊, `DoorPanel.tsx` 109 to 161 | 22 to 24 px, some on cream paper `#f6efe2` | **keep** | Not reachable in the room. If letters return to the room, make `letter-sealed` and `letter-open` in the set, and check them on the cream paper. |
| 44 | Milestones | Steps that open over a month | Milestones panel (town mode only) | 🗺️ 🍂 🌱 ✉️ ⛵ 🥾 🎵 🔒, `milestones.ts` 25 to 43, `MilestonesPanel.tsx` 48 to 65 | 26 px in a 34 px slot | **keep** | Not reachable in the room. |
| 45 | Storage, gratitude tree, What changed | Town-era panels | `page.tsx` 802 to 811, `HomePanel.tsx` 270 to 273 (hidden when `room` is set) | 🗃️ 🌳 🍂 📸 ✉️ | 15 to 22 px | **keep** | Hidden in the room. |

## What stands out

- **Energy is the icon people see most** and it is a plain text bolt in four different sizes and two
  colours. One asset, used everywhere, would do more for the look than any other single change.
- **The top bar is four emoji on glass** (phone, chat, sound, gear). Three of them are Zone 3's own
  actions and should go silver; the gear can stay until the rest is in.
- **The Goals tab still shows a house**, left over from the town. The notebook icon is already made and
  means the same thing; swap it in when the tab icons are wired to assets.
- **Done is indigo.** The ✓ disc on finished goals and reflections is the only saturated non-brand colour
  on the list. A silver disc with the notebook's copper check fits the set.
- **The chips repeat moons and leaves.** The crescent appears as a goal category, a reflection category
  and several goal emoji; the leaf is a category, a goal and now the gratitude icon. The sets above share
  one asset per idea.
- **Two things that are not icons but came up while checking:** the call history shows a raw
  "Take {avatar}'s call" placeholder (`CallsPanel.tsx`, the goal text is not run through `withAvatar`),
  and the local test player was reset to a fresh starter plan part way through the session (something
  called `POST /api/game/setup` again). Both are for whoever owns those files; nothing here touches them.

## Next icons to create

Only new artwork, deduplicated across screens, in the order people will see them. Style for all: brushed
silver body, muted copper accent, soft top-left light, no outline, transparent 96 x 96 PNG with the longest
side 88 px (same cut as the six). Amber glow only where it says so. Simple silhouettes that still read at
the real size given.

1. `energy-bolt.png` (also `energy-bolt@128.png`): a short, thick bolt, silver with a copper core and a
   small amber glow at the tip. Reads at 12 px in row text and 40 px in the after-call count.
2. `calls.png`: a handset, silver with copper ear and mouth pieces, slightly tilted. Reads at 17 px on
   glass. Also used for the "Take Orbit's call" goal and "Call me now".
3. `chat.png`: one rounded speech bubble, silver, one copper dot inside. 17 px on glass.
4. `sound-on.png` and `sound-off.png`: a silver speaker cone; two copper arcs for on, one copper diagonal
   bar for off. Same outline in both. 17 px on glass.
5. `microphone.png`: a studio microphone on a short stand, silver grille, copper band. 15 px on the tab
   pill and 13 px in buttons.
6. `check-done.png`: a silver disc with the notebook's copper checkmark. Shown at 36 px on finished goals
   and reflections.
7. `gift.png` (also `gift@128.png`): the storage box closed, copper ribbon, faint amber glow under the
   lid. 22 px on the delivery card, 56 px on the opened card.
8. `new-from-call.png`: a four-point spark, silver with a copper centre and the amber glow. 22 px.
9. `window-sea.png`: a tall two-pane window, copper sun on a flat horizon. No door leaf. 14 px in a pill.
10. `armchair.png`: a side view of the armchair, silver frame, copper cushion. 14 px in a pill.
11. `call-history.png`: a small clock, silver face, copper hands. 14 px.
12. `camera.png`: a compact camera, silver body, copper lens ring. 13 to 18 px.
13. `goal-walk.png`: a walking figure in the squat figure's style, copper shorts. 24 px.
14. `goal-teeth.png`: a toothbrush, silver handle, copper bristles. 24 px.
15. `goal-water.png`: a tumbler of water, copper water line. 24 px.
16. `goal-breaths.png`: three copper wind lines over a small silver leaf outline (not a solid leaf). 24 px.
17. `goal-happy.png`: a small silver sun with a copper smile curve, no face. 24 px.
18. `goal-outside.png`: a copper sun half behind a silver cloud. 24 px.
19. `goal-sunlight.png`: a copper sun with short silver rays. 24 px.
20. `goal-one-line.png`: a silver pen nib over one short copper line. 24 px.
21. `goal-bed.png`: a side view of a bed, silver frame, copper blanket. 24 px.
22. Category chips, eight files: `cat-easy.png` (hatching egg), `cat-sleep.png` (crescent; also the Night
    reflection chip), `cat-move.png` (reuse `goal-walk`), `cat-loved.png` (heart), `cat-presence.png`
    (feather), `cat-tidy.png` (broom), `cat-mind.png` (head profile with a copper spark), `cat-suggested.png`
    (bulb). Flat, copper accent only, must read at 13 px.
23. Reflection chips, five more files: `refl-calm.png` (three bubbles), `refl-deep.png` (a wave),
    `refl-energize.png` (a flame), `refl-morning.png` (sun on a horizon, no window), `refl-big.png`
    (a telescope). 13 px.
24. `call-missed.png`: the handset with a copper diagonal bar. 20 px.
25. `call-failed.png`: a silver triangle with a copper exclamation mark. 20 px. Last, it is rare.

How to wire them: `app/game/GoalIcon.tsx` maps goal ids to files; add a line per goal icon. Top bar, tabs
and buttons take a plain `<img>` with empty `alt` and `aria-hidden`, the way `InlineIcon` does.


## Update, later the same day: thirty more icons are in, and the colour changed

Derrick sent sheets 1, 2, 4, 5 and 6 from the prompt in `IMAGE-PROMPT.md` (saved as `sheet-1-topbar.webp`,
`sheet-2-states.webp`, `sheet-4-goals.webp`, `sheet-5-chips.webp`, `sheet-6-chips.webp`; all came back on white, so
`export-icons.py` removed the white). Contact sheet on dark at 96 / 24 / 14 px: `audit/icons-sheets-1-2-4-5-6-contact.png`.
The room after wiring, with the copper palette: `audit/room-icons-copper.jpg`.

### Now using the custom icons
| Where | Icon file |
|---|---|
| Top bar: energy pill, calls, chat, sound on / off | `energy-bolt`, `calls`, `chat`, `sound-on`, `sound-off` |
| Phone menu: Call me now, Call history | `calls`, `call-history` |
| Delivery card: the welcome gift / something new from a call | `gift`, `new-from-call` |
| Look outside the window / Back to the chair | `window-sea`, `armchair` |
| Tabs: Goals, Reflections | `goal-all` (the notebook), `microphone` |
| Done today on a goal or reflection row (was the indigo disc) | `check-done` |
| Category chips, All goals: Suggested, Easy wins, Sleep, Exercise, Loved ones, Presence, Tidy up, Mind & heart | `cat-suggested`, `cat-easy`, `cat-sleep`, `goal-walk`, `cat-loved`, `cat-presence`, `cat-tidy`, `cat-mind` |
| Category chips, Reflections: Night, Calm, Deep dives, Energize, Morning, Big picture | `cat-sleep`, `refl-calm`, `refl-deep`, `refl-energize`, `refl-morning`, `refl-big` |
| Calls list: answered / missed / did not connect / calling, and the sheet title | `calls`, `call-missed`, `call-failed`, `goal-focus` (hourglass), `calls` |
| Photo album title, New capture, Photo mode, a capture still working / failed, photo rows | `goal-photo`, `call-failed`, `goal-focus` |
| Goals: step outside (photo the sky), five minutes of sunlight, write one line, make my bed | `goal-outside`, `goal-sunlight`, `goal-one-line`, `goal-bed` |
| Goals reusing a picture: take the companion's call, get out of bed (two goals), goals for tomorrow | `calls`, `refl-morning`, `cat-sleep` |
| The ⚡ after every energy number (goal rows, reflection rows, the energy breakdown, the first-steps card, the day screen, the after-call screen) | `energy-bolt` inline (`Bolt` in `GoalIcon.tsx`) |
| Companion card: energy stat, voice line; Try a reflection; the chat's Call me now; the friend's door page | `energy-bolt`, `microphone`, `calls` |

All of it goes through `app/game/GoalIcon.tsx` (`ICON`, `Icon`, `Label`, `ChipLabel`, `DoneMark`, `Bolt`). Decorative:
empty alt, aria-hidden; the text next to each icon carries the meaning.

### Still emoji in the room version (no icon made yet)
1. ⚙️ **Settings** in the top bar (`Room.tsx`). One icon: a gear, or a small sliders glyph.
2. 🎥 **Video** mode and 🔄 **Switch camera** in the capture screen (`CapturePanel.tsx`), and the ● recording dot.
3. The **54 reflection rows** each carry their own emoji (`lib/game/reflections.ts`): 🧊 📝 🩵 🤩 🥲 🕰️ 😊 🔍 😍 💡 ⭐ 👀 🍽️ 💸 🌶️ ⚖️ 💘 🪞 🌱 ⛵ 👨 👩 👧 🪴 🖼️ 🍎 🌿 🧃 🥨 👪 💝 🪁 🕵️ 😎 👯 😂 🧘 🌼 😴 🌌 🥑 📖 ✈️ 🚂 🚀 🗓️ 🛸 🚄 💎 ⏰ 😌 🤗 ❤️. Nine sheets' worth; or drop the per-row picture and let the category chip carry it.
4. The **welcome questions**: about 70 answer pills with emoji (`lib/game/onboarding.ts`, `Onboarding.tsx`), plus the four section marks (📞 🏘️ 🛋️ 🧠). Seen once per player.
5. About **sixty catalog goals** without an icon yet (All goals sheet; `lib/game/onboarding.ts`). Fifteen have one. Next most-seen: survive the day 🛡️, water 💧 (done), stretch 🧍, shower 🚿, tidy desk 🖥️, read 📖, call someone 📞 (reuse), phone away 📵 (could reuse call-missed), wind-down 🫖, darken the room 🛌.
6. **Energy breakdown** lines use the emoji of what earned the energy (`lib/game/energyLedger.ts`: 🐸 ✉️ 🎁 🧮).
7. **Settings sheet** (`page.tsx`): ⏸ pause, ▶ resume, and the town-era rows.
8. The **chat** send arrow ➤, the ▲▼ chevrons and ▴▾ fold arrows: plain glyphs, fine to keep.
9. Town-only screens (parked behind `NEXT_PUBLIC_ZONE3_TOWN`): milestones, mailbox, storage, pond, the town top bar. Untouched on purpose.

### Colour
Derrick: the purple has to go. The game's accent is now the icons' copper. A `.zone3` block at the bottom of
`app/globals.css` re-derives every indigo token (`--edg-indigo`, `--accent`, the `--edg-accent-*` tints, the button
gradient, glows, focus ring, `--text-accent`) as copper, and `app/game/layout.tsx` wraps the game in it (the friend's
door page too). Primary buttons: `#bd7753 → #955840` with cream `#f8f1e4` text. The v1 dashboard is outside the scope
and keeps its indigo. The amber `#fbbf24` on energy numbers and the opener's last word stays (brand amber).

## Update, later again: sheets 7 to 11 (the screen furniture and thirty goals)

Derrick sent sheets 7 to 11 as a zip (`design/icons/sheet-7-furniture.png`, `sheet-8-goals.png` .. `sheet-11-goals.png`).
Contact sheet on dark: `audit/icons-sheets-7-11-contact.png`. Now custom: the settings gear, Video and Switch camera
in the capture screen, Pause / Resume daily calls in the settings sheet, and 30 more goals (`survive`, `warm_drink`,
`mirror`, `shower`, `clothes`, `lights_out`, `phone_away_bed`, `warm_screen`, `same_wake`, `long_walk`, `stretch`,
`pushups`, `jacks`, `stairs`, `dance`, `yoga`, `helping_hand`, `fond_memory`, `pet`, `fold`, `laundry`, `dishes`,
`plants`, `proud`, `create`; with a picture reused for `face`, `no_scroll`, `gentle_move`, `mood_song`, `thank_someone`,
`good_news`, `sheets`, `phone_free_meal`, `meal`, `declutter`). 49 of the 78 catalog goals have an icon.

Still emoji: 29 goals (cares_person 🧑, stand10 🧍, just_be 🐣, gratitude_sleep 😊, crunches 🔥, message 💬,
tell_parent 👵, hug 🫂, family_time 👨‍👩‍👧, notice_three 👀, trash_walk 🗑️, no_youtube_late 🎥, sit_still 🪑,
trash_out 🚮, vacuum 🌀, bathroom 🚽, closet ✨, desk 🖥️, upbringing 🌱, month_challenge 📐, learn_one 💡, and the rest),
the 54 reflection rows, the welcome answer pills, the energy breakdown lines, the recording dot ●.

## Update, evening: no emoji left on a Goals or Reflections row

Derrick spotted Take out the trash and Vacuum one room still on emoji, and every reflection row too.
Checked in the running app at phone width: all 87 goal rows (every chip of All goals) and all 54
reflection rows (all six tabs) now draw an icon from the set.

- **Seven more goals reuse a picture that says them:** check in on an old friend (handset), gratitude
  list before sleeping (copper leaf), darken the room (sleeping moon), wind-down (steaming mug), sit still
  (armchair), learn one new thing (bulb), just be (hatching chick).
- **Eighteen reflections reuse one:** thoughts dump (pen), mood check (sun behind a cloud, for "if your
  mood were weather"), gratitude jar (leaf), today I learned (bulb), meal time (plate), personal mirror
  (mirror), deep thoughts (wave), daily habits (potted sprout), your inner voice (book), hype machine
  (flame), fun times (smiling sun), observe your body (seated figure), morning reflection (sunrise),
  sleep reflection (sleeping moon), perspective (telescope), loving-kindness (heart), what would you say
  to a loved one (handshake), managing your triggers (alarm clock).
- **The rest stand in with their category's icon** until their own lands: 16 goals (the broom on the
  five Tidy ones, for example) and 36 reflections (the icon of their first tab other than Night, so the
  Night list is not a column of moons). This is a stand-in; it repeats.
- **Sheets 12 to 20** in `IMAGE-PROMPT.md` give those 52 their own pictures (plus a trophy and an
  envelope for the milestone and letter rows of the energy breakdown), with the file names in brackets.
  Each one swaps in by adding a line to the maps in `app/game/GoalIcon.tsx`.

Still emoji: the welcome-question answer pills (seen once), and the pond, letter, milestone and
adjustment rows of the energy breakdown.
