import { createRoot } from 'react-dom/client';
import HeroScene from '../../src/components/site/hero-scene';
const fonts = { title: 'Humane, Impact, sans-serif', pixel: 'Upheaval, monospace', label: 'MNCharcoal, sans-serif', sans: 'sans-serif' };
createRoot(document.getElementById('stage')!).render(
  <HeroScene fonts={fonts} onReady={(api) => { (window as any).__heroApi = api; }} onFail={() => { (window as any).__heroFail = true; }} />
);
