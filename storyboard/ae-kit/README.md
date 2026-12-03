# KMIDS HACK 2027 - After Effects kit

Rebuilds the website hero 3D scene (`src/components/site/hero-scene.tsx`) in After Effects.
An `.aep` can only be written by AE, so this kit ships assets plus a script that builds and saves the project.

## Requirements
- **After Effects 2024 (24.0) or newer** for GLB 3D model layers and the Advanced 3D renderer.
  AE 24.3+ also colours "HACK" pink automatically (per-character text styling).
  Older AE versions still work: the script falls back to the full beauty render PNG.
- **Install the fonts first** (double-click each in `fonts/` and install, then restart AE):
  Humane (SemiBold, Bold), Upheaval, MN Charcoal, Brunson. Inter is not in the repo, so it is not included.

## Build the project
1. Install fonts, restart AE.
2. Keep this folder together (the script finds assets relative to itself).
3. AE: **File > Scripts > Run Script File...** and choose `build_project.jsx`.
   (If saving fails, enable Preferences > Scripting & Expressions > "Allow Scripts to Write Files and Access Network".)
4. The script saves `KMIDS_HACK_scene.aep` next to itself and shows a summary with any warnings.

## Contents
| Path | What |
|---|---|
| `models/cabinet.glb` | Cabinet + 3 CRTs (left/mid HACK logo, right EQ bars), real geometry and baked canvas textures |
| `models/desk.glb` | Desk CRT (KMIDS crest), desk, pink cable + connectors |
| `models/floaters.glb` | Pills, plus signs, hearts (positions at t=0) |
| `models/room.glb` | Wall + floor planes |
| `plates/room_*.png` | Wall + floor only, from the site camera, 3840x2160 and 2160x2700 |
| `plates/room_contactshadow_*.png` | Same, with the contact-shadow blobs under the machines (used as BG by default) |
| `plates/beauty_*.png` | Full render from the site camera (GLB fallback / reference) |
| `screens/screen_*.png` | CRT screen textures (left, mid, right, crest) |
| `images/` | `hack-logo-white.png`, `kmids-crest.png` |
| `fonts/` | Font files to install |
| `_build/` | Harness that bundles the real hero-scene.tsx and exports everything (`node _build/build.mjs && node _build/export.mjs`) |

All GLBs are exported in one shared world space (metres, Y up), so every model layer sits at the same position.

## Layers in each comp ("SCENE 1080x1350" and "SCENE 1920x1080", 30 fps, 10 s)
- **VIGNETTE** - navy solid, inverted feathered ellipse mask, 55% opacity.
- **ADJ look** - adjustment layer: Gaussian Blur 1.5, Glow, Noise 4%.
- **LOGO hack-logo-white** - 2D logo near the bottom.
- **TITLE KMIDS HACK 2027** - Humane SemiBold, white with HACK in #e8568f.
- **Ambient / KEY / RIM / FILL lights** - match the site: warm key (#ffe6c4) top-left with shadows, cool rim (#9db6ff) right-back, pink fill, hemisphere-like ambient (#dfe6ff).
- **Site Camera** - position/target captured from the site's opening shot; zoom = compH/2 / tan(fovV/2) (fov 28 wide, 34 portrait).
- **3D cabinet / desk / floaters** - GLB model layers.
- **3D room** - disabled; the plate is used instead (enable it if you prefer real geometry).
- **BG room plate** - 2D plate at the bottom.

Mapping: AE x = W/2 + x*100, AE y = H/2 - y*100, AE z = -z*100 (100 px per metre). `PX` and `MODEL_SCALE` are at the top of the script.

## Palette
navy `#1f2a4f` - pink `#e0457b` / `#e8568f` - cream `#efe6d2` - teal `#2fc4b6` - gold `#d9b65a`

## Limitations / approximations
- Written without access to AE, so it is untested inside AE. Every risky call is in try/catch and reported in the end dialog.
- **GLB scale/orientation**: AE's unit conversion for imported GLBs may differ by version. If models do not line up with the plate, adjust `MODEL_SCALE` (or the layers' scale) and check against `plates/beauty_*.png`.
- Directional lights are approximated with point lights; AE lighting will not match three.js PBR + environment map exactly. The room environment (IBL) is not exported.
- LED glow sprites and the spark particles (Sprites/Points) cannot be exported to glTF and were removed from the GLBs. Add Glow in AE if needed.
- No custom shaders exist in the scene; all materials are standard/basic and exported as glTF PBR. Canvas textures are baked to images (max 2048 px).
- Screens are frozen in the HACK logo state (no glitch, no animated EQ). Floaters are static at t=0; animate in AE.
- The site's 3D DOM title (extruded letters, rim light) is a flat Humane text layer here.
- The background plate is a 2D layer, so it does not follow camera moves; for camera animation enable the 3D room layer.
