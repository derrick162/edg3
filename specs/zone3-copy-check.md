# Zone3 daily copy check: is every line of game text still true?

Founder ask (2026-12-02): text in the game must match the game. The Milestones panel said the Gratitude Tree was
"still being built" after it shipped, and the garden milestone promised watering and photo flowers that never
existed. This check runs once a day (a scheduled task) and on every change (`lib/game/copyTruth.test.ts`).

## What counts as game text
Anything a player can read or hear:
- Milestones (`lib/game/milestones.ts`: `opens`, `why`, `built`, `go`) and `app/game/MilestonesPanel.tsx`
- Panels and cards in `app/game/*.tsx` (Home, Calls, Reflections, Message/Reveal, Onboarding, Storage, Garden, Tree, the after-call card)
- Toasts (`showToast(...)` in `app/game/page.tsx`)
- Catalog names and descriptions (`lib/game/catalog.ts`), quests (`lib/game/quests.ts`), reflections (`lib/game/reflections.ts`)
- What the companion says on calls and in chat (`lib/game/prompt.ts`, `lib/game/chat.ts`): promises such as "a leaf will light up" or "the sky will change"

## The check
1. List every claim the text makes about what exists or what will happen ("X becomes Y", "tap Z to…", "a leaf will light up", "still being built").
2. For each claim, find the code that makes it true. No code, or code that does something else = a false line.
3. Fix false lines by rewording them to what the game really does (preferred), or hide them until the feature exists. Never promise a date.
4. Keep `NOT_BUILT_YET` in `lib/game/copyTruth.test.ts` current: remove a word when its feature ships, add one when a new promise is made for something not built.
5. A milestone is `built: true` only when its `go` target works; `copyTruth.test.ts` enforces `built` ⇔ `go`.
6. Words players see: "companion", never "avatar". Plain language, no em dashes.

## Shipping a fix
Branch, run the three checks (`npx tsc --noEmit -p .`, `npx vitest run lib/game`, `npx next build`), open a pull request,
merge it when green (Derrick's standing instruction), confirm the Railway deploy succeeds, add a ROADMAP changelog line.
If everything is true, change nothing and report "all text checked, nothing false".
