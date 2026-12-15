import type { Vehicle } from '../vehicle/vehicle';
import type { MapBlip, MapTarget, Minimap } from './minimap';
import { fmtLkr } from '../core/math';

export type GameMode = 'free' | 'delivery' | 'trial' | 'collect';

export interface HudView {
  vehicle: Vehicle;
  minimap: Minimap;
  blips: MapBlip[];
  target: MapTarget | null;
  clock: string;
  roadName: string;
  limit: number;
  cash: number;
  stars: number;
  points: number;
  signal: string | null;
  signalDistance: number;
  indLeft: boolean;
  indRight: boolean;
  hazard: boolean;
  headlights: boolean;
  damage: number;
  mode: GameMode;
  jobTitle: string;
  jobDetail: string;
  jobTimer: string;
  fps: number;
}

const MODE_LABEL: Record<GameMode, string> = {
  free: 'Free Roam',
  delivery: 'Delivery Run',
  trial: 'Time Trial',
  collect: 'Tea Crate Hunt',
};

const HUD_MARKUP = `
<div class="hud" id="hud">
  <div class="hud-top">
    <div class="card job-card">
      <div class="job-mode" id="job-mode">Free Roam</div>
      <div class="job-title" id="job-title">Colombo, Sri Lanka</div>
      <div class="job-detail" id="job-detail">Keep left. Watch the signals.</div>
      <div class="job-timer" id="job-timer"></div>
    </div>
    <div class="feed" id="feed"></div>
    <div class="card status-card">
      <div class="clock" id="clock">08:24</div>
      <div class="road" id="road">Galle Road</div>
      <div class="rating" id="rating">★★★★★</div>
      <div class="cash" id="cash">Rs 48,500</div>
      <div class="meta"><span id="points">0</span> points <span class="dot">·</span> <span id="fps">60</span> fps</div>
    </div>
  </div>

  <div class="signal-banner" id="signal-banner"></div>

  <div class="hud-bottom">
    <div class="map-wrap">
      <div class="map-slot" id="map-slot"></div>
      <div class="card law-card">
        <div class="law-head">Recent incidents</div>
        <ul class="law-list" id="law-list"><li class="law-empty">Clean record. Ayubowan.</li></ul>
      </div>
    </div>
    <div class="card speedo">
      <div class="speed-row"><span id="speed">0</span><span class="unit">km/h</span></div>
      <div class="rpm"><i id="rpm-bar"></i></div>
      <div class="gear-row">
        <span class="gear" id="gear">N</span>
        <span class="gear-cap">GEAR</span>
        <span class="abs" id="abs">ABS</span>
      </div>
      <div class="indicators">
        <span class="ind" id="ind-left">◀</span>
        <span class="ind" id="ind-right">▶</span>
      </div>
      <div class="damage"><i id="damage-bar"></i></div>
    </div>
  </div>

  <div class="hints" id="hints">
    <span><b>W A S D</b> drive</span>
    <span><b>Space</b> handbrake</span>
    <span><b>C</b> camera</span>
    <span><b>H</b> horn</span>
    <span><b>Esc</b> menu</span>
  </div>
</div>
<div class="overlay" id="overlay"></div>
`;

export class Hud {
  private overlay: HTMLElement;
  private el: Record<string, HTMLElement> = {};

  constructor(root: HTMLElement, minimap: Minimap) {
    root.innerHTML = HUD_MARKUP;
    const pick = (id: string): HTMLElement => {
      const node = root.querySelector<HTMLElement>(`#${id}`);
      if (!node) throw new Error(`missing hud node ${id}`);
      return node;
    };
    for (const id of [
      'hud',
      'job-mode',
      'job-title',
      'job-detail',
      'job-timer',
      'feed',
      'clock',
      'road',
      'rating',
      'cash',
      'points',
      'fps',
      'signal-banner',
      'map-slot',
      'law-list',
      'speed',
      'rpm-bar',
      'gear',
      'abs',
      'ind-left',
      'ind-right',
      'damage-bar',
      'hints',
    ]) {
      this.el[id] = pick(id);
    }
    this.overlay = pick('overlay');
    this.el['map-slot'].appendChild(minimap.canvas);
  }

  setVisible(visible: boolean): void {
    this.el['hud'].classList.toggle('hidden', !visible);
  }

  notify(title: string, detail: string, tone: 'fine' | 'reward' | 'info' | 'warn' = 'info'): void {
    const item = document.createElement('div');
    item.className = `feed-item ${tone}`;
    item.innerHTML = `<strong>${title}</strong><span>${detail}</span>`;
    this.el['feed'].prepend(item);
    setTimeout(() => item.classList.add('leaving'), 4200);
    setTimeout(() => item.remove(), 5000);
    while (this.el['feed'].children.length > 5) this.el['feed'].lastElementChild?.remove();
  }

  update(dt: number, view: HudView): void {
    const vehicle = view.vehicle;
    const speed = Math.round(vehicle.speedKmh);
    this.el['speed'].textContent = String(speed);
    this.el['speed'].style.color = speed > view.limit + (view.limit ? 6 : 999) ? '#ff6b5a' : '';
    this.el['gear'].textContent = vehicle.gearLabel;
    this.el['rpm-bar'].style.width = `${Math.min(100, (vehicle.rpm / 7200) * 100)}%`;
    this.el['abs'].classList.toggle('on', vehicle.absActive);
    this.el['ind-left'].classList.toggle('on', view.indLeft || view.hazard);
    this.el['ind-right'].classList.toggle('on', view.indRight || view.hazard);
    this.el['damage-bar'].style.width = `${Math.round(vehicle.damage * 100)}%`;
    this.el['clock'].textContent = view.clock;
    this.el['road'].textContent = view.roadName || 'Off road';
    this.el['rating'].textContent = '★'.repeat(view.stars) + '☆'.repeat(Math.max(0, 5 - view.stars));
    this.el['cash'].textContent = fmtLkr(view.cash);
    this.el['points'].textContent = String(view.points);
    this.el['fps'].textContent = String(view.fps);
    this.el['job-mode'].textContent = MODE_LABEL[view.mode];
    this.el['job-title'].textContent = view.jobTitle;
    this.el['job-detail'].textContent = view.jobDetail;
    this.el['job-timer'].textContent = view.jobTimer;

    const banner = this.el['signal-banner'];
    if (view.signal && view.signal !== 'green' && view.signal !== 'flashing' && view.signalDistance < 45) {
      banner.textContent = view.signal === 'red' ? 'RED LIGHT — STOP' : 'AMBER — STOP IF SAFE';
      banner.className = `signal-banner show ${view.signal}`;
    } else if (view.signal === 'flashing' && view.signalDistance < 40) {
      banner.textContent = 'FLASHING AMBER — GIVE WAY';
      banner.className = 'signal-banner show flashing';
    } else {
      banner.className = 'signal-banner';
    }

    view.minimap.render(vehicle, view.blips, view.target, view.limit);
    void dt;
  }

  setIncidents(items: { text: string; fine: number }[]): void {
    const list = this.el['law-list'];
    if (items.length === 0) {
      list.innerHTML = '<li class="law-empty">Clean record. Ayubowan.</li>';
      return;
    }
    list.innerHTML = items
      .slice(0, 4)
      .map((item) => `<li><span>${item.text}</span><b>${item.fine > 0 ? fmtLkr(item.fine) : '—'}</b></li>`)
      .join('');
  }

  showOverlay(html: string): void {
    this.overlay.innerHTML = `<div class="panel">${html}</div>`;
    this.overlay.classList.add('show');
  }

  hideOverlay(): void {
    this.overlay.classList.remove('show');
    this.overlay.innerHTML = '';
  }

  get overlayVisible(): boolean {
    return this.overlay.classList.contains('show');
  }

  bind(selector: string, handler: () => void): void {
    const node = this.overlay.querySelector<HTMLElement>(selector);
    if (node) node.addEventListener('click', handler);
  }

  mainMenu(onPick: (mode: GameMode) => void): void {
    this.showOverlay(`
      <div class="menu">
        <div class="crest">සෙරෙන්දිබ්</div>
        <h1>Serendib Drive</h1>
        <p class="tagline">Open-world driving across Sri Lanka — keep left, mind the tuk-tuks, obey the signals.</p>
        <div class="mode-grid">
          <button class="mode" data-mode="free">
            <span class="mode-name">Free Roam</span>
            <span class="mode-desc">The whole island, no clock. Colombo to Nuwara Eliya.</span>
          </button>
          <button class="mode" data-mode="delivery">
            <span class="mode-name">Delivery Run</span>
            <span class="mode-desc">Pick up and deliver on time. Fines eat your pay.</span>
          </button>
          <button class="mode" data-mode="trial">
            <span class="mode-name">Time Trial</span>
            <span class="mode-desc">Ten checkpoints around the city against the clock.</span>
          </button>
          <button class="mode" data-mode="collect">
            <span class="mode-name">Tea Crate Hunt</span>
            <span class="mode-desc">Gather crates scattered along the roads.</span>
          </button>
        </div>
        <div class="menu-foot">
          <div class="keys">
            <span><b>W A S D</b> drive</span><span><b>Space</b> handbrake</span><span><b>Q / E</b> gears</span>
            <span><b>C</b> camera</span><span><b>Z / X</b> indicators</span><span><b>L</b> lights</span>
            <span><b>B</b> look back</span><span><b>Tab</b> new job</span><span><b>Esc</b> pause</span>
          </div>
          <div class="law-note">
            Sri Lankan rules: drive on the left · 56 km/h in built-up areas · 72 km/h in the countryside ·
            100 km/h on expressways · stop at red · no overtaking across a continuous line.
          </div>
        </div>
      </div>
    `);
    for (const button of this.overlay.querySelectorAll<HTMLElement>('.mode')) {
      button.addEventListener('click', () => onPick(button.dataset.mode as GameMode));
    }
  }

  pauseMenu(callbacks: { resume: () => void; restart: () => void; menu: () => void; mute: () => void }): void {
    this.showOverlay(`
      <div class="menu compact">
        <h2>Paused</h2>
        <div class="stack">
          <button class="action" id="resume">Resume driving</button>
          <button class="action ghost" id="restart">Restart at start point</button>
          <button class="action ghost" id="mute">Toggle sound</button>
          <button class="action ghost" id="menu">Main menu</button>
        </div>
        <div class="law-note">
          Fines: red light ${fmtLkr(5000)} · wrong side ${fmtLkr(3500)} · crossing a continuous line ${fmtLkr(3000)} ·
          speeding from ${fmtLkr(1500)} · pedestrian ${fmtLkr(10000)}.
        </div>
      </div>
    `);
    this.bind('#resume', callbacks.resume);
    this.bind('#restart', callbacks.restart);
    this.bind('#menu', callbacks.menu);
    this.bind('#mute', callbacks.mute);
  }

  results(title: string, rows: [string, string][], onAgain: () => void, onMenu: () => void): void {
    this.showOverlay(`
      <div class="menu compact">
        <h2>${title}</h2>
        <table class="results">
          ${rows.map(([key, value]) => `<tr><td>${key}</td><td>${value}</td></tr>`).join('')}
        </table>
        <div class="stack">
          <button class="action" id="again">Drive again</button>
          <button class="action ghost" id="menu">Main menu</button>
        </div>
      </div>
    `);
    this.bind('#again', onAgain);
    this.bind('#menu', onMenu);
  }
}
