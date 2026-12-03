# Prompt for the image model: the next Zone 3 icons

Paste the block below into the image tool. It asks for the same look as the six Goals icons, one sheet
at a time (six icons a sheet keeps each one large enough to cut cleanly). Swap in the icon list for the
sheet you want; the sheets are listed after the prompt, in the order people will see them in the app.

---

A single icon sheet on a plain white background: a 3 x 2 grid of six 3D app icons, evenly spaced, each
icon centred in its cell with generous empty space around it, no labels, no text, no borders, no shadows
on the background.

Style: matte brushed silver as the main material, with muted copper (soft rose-brown metal, not shiny
orange) as the accent on one or two details of each icon. Soft studio lighting from the top left, gentle
shading, slightly rounded edges, a quiet premium feel. No outlines, no glossy highlights, no glow,
no extra colours. Every icon is one simple silhouette that is still readable at 24 pixels, so no fine
detail, no texture, no small parts.

The six icons, left to right, top to bottom:

1. ...
2. ...
3. ...
4. ...
5. ...
6. ...

Match this reference exactly: the hourglass, leaf, open door, squatting figure, storage box and notebook
icons already made in this style (attach `goals-icon-sheet.webp`).

---

## Sheet 1: the top bar and tabs (seen every day)

1. A short, thick lightning bolt, silver, with a copper core down the middle. This one icon may have a
   faint warm amber glow at its tip.
2. A classic phone handset, silver, with a copper earpiece and mouthpiece, tilted a little as if just
   picked up. No cord.
3. One rounded speech bubble, silver, with a single small copper dot inside.
4. A small speaker cone, silver, with two copper sound arcs to its right (sound on).
5. The same speaker cone, silver, with one copper diagonal bar across it (sound off).
6. A studio microphone on a short stand, silver grille, one copper band around it.

## Sheet 2: states and cards

1. A round silver disc with a copper checkmark on it (the same checkmark as the notebook icon).
2. A closed gift box in silver with a copper ribbon and bow, the same shape as the storage box.
3. A four-point spark, silver, with a copper centre.
4. A tall window with two panes, silver frame, a copper sun sitting on a flat horizon line inside it.
   No door.
5. A side view of an armchair, silver frame, copper seat cushion.
6. A small clock face, silver, with copper hands, one hand pointing back to the left.

## Sheet 3: the starter goals

1. A compact camera, silver body, copper lens ring.
2. A walking figure, mid stride, in the same style as the squatting figure, with copper shorts.
3. A toothbrush, silver handle, copper bristles.
4. A short tumbler of water, silver glass, copper water line.
5. Three soft copper wind lines over a small silver leaf outline (not a solid leaf).
6. A small silver sun with a copper smile curve beneath it, no face.

## Sheet 4: more starter goals

1. A copper sun half hidden behind a silver cloud.
2. A copper sun with short silver rays.
3. A silver pen nib over one short copper line.
4. A side view of a bed, silver frame, copper blanket.
5. A silver triangle with a copper exclamation mark.
6. A phone handset, silver, with a copper diagonal bar across it (missed call).

## Sheet 5: category chips (small, flat, must read at 13 px)

Same prompt, but add: "flatter and simpler than the others, almost no shading, copper on one detail only."

1. A hatching egg.
2. A crescent moon.
3. A heart.
4. A single feather.
5. A broom.
6. A head in profile with a small copper spark above it.

## Sheet 6: more chips

1. A light bulb.
2. Three bubbles.
3. A single wave.
4. A flame.
5. A sun on a horizon line, no window.
6. A telescope.

## After the images come back

Save each sheet as `design/icons/sheet-N.webp` (or png). The cut script
`design/icons/export-goal-icons.py` takes a 3 x 2 sheet and writes six 96 x 96 transparent PNGs; the
icon names for each sheet are in `ICON-AUDIT.md` under "Next icons to create". If a sheet comes back
with a white background instead of a transparent one, say so and the cut gets a white-removal step.
