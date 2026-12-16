import { Engine } from './core/engine';
import { World } from './world/world';
import { parseOsmData, type OsmData } from './world/osmdata';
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

function fail(message: string): void {
  if (!bootElement) return;
  bootElement.innerHTML = `
    <div class="boot-card">
      <div class="boot-crest">සෙරෙන්දිබ්</div>
      <h1>Serendib Drive</h1>
      <p class="boot-sub">${message}</p>
      <p class="law-note">This simulator needs WebGL 2. Try an up-to-date Chrome, Edge, Firefox or Safari.</p>
    </div>`;
}

async function loadOsmData(status: (message: string) => void): Promise<OsmData> {
  status('Downloading OpenStreetMap extract...');
  const response = await fetch(`${import.meta.env.BASE_URL}data/colombo.osm.json.gz`);
  if (!response.ok) throw new Error(`osm extract: HTTP ${response.status}`);
  if (!response.body) throw new Error('osm extract: empty body');
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
  status('Decoding streets and buildings...');
  const text = await new Response(stream).text();
  return parseOsmData(JSON.parse(text));
}

async function boot(): Promise<void> {
  if (!canvas || !uiRoot) {
    fail('The page did not load correctly.');
    return;
  }

  let engine: Engine;
  try {
    engine = new Engine(canvas);
  } catch (error) {
    fail(`WebGL could not start: ${String(error)}`);
    return;
  }

  let osm: OsmData;
  try {
    osm = await loadOsmData(setStatus);
  } catch (error) {
    fail(`Could not load the map data: ${String(error)}`);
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
