# Teaser v3 timing (1080x1350, 30 fps, 600 f = 20.0 s, silent)

Easing: char flip `cubic-bezier(0.16,1,0.3,1)` (ease-out, slow settle); camera: one continuous Catmull-Rom path through the keys below, each segment timed with a 65/35 mix of Easy Ease (0.33,0,0.67,1) and linear (slows near each key without stopping), first segment ease-in-out (0.65,0,0.35,1), last ease-out; exits `cubic-bezier(0.55,0,1,0.45)`.
Flip: per char rotateX -90 to 0 deg, perspective 1100 px, 22 f per char.

| Beat | In (anim) | Fully settled | Hold | Out |
|---|---|---|---|---|
| Fade from navy + establishing (slow orbit/dolly, DOF clears) | f0-30 | f30 | f30-60 (scene alone to f60) | - |
| "COMING SOON" top, 1 line, stagger 3 f | f60-112 | f112 | f112-172 (60 f, 2.0 s) | fade/rise f172-190 |
| HACK logo top (opacity, 0.96 to 1 uniform scale, white glow) | f190-226 | f226 | stays to end | - |
| "KMIDS HACK 2027" under logo, stagger 2.5 f | f208-265 | f265 | f265-327 (62 f, 2.1 s) | f327-343 |
| "MedTech & Digital Health" 1 line, stagger 2 f | f346-414 | f414 | f414-476 (62 f, 2.1 s) | f476-492 |
| End: logo + "COMING SOON", stagger 2.5 f | f496-543 | f543 | f543-599 (57 f, 1.9 s) | none |
| Heart burst (7 hearts, small radius, ease-out) | f512-572 | f572 | to f599 (gentle bob) | none |


Layout: logo 430 px wide at y 200; COMING SOON (first beat) 300 px at y 280; text under logo at y 411 to 423 (KMIDS HACK 2027 178 px, MedTech 156 px, end COMING SOON 236 px).

## Camera keys (inspired by the reference: high wide, level frontal, straight push into the screen, then slide across the details)

| Frame | Shot |
|---|---|
| 0 | High three-quarter wide of the whole machine (starts at rest) |
| 110 | Level frontal wide |
| 200 | Straight-on push towards the middle CRT, with the keypads in the foreground |
| 265 | Close on the HACK logo CRT |
| 340 | Slide right: EQ bars screen, toggles, printer |
| 410 | Cross over to the desk CRT with the crest |
| 470 | Slow push on the crest, side screens and keyboard |
| 560 | Ease back out to the hero wide (cable, desk, floaters) |
| 599 | Settles at rest |

Keyframes rendered: 45, 95, 150, 215, 250, 300, 345, 380, 430, 460, 500, 545, 599 (see keyframes/).
Full render: `bash storyboard/render-v3/render-all.sh` -> storyboard/teaser-v3.mp4
