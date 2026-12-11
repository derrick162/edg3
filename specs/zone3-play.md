# Zone3 game (/play): swipe, chat, missions

Started 2026-12-11 (Derrick). A new app inside the edg3 repo, separate from the Orbit voice-journaling room at `/game`.
Text only (no calls). Free: no currency, gems or paywalls.

## Where it lives
- Page: `app/play/**` (`/play`; signed-out visitors go to `/game/join?next=/play`).
- API: `app/api/play/**`. Logic: `lib/play/**` (`rules.ts` pure rules, `store.ts` DB, `game.ts` actions, `chat.ts` Claude,
  `images.ts` OpenAI images, `catalog.ts` the 16 settlers, `items.ts` item categories and mission types).
- Tables: `z3_*` in `lib/db.ts` (additive), every user-scoped one in `USER_SCOPED_DELETE_ORDER`. Player and character text
  is encrypted at rest.

## The loop
- **Meet**: a deck of settlers (16 original fictional adults, 21 to 35; women, men, one non-binary). Drag or tap ✕ / ✦.
  The first 3 connects always match; after that each settler's pickiness decides, fixed per player. "Show me" filters
  women / men / everyone. Passed people can be brought back.
- **Chats**: the match texts first. Each reply is one Claude call (`claude-opus-5-5`, effort low, JSON output: reply,
  optional photo scene, new facts to remember). Up to 40 remembered facts per character plus the last 40 messages go
  into every reply. Characters mention their tastes naturally; when they name one of their own preferences the player's
  notes fill in ("What you have learned" on their profile).
- **Photos**: a character can send a photo once trust is 20+, up to 8 a day per player. Made by OpenAI `gpt-image-1`
  from the character's portrait as a reference, so the face stays the same. Always safe for work.
- **Trust** (0 to 100; Just met, Friendly 20, Close 45, Devoted 75): +1 per real message (3+ words), up to 6 a day per
  character; gifts favourite +12, liked +6, other +2, disliked -3 (first 3 gifts a day per character count);
  +3 for coming on a mission.
- **Camp (home)**: pick a mission (5 types), bring up to 3 matches, get items back. While testing, missions return at
  once; set `Z3_MISSION_SECONDS` (e.g. 14400 for 4 hours) to make players wait. Companions find extra items, more the
  more they trust you; trusted ones (45+) may find rare items.
- **Items**: 39 items in 8 categories (energy, food, drinks, supplies, tech, clothes, nature, keepsakes), common /
  uncommon / rare. Each settler has a hidden favourite, two likes and a dislike.
- **Create**: name, age, gender, looks, personality. You are matched with them at once; their tastes are random and
  hidden. Only their creator can see them.

## Guardrails
- Original name and look (no Tinder name, marks or colours): "Zone3", aurora teal and amber, ✦ to connect.
- First open: "everyone here is an AI character and fiction" + "I am 18+" confirmation.
- Every character is an adult. The creator refuses ages under 18 and descriptions that point at a minor, and refuses
  real or famous likenesses ("looks like", celebrity, actor, my ex...). Image prompts always say original fictional adult.
- Chat styles: **sweet** (default) and **mature** (opt-in in Settings, needs an 18+ tick): bold, suggestive flirting,
  fade to black. Anthropic's usage policy (effective 2026-12-08) bans erotic chats and sexually explicit content, so
  Claude cannot write explicit sex; explicit text would need a different provider for mature chats (Derrick deciding).
  OpenAI's image model blocks explicit images, so photos stay SFW either way. Apple rejects apps with explicit sexual
  content, so explicit would stay web-only.
- Characters never ask for real contact details or money, say honestly that they are characters if sincerely asked,
  and drop the flirting and point to support if a player seems in real distress.

## Needs
- `ANTHROPIC_API_KEY` (chat; without it a canned reply keeps the chat alive) and `OPENAI_API_KEY` (portraits and
  photos; without it a drawn placeholder) on the Railway service. Both already exist for the Orbit app.
- Portraits are made on first view (about 20 to 40 seconds each, once per settler, shared by every player).

## Next
- More settlers (aliens later), more items, mission timer (every 4 hours), richer mission stories, push notifications.
