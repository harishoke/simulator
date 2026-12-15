export type Action =
  | 'accelerate'
  | 'brake'
  | 'left'
  | 'right'
  | 'handbrake'
  | 'gearUp'
  | 'gearDown'
  | 'camera'
  | 'horn'
  | 'headlights'
  | 'indicatorLeft'
  | 'indicatorRight'
  | 'hazard'
  | 'reset'
  | 'pause'
  | 'job'
  | 'lookBack';

const KEY_MAP: Record<string, Action> = {
  KeyW: 'accelerate',
  ArrowUp: 'accelerate',
  KeyS: 'brake',
  ArrowDown: 'brake',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  Space: 'handbrake',
  KeyE: 'gearUp',
  KeyQ: 'gearDown',
  KeyC: 'camera',
  KeyH: 'horn',
  KeyL: 'headlights',
  KeyZ: 'indicatorLeft',
  KeyX: 'indicatorRight',
  KeyJ: 'hazard',
  KeyR: 'reset',
  Escape: 'pause',
  Tab: 'job',
  KeyB: 'lookBack',
};

export class Input {
  private down = new Set<Action>();
  private held = new Set<Action>();
  private padSteer = 0;
  private padThrottle = 0;
  private padBrake = 0;
  private attached = false;

  attach(target: Window): void {
    if (this.attached) return;
    this.attached = true;
    target.addEventListener('keydown', (event) => {
      const action = KEY_MAP[event.code];
      if (!action) return;
      if (event.code === 'Tab' || event.code === 'Space') event.preventDefault();
      if (!this.held.has(action)) this.down.add(action);
      this.held.add(action);
    });
    target.addEventListener('keyup', (event) => {
      const action = KEY_MAP[event.code];
      if (!action) return;
      this.held.delete(action);
    });
    target.addEventListener('blur', () => {
      this.held.clear();
      this.down.clear();
    });
  }

  update(): void {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads && pads[0] ? pads[0] : null;
    if (!pad) {
      this.padSteer = 0;
      this.padThrottle = 0;
      this.padBrake = 0;
      return;
    }
    const steerAxis = pad.axes.length > 0 ? pad.axes[0] : 0;
    this.padSteer = Math.abs(steerAxis) > 0.12 ? steerAxis : 0;
    const throttleAxis = pad.buttons[7]?.value ?? 0;
    const brakeAxis = pad.buttons[6]?.value ?? 0;
    this.padThrottle = throttleAxis > 0.08 ? throttleAxis : 0;
    this.padBrake = brakeAxis > 0.08 ? brakeAxis : 0;
    const pressed = (index: number): boolean => pad.buttons[index]?.pressed ?? false;
    if (pressed(0)) this.held.add('handbrake');
    else this.held.delete('handbrake');
    if (pressed(12)) this.held.add('accelerate');
    if (pressed(13)) this.held.add('brake');
    if (pressed(5)) this.down.add('gearUp');
    if (pressed(4)) this.down.add('gearDown');
    if (pressed(9)) this.down.add('pause');
    if (pressed(3)) this.down.add('camera');
    if (pressed(2)) this.down.add('horn');
  }

  isDown(action: Action): boolean {
    return this.held.has(action);
  }

  justPressed(action: Action): boolean {
    return this.down.has(action);
  }

  get throttle(): number {
    return this.isDown('accelerate') ? 1 : this.padThrottle;
  }

  get brake(): number {
    return this.isDown('brake') ? 1 : this.padBrake;
  }

  get steer(): number {
    const keyboard = (this.isDown('right') ? 1 : 0) - (this.isDown('left') ? 1 : 0);
    if (keyboard !== 0) return keyboard;
    return this.padSteer;
  }

  endFrame(): void {
    this.down.clear();
  }
}
