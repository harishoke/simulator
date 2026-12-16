import { Engine } from './core/engine';
import { World } from './world/world';
import type { OsmData } from './world/osmdata';
import { decodeOsmBinary } from './world/osmbin';
import mapUrl from '../assets/maps/colombo.osm.bin?url';
import { Game } from './game/game';

const bootElement = document.getElementById('boot');
const statusElement = document.getElementById('boot-status');
const canvas = document.getElementById('scene') as HTMLCanvasElement | null;
const uiRoot = document.getElementById('ui');

function setStatus(message: string): void {
  if (statusElement) statusElement.textContent = message;
}

function frame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

function fail(title: string, detail = '', hint = ''): void {
  if (!bootElement) return;
  bootElement.classList.remove('done');
  bootElement.innerHTML = `
    <div class="boot-card">
      <div class="boot-crest">සෙරෙන්දිබ්</div>
      <h1>Serendib Drive</h1>
      <p class="boot-sub">${title}</p>
      <pre class="boot-detail">${detail.replace(/</g, '&lt;')}</pre>
      <p class="law-note">${hint}</p>
      <button class="action" id="boot-retry">Try again</button>
    </div>`;
  const retry = document.getElementById('boot-retry');
  if (retry) retry.addEventListener('click', () => window.location.reload());
}

async function fetchBytes(url: string, retries = 2): Promise<ArrayBuffer> {
  let lastError: unknown = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, { cache: 'force-cache' });
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
      return await response.arrayBuffer();
    } catch (error) {
      lastError = error;
      await new Promise((resolve) => setTimeout(resolve, 250 * (attempt + 1)));
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

async function loadOsmData(status: (message: string) => void): Promise<OsmData> {
  status('Downloading the Colombo map (5.5 MB)...');
  const bytes = await fetchBytes(mapUrl);
  status('Decoding streets and buildings...');
  return decodeOsmBinary(bytes);
}

async function probeUrl(url: string): Promise<string> {
  try {
    const response = await fetch(url, { method: 'GET', cache: 'no-store' });
    const blob = await response.blob();
    return `HTTP ${response.status}, ${blob.size} bytes, ${blob.type || 'no content-type'}`;
  } catch (error) {
    return `request failed: ${String(error)}`;
  }
}

async function boot(): Promise<void> {
  if (!canvas || !uiRoot) {
    fail('The page did not load correctly', 'missing #scene or #ui', 'Reload the page.');
    return;
  }

  let engine: Engine;
  try {
    engine = new Engine(canvas);
  } catch (error) {
    fail(
      'WebGL 2 could not start',
      String(error),
      'Chrome, Edge, Firefox or Safari with hardware acceleration enabled is required. In Chrome check chrome://gpu.',
    );
    return;
  }

  let osm: OsmData;
  try {
    osm = await loadOsmData(setStatus);
  } catch (error) {
    const attempted = new URL(mapUrl, document.baseURI).href;
    const probe = await probeUrl(attempted);
    fail(
      'Could not load the map data',
      `${String(error)}\nattempted: ${attempted}\nresult: ${probe}\npage: ${document.baseURI}`,
      document.location.protocol === 'file:'
        ? 'You opened index.html directly from disk. Browsers block file:// fetches, so run `npm run dev` and open the printed http://localhost address instead.'
        : 'Open the browser dev tools (F12) → Network, reload, and look at the request for the .json.gz file. A 404 means the file is missing from the build, a failed request means the dev server is not serving it.',
    );
    return;
  }

  setStatus('Building Colombo...');
  await frame();
  await frame();

  const world = new World(engine.scene, (message) => setStatus(`${message}...`), osm);
  setStatus('Starting the engine...');
  await frame();

  const game = new Game(engine.scene, world, uiRoot);
  game.update(0.016);
  engine.render(game.camera);

  if (bootElement) {
    bootElement.classList.add('done');
    setTimeout(() => bootElement.remove(), 700);
  }

  let last = performance.now();
  const loop = (now: number): void => {
    const dt = Math.min(0.05, Math.max(0.0005, (now - last) / 1000));
    last = now;
    game.update(dt);
    engine.render(game.camera);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  window.addEventListener('resize', () => {
    engine.setSize(window.innerWidth, window.innerHeight);
    game.camera.aspect = window.innerWidth / Math.max(1, window.innerHeight);
    game.camera.updateProjectionMatrix();
  });
}

void boot();
