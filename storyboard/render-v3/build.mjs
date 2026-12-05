// Bundles the REAL src/components/site/hero-scene.tsx (read-only) into harness/bundle.js.
// A load-time plugin injects two hooks into the in-memory copy (src is never written):
//  1) window.__heroPts gets the rig, desk and key points once the scene is built,
//  2) window.__heroHook(camera) runs right before renderer.render, so the harness owns the camera.
import esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';
const here = path.dirname(new URL(import.meta.url).pathname);
const repo = path.resolve(here, '../..');
const sceneFile = path.join(repo, 'src/components/site/hero-scene.tsx');
const patch = {
  name: 'hero-hooks',
  setup(b) {
    b.onLoad({ filter: /hero-scene\.tsx$/ }, () => {
      let s = fs.readFileSync(sceneFile, 'utf8');
      const rep = (a, c) => { if (!s.includes(a)) throw new Error('patch anchor missing: ' + a); s = s.replace(a, c); };
      rep('const CENTRE = new Vector3(0, 1.25, 0);', 'const CENTRE = new Vector3(0, 1.25, 0);\n    (window as any).__heroPts = { rig, desk, cabinet, MID_SCREEN, NORMAL, CENTRE, floaters, scene, renderer, S };');
      rep('      renderer.render(scene, camera);\n    }', '      (window as any).__heroHook?.(camera);\n      renderer.render(scene, camera);\n    }');
      return { contents: s, loader: 'tsx' };
    });
  },
};
await esbuild.build({
  entryPoints: [path.join(here, 'entry.tsx')],
  bundle: true, format: 'iife', outfile: path.join(here, 'harness/bundle.js'),
  jsx: 'automatic', define: { 'process.env.NODE_ENV': '"production"' },
  nodePaths: [path.join(repo, 'node_modules')], plugins: [patch], logLevel: 'info',
});
