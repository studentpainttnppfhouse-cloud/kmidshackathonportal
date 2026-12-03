import { createRoot } from 'react-dom/client';
import HeroScene from '../../../src/components/site/hero-scene';
const fonts = { title: 'Humane, Impact, sans-serif', pixel: 'Upheaval, monospace', label: 'MNCharcoal, sans-serif', sans: 'sans-serif' };
createRoot(document.getElementById('stage')!).render(
  <HeroScene fonts={fonts} onReady={(api) => { (window as any).__heroApi = api; }} onFail={() => { (window as any).__heroFail = true; }} />
);
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { Scene, Object3D, Mesh, Sprite, Points } from 'three';
// Export helpers: clone objects in WORLD space into a fresh scene so every GLB shares one coordinate system.
(window as any).__exportGLB = async (names: string[]) => {
  const P = (window as any).__heroPts;
  const out = new Scene();
  const dropped: string[] = [];
  for (const n of names) {
    const src: Object3D = n.startsWith('floaters') ? P.floaters.group : P[n];
    src.updateMatrixWorld(true);
    const c = src.clone(true);
    src.matrixWorld.decompose(c.position, c.quaternion, c.scale);
    c.name = n;
    const kill: Object3D[] = [];
    c.traverse((o) => { if ((o as Sprite).isSprite || (o as Points).isPoints) kill.push(o); });
    kill.forEach((o) => { dropped.push(o.type); o.parent?.remove(o); });
    out.add(c);
  }
  const ab: ArrayBuffer = await new Promise((res, rej) => new GLTFExporter().parse(out, (r) => res(r as ArrayBuffer), rej, { binary: true, maxTextureSize: 2048 }));
  // validate by reimport
  const g: any = await new Promise((res, rej) => new GLTFLoader().parse(ab.slice(0), '', res, rej));
  let meshes = 0; g.scene.traverse((o: any) => { if ((o as Mesh).isMesh) meshes++; });
  const bytes = new Uint8Array(ab); let bin = ''; for (let i = 0; i < bytes.length; i += 32768) bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + 32768)));
  return { b64: btoa(bin), meshes, dropped: dropped.length, textures: g.parser.json.images?.length || 0 };
};
