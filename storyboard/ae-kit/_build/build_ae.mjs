// Bundles the REAL src/components/site/hero-scene.tsx (read-only) + an export entry into harness/bundle_ae.js.
// Load-time patch (in memory only): exposes scene objects and forces the CRTs to the HACK logo state.
import esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';
const here = path.dirname(new URL(import.meta.url).pathname);
const repo = path.resolve(here, '../../..');
const sceneFile = path.join(repo, 'src/components/site/hero-scene.tsx');
const patch = {
  name: 'hero-hooks',
  setup(b) {
    b.onLoad({ filter: /hero-scene\.tsx$/ }, () => {
      let s = fs.readFileSync(sceneFile, 'utf8');
      const rep = (a, c) => { if (!s.includes(a)) throw new Error('patch anchor missing: ' + a); s = s.replace(a, c); };
      rep('const CENTRE = new Vector3(0, 1.25, 0);', 'const CENTRE = new Vector3(0, 1.25, 0);\n    (window as any).__heroPts = { rig, desk, cabinet, cable, blobA, blobB, wall, floor, key, rim, fill, MID_SCREEN, NORMAL, CENTRE, floaters, scene, renderer, S, camera };');
      rep('return { left, right, mid, gl, gr, gm };', 'if ((window as any).__forceHack) return { left: { kind: "hack" } as Content, right: { kind: "eq" } as Content, mid: { kind: "hack" } as Content, gl: 0, gr: 0, gm: 0 };\n      return { left, right, mid, gl, gr, gm };');
      rep('      renderer.render(scene, camera);\n    }', '      (window as any).__heroHook?.(camera);\n      renderer.render(scene, camera);\n    }');
      return { contents: s, loader: 'tsx' };
    });
  },
};
await esbuild.build({
  entryPoints: [path.join(here, 'ae_entry.tsx')],
  bundle: true, format: 'iife', outfile: path.join(here, 'harness/bundle_ae.js'),
  jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' },
  nodePaths: [path.join(repo, 'node_modules')], plugins: [patch], logLevel: 'info',
});
