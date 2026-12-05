# 3D props and assets

## Built-in low-poly props (`engine/props.js`)
Each one is modelled 1 unit tall with its base at the origin, and `size` scales it to metres. They use flat shading and simple primitives, so they read as icons from a kilometre away.

| type | options (all optional) |
|---|---|
| `pin` | `color` |
| `stage` | `color` (deck), `accent` (truss lights), `screen` |
| `santa` | `suit`, `trim`, `skin` |
| `flag` | `colors` (array of horizontal stripes, top to bottom), `pole`. The cloth waves every frame. |
| `tree` | `color`, `star`, `baubles` (array) |
| `gift` | `color`, `ribbon` |
| `star` | `color` (emissive). Pairs well with `spin` and `lift`. |
| `tower` | `color`, `accent` |
| `balloon` | `color`. Pairs well with `bob` and `lift`. |

To add a new built-in, write a builder in `BUILDERS` that returns a `THREE.Group` 1 unit tall, facing -z, using `mat()`/`add()`. If it needs per-frame motion, set `group.userData.tick = (t) => {…}` (see `flag`).

Flags: use stripes and colours for generic or festive flags. A real national flag with emblems (for example India's chakra) isn't possible with stripes alone. For one of those, use a GLB or a textured plane, and confirm with the user that they want it.

## GLB models (Blender or free asset sites)
```json
{ "type": "glb", "src": "models/ferris_wheel.glb", "at": "fair", "size": 350, "heading": 90 }
```
- The loader re-centres the model, puts its base on the ground and scales it to `size` metres tall, so the model's own units don't matter.
- **From Blender:** File → Export → glTF 2.0, format *glTF Binary (.glb)*, +Y Up (the default), Apply Modifiers, and include materials. Keep it low-poly (under about 20k triangles) because rendering runs on a software GPU. Flat colours or a small texture atlas work best.
- **Free sources:** Poly Pizza (CC0 and CC-BY low-poly), Kenney.nl (CC0 kits), Quaternius (CC0) and Sketchfab (check each model's licence). Only download what the user approves. Record the licence, and add credits to the SOURCE card when CC-BY requires them.
- Downloaded models are untrusted files. Keep them in the project's `models/` folder and only load them through the GLTF loader.

## Props on Earth Studio footage (path B)
The engine places props in the exported camera's world. Each place's `track` point gives the position, and the local "up" is the radial direction from Earth's centre, so props stand upright. Scale props the same way as in path A (`size ≈ camera distance × 0.05`).

Lighting on footage: one light rides with the camera, so props are lit from the viewer's side. Match the footage's sun by changing the time of day in Earth Studio rather than in the engine.

For hero shots that need contact shadows or props hidden behind buildings, use Blender's or After Effects' import of Earth Studio's 3D tracking data instead (see `earth-studio.md`). Render the props there over the footage, then add the cards and pins on top as an alpha overlay (`render.mjs --overlay` writes a ProRes 4444 .mov with transparency).
