# KMIDS HACK 2027 teaser: edit style spec

Format: 1080x1350, 30 fps, 300 frames (10.0 s). Visual source: real hero scene (hero-scene.tsx). Style reference: candy arcade edit (6.75 s, 203 frames at 30 fps, 1080x1320).
Tempo assumption: 120 BPM, so 1 beat = 15 f, 1 bar = 60 f, the video is exactly 5 bars. Every cut and text hit below lands on a beat or half beat (7 or 8 f).

## 1. What the reference edit actually does (10 fps frame study, times approximate)

| Time (f at 30 fps) | What happens | Take-away |
|---|---|---|
| 0.0 to 0.3 s (f0-9) | Black, then a dim, blurred, slightly tilted shot inside a visible rounded inset frame with a perforated/rough border. Exposure ramps up over 3 steps. | Open on a "frame in a frame" with heavy blur, not a hard cut. |
| 0.3 s (f9-12) | Hard snap to a saturated, tilted high angle of the cabinet (roll about 12 deg, looking down). No fade. | A single-frame snap-in on the first beat. |
| 0.3 to 0.9 s | Camera unrolls to straight-on while a rainbow hue sweep (green, teal, yellow) washes the background. Cabinet marquee text recolours red, teal, blue. | Roll-to-level plus colour sweep gives energy without zoom. |
| 0.9 to 1.6 s | Short hold with slow drift. | Holds are only about 0.7 s. |
| 1.6 to 2.7 s (f48-81) | Continuous dolly into the cabinet screen. Ends soft (motion blur and bloom) and the base of the cabinet is cropped out. | Push is a travel, with parallax between cabinet and side panels, not a scale. |
| 2.5 to 3.7 s | Yellow chip subtitle bottom centre typed in character by character (about 1 char per 2 f, small sparkle on chip). | Subtitle typewriter with a boxed chip. |
| 3.0 to 3.6 s | CRT content glitch: red tint, starburst spikes, heart shatters into shards. | Screen glitch is the beat, tinted red. |
| 3.7 to 3.9 s | Cut to new CRT content (SELECT PLAYER) through 1 to 2 frames of ghost dissolve plus blur. | Content swap hidden by blur and double exposure. |
| 4.4 to 5.6 s | Two face swaps, each about 0.5 s apart: 2 frames of blur and ghost, then new background hue (blue, green, red). Subtitle keeps typing. | Rhythm of one swap per beat pair, always with a hue change. |
| 5.6 to 5.9 s (f170-177) | WHIP: camera rolls about 10 to 25 deg and lurches into the screen edge, then a full-frame red blur frame, then a yellow circle burst. | Roll plus lateral smear, not a zoom. |
| 5.9 to 6.2 s | Flat colour silhouette (teal) of the subject floods the frame over a busy collage, then the photo fills in. Floating white lines, plus signs, stars, and sparkles pop around. | Silhouette flash then fill. Sticker layer in 2 to 3 depth planes. |
| 6.4 to 6.6 s | Name in yellow bubble 3D letters pops with glow, then blurs and shifts to red. | Candy bevel text with glow, 4 to 5 frame life spike. |
| 6.6 to 6.75 s | Radial zoom blur and a hexagon iris closes, ending in a white hex flash. | Iris to white as the exit. |

Common to all of it: high saturation, hue shifts every beat, bloom on whites, soft vignette, rounded rough frame edge, nothing sits still, text always arrives with blur or a glitch, never a plain slide.

## 2. Kinetic text techniques (8), 30 fps

Global rule: every text object gets anticipation (1 to 2 f small counter move), overshoot, and settle. Motion blur on at 180 deg shutter. Perspective for all 3D flips: 900 px (camera distance, vanishing point at the text centre).

Easings used:
- `BACK` = cubic-bezier(0.34, 1.56, 0.64, 1) (about 10 % overshoot)
- `BACK-BIG` = cubic-bezier(0.30, 1.90, 0.55, 1) (about 25 % overshoot)
- `EXPO-OUT` = cubic-bezier(0.16, 1, 0.3, 1)
- `SNAP-IN` = cubic-bezier(0.7, 0, 0.84, 0) (exit only)
- Spring: stiffness 220, damping 14, mass 1 (about 15 % overshoot, settles in about 18 f)

| # | Technique | Parameters | Use for |
|---|---|---|---|
| T1 | Bevel X-flip per character (hero technique) | Per char: `rotateX` -95 deg to +14 deg (at 60 % of duration) to -4 deg to 0 deg. Hinge (transform-origin) at 50 % 100 % (bottom edge). Duration 16 f, ease `BACK`. Stagger 2 f (66 ms) per char, chars ordered left to right. Opacity 0 to 1 over the first 3 f. Extrusion thickness fades in from 0 to full over the flip (back faces visible past -90). Start y offset +30 px to 0. Motion blur on. | "KMIDS" |
| T2 | Word slam in Z with shake | Per word: `translateZ` -1400 px to 0 plus scale from 1.8 to 1, 9 f, ease `EXPO-OUT`, then 6 % overshoot to 1 over 5 f. Stagger 5 f per word. On landing: camera shake 8 px amplitude, 4 f, decay 60 %. Radial blur 12 px at start to 0 at landing. 1 f white flash on the title mask. | "HACK" (lands on the beat hit) |
| T3 | Split-flap / slot word flip | Each word is a card pair. Top half `rotateX` 0 to -90 deg, bottom half +90 to 0 deg, 5 f per card, linear plus slight ease-in. Three decoy glyph states (random letters, 3 f each) then true glyph. Stagger 3 f per char. Hinge at card centre, hairline 1 px dark split line, shadow band 20 % black on the falling half. | "MedTech & Digital Health" line |
| T4 | Elastic baseline spring | Per char: `translateY` +70 px to 0, `scaleY` 0.65 (squash at launch) to 1.15 (stretch) to 1, `rotateZ` random -8 to +8 deg to 0. Spring (220, 14, 1). Stagger 1.5 f (alternate 1 and 2 f). Chars hop back up 6 px on the next beat hit (sync pulse, 6 f). | "COMING SOON" |
| T5 | Scramble decode with RGB split | Each char cycles random glyphs for 6 f (new glyph every 2 f), then locks. Lock time = 8 f + 2 f x index. On lock: red channel +4 px x, blue -4 px x, collapsing to 0 over 4 f. Glow pulse 120 % to 100 % over 5 f. | Small kicker/tagline, CRT-based text |
| T6 | Curtain line rise with rotateX | Lines masked in a window. Each line: `translateY` 110 % to 0, `rotateX` -70 deg to 0 (hinge at bottom), 14 f, ease `EXPO-OUT`. Stagger 4 f per line. Mask has 6 px feather top. Overshoot 3 % (y -3 % then back). | Two-line lockups |
| T7 | Coin spin ripple | Per char: `rotateY` 0 to 360 deg (full turn) while `translateZ` rises 0 to 60 px and back, 18 f, ease cubic-bezier(0.45, 0, 0.2, 1). Stagger by a sine wave: delay = 1.5 f x i + 2 f x sin(i x 0.9). Ends on a sheen sweep, 10 f. | Cycle effect on idle hold for 2027 pill digits |
| T8 | Typewriter chip with pop | Chip (rounded rect, 10 px radius, pink or cream fill, 2 px navy stroke, 6 px hard drop shadow). 1 char per 2 f. Each new char: scale 1.35 to 1 in 3 f, ease `BACK-BIG`, and a 6 f sparkle star at the caret. Chip width eases to fit (spring, 8 f). Blink caret every 8 f. | Reference-style subtitle |

Bonus (cheap, high value): "2027" pill pops with scale 0 to 1.2 to 1 (10 f, `BACK-BIG`) plus `rotateZ` -14 to 0 deg, 8 sparkle sprites bursting radially 90 px over 8 f.

Rules that keep text from reading as a slide:
- Text lives in the 3D scene (or follows a tracked plane), not glued to the screen. Pink bounce light on the left of "KMIDS", navy shadow cast on the wall behind.
- Foreground floaters (pills, plus, hearts) pass in front of the text at least once per title shot (depth sorted), with DOF blur.
- Two characters never use identical timing: add +/-0.5 f jitter per char.

## 3. Transitions (5)

| # | Transition | Recipe | Frames |
|---|---|---|---|
| X1 | Whip-roll (reference f170-177) | Camera `roll` 0 to 18 deg and lateral truck 1.2 scene-widths, directional motion blur 160 px (angle matches truck), 2 f, then at cut point a 1 f full-frame smear (hue-shifted pink), then arrival with reverse (roll -8 to 0 deg, blur 90 to 0 px) over 5 f. Ease in `SNAP-IN`, out `EXPO-OUT`. | 9 f total (3 out, 1 cut, 5 in) |
| X2 | Fly-into-CRT match cut | Camera dollies (real position, FOV locked) toward the cabinet CRT, last 6 f accelerate, bloom 0.35 to 1.2, scanlines go to full white, glitch slices (see X3) in the final 3 f. Next shot starts from white, resolving into the title on a CRT-matched screen. | 14 f |
| X3 | CRT glitch slice and datamosh | Frame cut into 6 to 10 horizontal bands (height random 20 to 140 px), each offset +/-30 to 90 px x for 1 to 2 f. RGB split 8 px. Red tint overlay 25 % multiply. Block noise in 2 bands. Hit 3 f, hold, then 2 f decay. | 5 f |
| X4 | Silhouette flood and fill (reference f180) | On the beat the cabinet silhouette (alpha of the render) fills with flat teal or pink, background goes white-to-pastel collage, 2 f. Then the real render cross-fills through the silhouette with a diagonal wipe, 4 f. Floating plus/star stickers burst out of the edges. | 6 f |
| X5 | Hex iris to white (reference exit) | Hexagon mask (or pill, matching the site) scales from 120 % to 0 in 8 f (ease `SNAP-IN`), radial zoom blur 0 to 40 px, white flash on the last 2 f, logo stamps on white. | 10 f |

## 4. Finishing

| Item | Setting |
|---|---|
| Depth of field | Fake bokeh, aperture about f/2.8 feel. Focus plane on cabinet. Foreground floaters 12 to 16 px blur, back wall grid 6 to 8 px, hexagon bokeh highlights (hex matches iris). Rack focus is 15 to 20 f with `EXPO-OUT`. Never zero DOF while text is moving (min 2 px on wall). |
| Vignette | Resting 0.35 (radius 0.75, softness 0.6). Spike to 0.55 on glitch and fly-in. Keep corners navy-tinted (#0d1330), not black. |
| Glow / bloom | Threshold 0.8, intensity 0.35, radius 0.6. CRT screens and pink title get extra selective bloom (intensity 0.6). Add halation: red-pink 8 px blur of highlights at 20 %. |
| Grain | 6 % luminance, size 1.2 px, updated every frame (animated at 30 Hz), a touch more in shadows. Plus faint 2 px scanline pattern at 4 % over CRT areas only. |
| Chromatic aberration | Resting radial 0.8 px at corners, 0 at centre. Spike to 8 to 10 px for 3 f on every beat hit (kick), decay `EXPO-OUT`. |
| Colour | Keep the site palette (navy #1f2a4f, pink #e0457b, cream #efe6d2, teal #2fc4b6, gold #d9b65a). Add the reference hue sweep: a soft-light gradient overlay (pink to teal to gold) at 20 % that rotates once per bar. |
| Frame | Open and close inside a 10 px rounded inset frame with a slightly rough edge, as in the reference, removed by f20 and returned at f285. |
| Motion blur | 180 deg shutter, 8 sub-frames, on camera and all text. |
| Overscan | Render 1.25x (1350x1688) then crop to 1080x1350 so roll and whip never show edges. |

How to avoid the "generic JS slides" look:
- Render text and scene as separate passes (text with alpha), so DOF and CA can treat them differently and text can be occluded by scene objects.
- No element is ever static for more than 12 f: idle float (sine, 6 px, 2 s period), sparkle twinkles, grain, hue sweep keep life.
- Asymmetric easing always: fast in, long settle. Never `ease-in-out` on the whole move.
- Offset layers: shadow lags the face by 2 f, glow lags 3 f, so the text feels like a physical object.
- Irregular cadence: shot lengths 8, 15, 22, 30, 45 f instead of equal 45 f slabs. Cuts on beat or half beat only.
- Every shot has a foreground, midground, background so any camera move shows parallax.
- Colour reacts to events: hue sweep, red tint on glitch, pink bounce light on title.

## 5. Main title "KMIDS HACK" high detail

Build as layered stack (front to back), all in Humane SemiBold, rendered per frame:

| Layer | Spec |
|---|---|
| 1. Specular sweep | Diagonal linear gradient (-25 deg), white 0 to 70 % over 30 px wide band, clipped to glyphs, travels left to right over 10 f, once per hold (every 60 f). Blend: screen. |
| 2. Gloss band | On the face, a hard-edge reflection: top 45 % lighter by +12 % (like a candy plastic highlight), 1 px soft edge at the split, 25 % opacity. |
| 3. Inner highlight | Inner stroke 2 px top-left, white 60 %; inner stroke 2 px bottom-right, darker (KMIDS: #b7a9d6 40 %, HACK: #a9275b 50 %). Gives the bevel. |
| 4. Face | KMIDS: vertical gradient #ffffff to #fff4e0 to #e7dcef. HACK: #ff8fbd to #e0457b to #c2346a. Plus 4 % monochrome noise multiply for plastic grain. |
| 5. Rim light | Outer stroke 2 px, cool cyan #8fe8ff at 35 %, only on the upper left edge (mask by gradient), simulates the scene's cool rim light. |
| 6. Extrusion | 12 to 16 stacked copies, each 1 px further along the lean direction (down-right 45 deg, matched to key light), colour graded from face-side (KMIDS #cfc4e6, HACK #b02a5f) to back (KMIDS #2a3470, HACK #7a1240). Last 3 layers 20 % darker. In 3D flips these become real depth. |
| 7. Outline | Outer 3 px navy #12183a stroke behind everything, to separate from the grid wall. |
| 8. Contact shadow | Tight: 0 8 px 6 px, #0d1330 at 55 %. |
| 9. Ambient shadow | Soft: 0 24 px 40 px, #0d1330 at 35 %. |
| 10. Colour bounce / glow | Behind HACK: pink glow 60 px blur at 40 % #e0457b. Behind KMIDS: faint cream glow 30 px at 15 %. |

Texture: 2 px scanline overlay at 5 % only over letters (links to CRT identity), tiny halftone dot pattern (4 px grid, 3 % opacity) on the bottom third of the face. Chromatic aberration 1.5 px resting on the title only, flaring on hits.

## 6. Logo animation ideas for `public/brand/hack-logo-white.png` (477x200, transparent)

| # | Idea | Recipe |
|---|---|---|
| L1 | Scribble / stroke reveal (recommended) | Pre-trace the logo as a masking path (or use the PNG as a luma matte). Animate a thick marker stroke (22 px, rounded) drawing along the glyphs over 24 f with `EXPO-OUT`; the stroke is the mask, a pink marker "wet" edge 4 px leads the mask by 2 f. Slight jitter 1.5 px (boil, 2 poses on 2s). Final: pink drop shadow lands, 5 f. |
| L2 | Glitch assemble | Slice the logo into 12 vertical strips, each flies in from random x offset +/-300 px with RGB split 10 px, 10 f, staggered 1 f. Strips snap, then 3 f flicker (alternating positive/negative), then settles. Ends with CA spike 8 px, 3 f. |
| L3 | Stamp | Logo scales 2.4 to 1 (6 f, `SNAP-IN` reversed, hard land), on land: 14 px shake 4 f, ink-splat ring expands 0 to 340 px in 10 f, 3 pink sparkles. Rotate -6 to -2 deg and holds with a 1 deg wobble. Optional "ink bleed" displacement map on the edges, 2 px. |
| L4 | Pixel-sort dissolve in | CRT-native: logo appears as 8 px blocks decoding top to bottom (pixel dissolve, 12 f), screen scanlines wipe over it. |

Recommendation: L1 on the first logo appearance, L3 stamp on the last beat. L2 only if no title glitch already ran near it.

## 7. PACE plan, 300 frames (120 BPM, beat = 15 f)

Camera rule: FOV locked at 30 (no zoom). All moves are real position moves (orbit, truck, crane, dolly) so foreground and background shift against each other. Roll allowed. One optional "vertigo" FOV change only in shot 7.

| Frames | Beat | Shot / what | Text or logo technique | Camera on the real site scene | Audio hit (style) |
|---|---|---|---|---|---|
| 0-11 | pre | Black to dim blurred scene in rounded inset frame | none | Tilt roll +12 deg, high angle, max DOF blur 14 px, exposure 0 to 40 % | Reverse riser starts, vinyl crackle |
| 12-14 | b0.8 | SNAP: full exposure, frame border pops away | none | Roll jumps to +10 deg, sharp | Impact + sub boom (f12) |
| 15-44 | bar1 b1-2 | Establish: grey wall, pink floor, cabinet, floaters at 3 depths | T6 curtain: "COMING" then "SOON" (2 lines, 4 f stagger), lands f30 | Orbit yaw 28 deg to 0, roll +10 to 0, slow crane down 0.4 m. Rack focus from foreground pills (f15) to cabinet (f40). | Kick f15, snare f30, hat roll f37-44 |
| 45-59 | b3 | Hold with idle float and sparkle | "SOON" does T4 hop on beat (f45) | Orbit continues +6 deg yaw, small lateral truck | Kick f45, tom fill f52-59 |
| 56-64 | bar2 b0 | X1 whip-roll to desk CRT | none | Truck +1.2 scene widths, roll to +18, blur 160 px, arrival from the left | Whoosh f50-60, snare f60 |
| 60-104 | bar2 b0-b3 | Desk with pink CRT, cabinet behind, parallax of floaters | T3 slot flip: "MedTech" f68, "& Digital Health" f80; T8 chip under it types the word "Coming Soon" if needed | Dolly in on the cabinet along a gentle arc (45 f, 0.9 m), orbit 14 deg around CRT, rack focus desk-lamp to CRT at f90 | Hat 1/8s, ticks per char f68-92, clap f75, f90 |
| 98-112 | bar2 b3 to bar3 | X2 fly into the CRT with X3 glitch in the last 5 f (f108-112) | none | Fast dolly into CRT, bloom up to 1.2, vignette 0.55 | Rising riser, glitch zap f108, reverse cymbal |
| 105-134 | bar3 b0-b1 | Arrive on CRT glow, resolve to the 3D title environment (white-hot to wall) | T5 scramble decode on kicker "KMIDS HACK 2027" micro line (small, CRT green or pink) | Pull out from the CRT with parallax and 10 deg orbit, DOF resolves f112 to f125 | Drop at f120 (sub drop), snare f135 |
| 135-179 | bar3 b1-bar4 b0 | TITLE: "KMIDS" bevel flips f138-f176, "HACK" slams f150 on the beat, pink "2027" pill pops f165 | T1 for KMIDS (5 chars x 2 f stagger, 16 f), T2 for HACK, bonus pill pop; sheen sweep f170 | Orbit yaw -22 deg to +10 deg around the title (about 40 f), background slightly blurred 6 px, wall grid parallaxes behind | Impact f150 (big), chime f165, rim shot f135 |
| 180-224 | bar4 b0-b2 | Title hold with life, subtitle chip types | T8 chip: "MedTech & Digital Health" f185-f215 (1 char per 2 f, 24 chars is 48 f, so start f180 and speed to 1 per 1.5 f) | Slow dolly with lateral drift (parallax), rack focus from title to floating plus signs and back (f190, f205), small roll +/-2 deg | Typing ticks, tom on f195, hat roll f210-224 |
| 210-224 | b2 | X4 silhouette flood (pink) of the cabinet behind | none | Camera holds and swings 6 deg | Reverse swell, snare f225 |
| 225-254 | bar4 b2 to b4 | Logo: L1 scribble reveal f225-f250 over title blurred in back, pink drop shadow lands f250 | L1 | Orbit around floating logo, DOF background blur 10 px, slow push (dolly) 0.3 m | Marker scratch SFX f225-f249, thud f250 |
| 255-284 | bar5 b0-b1 | END: "COMING SOON" T4 spring plus "KMIDS HACK 2027" small lockup, hearts burst | T4 | Final crane up 0.5 m with orbit +12 deg, vertigo option (FOV 30 to 34 while dolly back) for 20 f | Kick f255, snare f270, clap f270 |
| 270 | b4.5 | Stamp hit (L3) of logo in corner or centre if used | L3 | Shake 8 px | Crash f270 |
| 285-299 | bar5 b3-end | X5 hex iris to white, rounded frame returns, final white hold 3 f | none | Radial blur, camera drifts 3 deg | Reverse cymbal f285, cut to silence f297 |

Beat map for audio (120 BPM): kick on every 15 f; snare on f30, 60, 90, 120, 150, 180, 210, 240, 270 (offbeat 2 and 4 every 30 f); big impacts f12, f150, f270; risers f0-12, f98-112, f210-224, f285-297; whooshes at f50-60, f98-108; typing ticks during T8 and T3 windows.

Notes:
- The overlap rows (f56-64, f98-112, f210-224, f270) are transitions or accent events that sit over the shot rows.
- If cut count looks too busy, drop T3 (slot flip) first, keep T1, T2, T4, T8 plus L1 and X1/X3/X5.
- This replaces the earlier even 45 f shot structure in `coming-soon-storyboard.html` (that storyboard used plain zooms, which the user rejected).
