---
name: map-flyover-infographic
description: Make a 3D map flyover infographic video (MP4, 16:9 or 9:16). The camera glides over real 3D terrain or Google Earth Studio footage, with low-poly 3D props on venues (stage, Santa, flags, tree, gift, star or GLB models), animated route lines, map pins with labels, and motion-graphics cards (date headers, schedule panels with times and venues, stat counters, "SOURCE" strip). Use whenever someone wants an event, festival, tour, route, election, sports or travel map video, an "Earth Studio style" flyover, a map explainer with schedule cards, or asks to put 3D props or labels on Google Earth Studio footage, even if they only list some places and dates.
---

# 3D map flyover infographic

The look is built from three layers:

| Layer | What it is | How this skill makes it |
|---|---|---|
| **Map / terrain** | A smooth camera path over real 3D geography | **A (default, fully automatic):** real elevation (open Terrarium tiles, no key), drawn in three.js with a stylised palette or any imagery tile URL. **B:** Google Earth Studio footage the user renders and exports. Cesium or Mapbox are alternatives, see `references/earth-studio.md`. |
| **3D props** | Low-poly stage, Santa, flags and so on, anchored to places | Built in code (`engine/props.js`), or GLB files from Blender or free asset sites. In path B they are tracked to the footage with Earth Studio's 3D camera export. |
| **UI cards** | Date header, schedule panel, pin labels, SOURCE strip | HTML/CSS cards (`engine/cards.*`) animated frame by frame and recorded to video |

Everything is driven by one `storyboard.json`. `scripts/render.mjs` steps through it frame by frame in headless Chromium and pipes the frames to ffmpeg, so every render is deterministic.

```
engine/      index.html, flyover.js (scene and timeline), terrain.js, camera.js, props.js, cards.js/.css, earthstudio.js
scripts/     setup.sh, render.mjs (stills or MP4), earthstudio-keys.mjs (keyframe sheet for Earth Studio)
references/  storyboard.md (full schema), earth-studio.md (path B, alternatives), props-and-assets.md
examples/    kochi-christmas/storyboard.json (a working 20 s example)
```

## Workflow

### 1. Gather the brief (ask only for what's missing)
- **Places:** names and **exact coordinates**. Never guess coordinates for real venues. Look them up or ask the user. A pin 2 km off is the most visible mistake this kind of video can make.
- **Dates and schedule:** day, weekday, times, event names, venue for each row. Check that each weekday matches its date.
- **Source / credit line:** for the SOURCE strip. If the data is a sample, say so on screen.
- **Format:** 16:9 (1920x1080) or 9:16 (1080x1920), length (15 to 30 s is typical), fps (30), voice-over or music file (optional, muxed in).
- **Map path:** default to **A**. Use **B** when the user wants photoreal Google imagery and can run Earth Studio themselves (a browser app that needs a Google sign-in, so you can't run it for them).
- **Props:** which venue gets which prop. The built-ins are pin, stage, santa, flag, tree, gift, star, tower and balloon, and any GLB works too.

### 2. Set up (once per machine)
```bash
bash <skill>/scripts/setup.sh        # vendors three.js, checks ffmpeg + playwright
```
Path A fetches elevation from `s3.amazonaws.com` (AWS open data). If the network blocks it, say so; the render can't work without it. Fetched tiles are cached in `<project>/.tile-cache/`, so later renders work offline.

### 3. Write the storyboard
Make a project folder (e.g. `./flyover-<name>/`), copy `examples/kochi-christmas/storyboard.json` into it and edit. The full schema is in `references/storyboard.md`. The parts are:
- `map`: `bounds` around all places (add roughly 30% margin), `zoom` 11 to 14 (13 suits a city and 11 a region), `exaggeration` (1.5 for hills, 2 to 3 for flat coastal places), `style` `stylized` (default) or `imagery` with a tile URL.
- `places`: id, lat, lon, optional `label {name, sub, icon, side}`, `in` (time it appears), `color`.
- `camera.keys`: `{t, target: placeId, range (m), heading (deg, 0 = facing north), tilt (0 = straight down, 90 = horizon), fov}`.
- `props`, `routes`, `cards`.

**Timing rules that make it read well**
- Plan beats of 4 to 6 s per venue: the camera arrives, then the pin, then the props pop, then the card appears. Bring a venue's pin and props in **0.3 to 1 s after** the camera starts settling on it.
- Text needs reading time of about 3 words per second, plus 1 s. A 3-row schedule needs at least 5 s on screen.
- Only one card should be entering at a time. Stagger `in` times by 0.3 s or more.
- Camera: `range` 4 to 8 km for one venue and 15 to 40 km for an overview. Tilt 50 to 65 gives the cinematic look, and tilt 20 to 35 suits establishing shots. Change heading by 30 to 60° per beat for parallax. Never make a key-to-key move of more than about 120°.
- Prop `size` is in metres. Make it about 5 to 8% of the frame height at that shot's range, i.e. `size ≈ range × 0.05`. Props are deliberately oversized, like icons.
- 9:16: `fov` is vertical, so a portrait frame needs a **wider** `fov` (50 to 60) or about 1.6× the range to show the same ground width as 16:9. Put schedule cards at `pos: "bottom"` with `width: "88%"`, the date at `top`, and the source card at `pos: {"x": 50, "y": 97}`. Keep pins out of the bottom 35%, where the schedule sits.
- Labels that collide: set `"side": "left"` on one of them or raise its `stem` (in rem).

### 4. Preview stills and look at them
```bash
node <skill>/scripts/render.mjs flyover-x/storyboard.json --stills 0.5,5,10,15 --outdir flyover-x/stills
```
**Open the PNGs and actually look.** Check that pins sit on the right spots, cards don't overlap pins or each other, props are visible but not huge, there's no terrain edge in wide shots (raise `map.surround`, default 2, or widen `bounds`), and the text is readable. Fix the storyboard and render again. Add `--debug` for a camera readout in the corner.

### 5. Render
```bash
node <skill>/scripts/render.mjs flyover-x/storyboard.json --out flyover-x/draft.mp4 --scale 0.5 --fps 15   # quick draft
node <skill>/scripts/render.mjs flyover-x/storyboard.json --out flyover-x/flyover.mp4                      # final
```
For compositing elsewhere (After Effects, Premiere or CapCut over Earth Studio footage), `--overlay` renders only the cards and pins on transparency, as a ProRes 4444 `.mov`.
A final render takes about 0.4 s per frame at 1080p on CPU (around 4 min for 20 s at 30 fps). Run long renders in the background. `--from/--to` re-renders a time range.

### 6. Deliver
Give the user the MP4, the storyboard and 2 or 3 stills, and list what's sample or illustrative data. Keep the attributions on screen, in the source card:
- Path A: "Elevation: AWS Terrain Tiles (Mapzen)" plus the imagery provider if `style: imagery` is used.
- Path B: Google Earth Studio footage must show the **Google Earth attribution and the data providers** that Earth Studio puts on its frames. Don't crop or cover it. Put the SOURCE strip somewhere else.

## Path B: Google Earth Studio footage
Full steps are in `references/earth-studio.md`. In short:
1. Write the storyboard as usual (places, cards, props), then run `node scripts/earthstudio-keys.mjs storyboard.json` to print a keyframe sheet (frame number, camera position and camera target lat/lon/alt) for the user to key into Earth Studio.
2. The user adds a **track point** in Earth Studio at each venue (named like the place, e.g. `Stage`), renders a **JPEG sequence** at the storyboard's size and fps, and enables the **3D camera export**. They give you the frames folder and the exported `.json`.
3. Set `map.mode: "earthstudio"` with `earthStudio.frames` (pattern such as `footage/fest_{####}.jpeg`), `earthStudio.tracking`, `earthStudio.fps`, and give places `"track": "<track point name>"`.
4. Render stills with `--debug`. Green circles mark the exported track points, and they must sit exactly on the venues in the footage. If they drift, the export's rotation convention differs: try the other `rotationOrder` / `yUp` values listed in the reference. If nothing lines up, use the After Effects or Blender import (the reference covers this) and composite the cards over that.

## Troubleshooting
- `engine failed: tile 403/000`: the tile host is blocked or the URL is wrong. Elevation needs `s3.amazonaws.com`, and imagery needs its own host plus a key.
- Water looks blocky: the source data is coarse at small scales. Use `style: imagery`, a lower `zoom` with a wider view, or `seaLevel` to tune.
- Terrain looks noisy or "furry": raise `map.smooth` (1 to 3) or lower `exaggeration`.
- Pin labels jitter: give the place an explicit `alt`, or raise `pinLift`.
- Text in an unexpected font: the theme fonts must be installed on the machine. Inter is the default.
