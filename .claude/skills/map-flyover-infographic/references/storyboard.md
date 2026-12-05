# storyboard.json reference

All times are in seconds, distances in metres and angles in degrees. Paths to files (GLB, footage, audio) are relative to the storyboard's folder.

```jsonc
{
  "meta":   { "name": "fest", "width": 1920, "height": 1080, "fps": 30, "duration": 20, "audio": "vo.mp3" },
  "theme":  { "accent": "#ffcc33", "accent2": "#e8443a", "panel": "rgba(14,20,32,.78)", "text": "#fff",
              "muted": "rgba(255,255,255,.68)", "font": "Inter", "displayFont": "Inter Display", "radius": "1.1rem",
              "css": ".c-title h1{letter-spacing:0}" },
  "map":    { ... },
  "places": [ ... ],
  "camera": { "defaults": {...}, "keys": [ ... ] },
  "props":  [ ... ],
  "routes": [ ... ],
  "cards":  [ ... ]
}
```

## map: terrain mode (path A, the default)
| key | default | notes |
|---|---|---|
| `mode` | `"terrain"` | |
| `bounds` | **required** | `{west, south, east, north}` covering every place plus margin. The camera can look beyond it, because a coarse surround is added. |
| `zoom` | 11 | Elevation tile zoom: 13 for a city, 11 for a region, 9 for a state. It is lowered automatically to stay at 64 tiles or fewer. |
| `exaggeration` | 1.5 | Vertical scale. Use 2 to 3 for flat places and 1 to 1.5 for mountains. |
| `smooth` | 1 | Box-blur passes on the heights. Raise it if the terrain looks noisy. |
| `surround` | 2 | Coarse terrain ring, as a multiple of the bounds size. `false` turns it off. |
| `style` | `"stylized"` | `"stylized"` gives a palette with hillshade. `"imagery"` uses `imagery.url`. |
| `palette` | `"natural"` | `natural`, `dusk` or `snow` (stylized only) |
| `waterColor` | `#8cc4dc` | Also `deepWaterColor`, and `bathymetry: true` to shade water by depth. |
| `seaLevel` | 0 | Anything at or below it is painted as water. |
| `contours` | 0 | Metres between faint contour lines. 0 means off. |
| `imagery` | — | `{ "url": "https://…/{z}/{x}/{y}…", "zoomOffset": 1 }`, e.g. a Mapbox satellite URL with the user's token. Put the provider's credit in the source card. |
| `sky` | `["#6fa4d8","#dbe9f2"]` | Top and horizon colours. The horizon colour is also the fog colour. |
| `outsideColor` | horizon colour | The flat plane far outside the terrain. Use your water colour for coastal maps. |
| `sun` | `{azimuth:225, elevation:40, intensity:1.6, ambient:1.1}` | |
| `exposure`, `fogNear`, `fogFar` | 1.05, 1.6, 7 | The fog values are multiples of the camera range. |

## map: Earth Studio mode (path B)
```json
"map": { "mode": "earthstudio",
  "earthStudio": { "frames": "footage/fest_{####}.jpeg", "tracking": "footage/fest.json", "fps": 30,
                   "startFrame": 0, "rotationOrder": "XYZ", "yUp": true, "fov": 34.5 } }
```
`{####}` is the zero-padded frame number, with as many `#` as the files use. Output frame `t` shows footage frame `startFrame + round(t × fps)`. `fov` defaults to the JSON's own value, falling back to 34.5. Camera keys are ignored in this mode because the footage's camera is used.

## places
```json
{ "id": "stage", "lat": 9.9816, "lon": 76.2766, "in": 8.6, "out": 15, "color": "#2f6fd6",
  "label": { "name": "Marine Drive", "sub": "Main stage · 7:30 PM", "icon": "🎤", "side": "left", "stem": 5 } }
```
- `label` can be a plain string (a simple pill label) or an object. Set `"pin": true` to show a dot and name without a label object.
- `alt` is metres above the ground (terrain mode). `pinLift` raises only the pin.
- `track` (Earth Studio mode) is the track point name to use instead of lat/lon.
- Places without `label` or `pin` are just named targets for cameras, props and routes.

## camera
```json
"camera": { "defaults": { "fov": 35, "tilt": 45, "range": 20000 },
  "keys": [ { "t": 0, "target": "city", "range": 30000, "heading": -25, "tilt": 25 },
            { "t": 5, "target": {"lat": 9.96, "lon": 76.24}, "range": 6000, "heading": 15, "tilt": 58, "stop": true },
            { "t": 9, "lat": 9.95, "lon": 76.25, "alt": 2500, "heading": 40, "tilt": 60 } ] }
```
- **Orbit keys** take `target` (a place id or `{lat, lon}`) plus `range`, `heading` (direction the camera faces, 0 = north, clockwise), `tilt` (0 = straight down, 90 = level) and `fov` (vertical). `targetAlt` lifts the look-at point.
- **Position keys** take `lat/lon/alt` plus heading/tilt and are converted to orbit form.
- The path between keys is a smooth spline through all of them. It eases in at the first key and out at the last. `"stop": true` makes the camera come to rest at that key, which is good for holding a venue while cards read. To hold still for a while, use two identical keys.
- Heading takes the short way round. To orbit more than 180°, add intermediate keys.

## props
```json
{ "type": "stage", "at": "stage", "size": 330, "heading": 230, "offset": [-420, 160], "lift": 0,
  "in": 8.9, "out": 15, "dIn": 0.7, "spin": 0, "bob": 0, "options": { "screen": "#7fd3ff" } }
{ "type": "glb", "src": "models/ferris.glb", "at": "fair", "size": 400 }
```
- `size` is the prop's height in metres. `offset` is `[east, north]` in metres from the place. `heading` turns the prop (its front faces the heading). `lift` is metres above the ground.
- `in` gives a pop-in with overshoot, and `out` shrinks it away. `spin` is degrees per second. `bob` is a vertical float amplitude in metres.
- The `options` for each built-in are listed in `props-and-assets.md`.

## routes
```json
{ "path": ["fortkochi", "marinedrive", "bolgatty"], "in": 6, "dur": 3, "out": 18,
  "color": "#ffcc33", "width": 45, "lift": 40, "arc": 600, "samples": 160 }
```
A line that draws on over `dur` seconds, with a soft glow. `arc` raises the middle of each leg into a flight arc (in metres). With `arc: 0` the line follows the ground. `width` is in metres, so scale it with the camera range (about `range × 0.008`).

## cards
Common keys: `type`, `in`, `out` (defaults to the end; the source card never leaves), `pos`, `anim`, `dIn`/`dOut` (transition lengths), `width` (CSS, e.g. `"88%"`).

`pos` takes `tl tr bl br top bottom center left right`, or `{ "x": 50, "y": 20 }` (percent, centred on that point). `anim` takes `up down left right pop fade wipe`.

| type | fields | default pos / anim |
|---|---|---|
| `title` | `kicker`, `text`, `sub` | center / pop |
| `date` | `day`, `month`, `weekday`, `label` | tl / left |
| `schedule` | `title`, `rows: [{time, title, venue, highlight}]`, `stagger` (0.22 s per row) | right / right |
| `stat` | `value`, `prefix`, `suffix`, `decimals`, `label`, `countDur` | br / up |
| `note` | `head`, `body` | bl / up |
| `source` | `text`, `tag` (default "SOURCE") | bottom / up |
| `html` | `html`, a raw HTML string (style it with `theme.css`) | center / fade |

Sizes are in rem, where 1 rem = 16 px on a 1080-px short side, so cards scale with any output size. To restyle, override CSS variables in `theme`, or add rules in `theme.css` (class names are in `engine/cards.css`).
