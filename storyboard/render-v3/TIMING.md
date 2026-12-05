# Teaser v3 timing (1080x1350, 30 fps, 600 f = 20.0 s, silent)

Easing: char flip `cubic-bezier(0.16,1,0.3,1)` (ease-out, slow settle); camera `cubic-bezier(0.65,0,0.35,1)` over the whole piece plus a 33 % Easy Ease dolly (f0-360); exits `cubic-bezier(0.55,0,1,0.45)`.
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

Keyframes rendered: 45, 78, 140, 204, 228, 300, 370, 445, 512, 560, 599 (see keyframes/).
Full render: `bash storyboard/render-v3/render-all.sh` -> storyboard/teaser-v3.mp4
