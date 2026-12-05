# Path B: Google Earth Studio footage, and other map sources

## What Earth Studio is
Google Earth Studio (earth.google.com/studio) is a free, browser-based animation tool. It runs in Chrome and needs a Google account sign-in. You keyframe a camera over Google Earth's photoreal 3D imagery and render an image sequence. **The user has to run it.** Claude can't sign in or drive it, so Claude's job is to prepare the keyframes and composite what comes back. Menu names below may differ slightly between Earth Studio versions. Describe what to look for rather than insisting on exact labels.

## Steps for the user (give them this, filled in)
1. **New project**: start a blank project, set the frame size to the storyboard's `width`×`height`, set the frame rate to its `fps`, and set the duration to `duration × fps` frames.
2. **Camera keys**: run
   `node <skill>/scripts/earthstudio-keys.mjs <project>/storyboard.json`
   For each row, go to that frame and set **Camera Position** (longitude, latitude, altitude in metres) and **Camera Target** (the look-at point; add the Camera Target attribute if it isn't already shown). Position plus target fixes the view without any heading/tilt convention mix-ups. Leave the easing on Earth Studio's default (auto-ease), or smooth the curves in its graph editor.
3. **Track points**: add one **track point** per venue, at the venue's lat/lon on the ground. Name each one exactly like the place's `track` value in the storyboard (e.g. `Stage`, `FortKochi`).
4. **Render**: choose a **JPEG** image sequence at full size. In the advanced render options, turn on the **3D camera export** (the option made for After Effects). Keep the **attribution** overlay on. The download is a zip with the frames, a `.json` camera/track-point file and an After Effects `.jsx`.
5. Send Claude the unzipped folder.

## Compositing with this engine
```json
"map": { "mode": "earthstudio",
  "earthStudio": { "frames": "footage/fest_{####}.jpeg", "tracking": "footage/fest.json", "fps": 30 } },
"places": [ { "id": "stage", "track": "Stage", "label": {"name": "Main stage", "sub": "7:30 PM"}, "in": 3 } ]
```
- Check the frame filenames: count the digits and check whether the first frame is 0 or 1 (set `startFrame` to match).
- Then run `render.mjs … --stills 0.5,3,6 --debug`. The green circles are the JSON's track points, drawn with the tracked camera. **They must land exactly on the venues in the footage, and stay there across stills taken at different times.**

**If they're off.** The engine assumes ECEF positions in metres and Euler rotations in degrees, applied in `rotationOrder` (default `XYZ`). The exact convention of the export isn't documented, so check it with the debug stills:
1. Open the JSON and confirm `cameraFrames[i].position` values are around 6.3 million (ECEF). If they're small, the file is in a local frame: places must then use `track` (lat/lon can't be converted), and you may need `"yUp": false`.
2. Try `rotationOrder` values `ZYX`, `YXZ`, `ZXY`, `XZY` and `YZX`, rendering one debug still each, until the circles sit on the venues in two stills far apart in time.
3. Check `fov` against the JSON (look for a vertical field-of-view value). A wrong FOV shows up as pins drifting outward or inward from the centre of the frame.
4. If none of that works, fall back to compositing: import the `.jsx` into After Effects (or the JSON into Blender with a community "Earth Studio import" add-on, after checking its licence) so props are tracked there. Then render this skill's cards and pins as an alpha overlay with `render.mjs --overlay` and lay it on top. Pins in the overlay use our tracked camera, so for overlay-only work you can also make pins static and use cards only.

**Attribution:** frames from Earth Studio must keep the Google Earth and data-provider attribution visible. Don't cover it with the SOURCE strip. Move the strip to another position (`pos: "tl"` or `"top"`) if needed.

## Other map sources (code-based alternatives)
| Option | When | How with this skill |
|---|---|---|
| **Terrain + stylised palette** (default) | Infographic look, no keys, works offline after the first run | `style: "stylized"` |
| **Mapbox satellite** | Real imagery without Earth Studio. Needs the user's Mapbox token and its terms of service. | `style: "imagery"`, `imagery.url: "https://api.mapbox.com/v4/mapbox.satellite/{z}/{x}/{y}@2x.jpg90?access_token=${MAPBOX_TOKEN}"`. Export `MAPBOX_TOKEN` before rendering; `${VAR}` is filled in from the environment by the renderer and never written to the cache key. Credit "© Mapbox © Maxar" (or what Mapbox requires). |
| **Esri World Imagery** | Same idea | `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}`. Note the y/x order. Check Esri's terms for the use case, and credit "Esri, Maxar, Earthstar Geographics". |
| **CesiumJS + Google Photorealistic 3D Tiles** | Photoreal 3D cities in code | Not built in. Needs a Cesium ion token or a Google Map Tiles API key (billing). You'd write a separate page that steps `viewer.camera` per frame and calls `viewer.render()`. Reuse `cards.js` for overlays and the same render loop. |
| **Mapbox GL / MapLibre GL** | Vector-styled maps with roads and labels | Not built in. Drive `map.jumpTo({center, zoom, pitch, bearing})` per frame, wait for `map.once('idle')`, then screenshot. Reuse `cards.js` and `render.mjs`. |

Imagery hosts must be reachable from the machine that renders, through its network policy. If a host is blocked, tell the user which one.
