interface FakeGradient {
  addColorStop: (offset: number, color: string) => void;
}

class FakeContext {
  fillStyle = '#000';
  strokeStyle = '#000';
  lineWidth = 1;
  font = '10px sans-serif';
  textAlign = 'left';
  textBaseline = 'top';
  globalAlpha = 1;

  clearRect(): void {}
  fillRect(): void {}
  strokeRect(): void {}
  beginPath(): void {}
  closePath(): void {}
  moveTo(): void {}
  lineTo(): void {}
  bezierCurveTo(): void {}
  quadraticCurveTo(): void {}
  arc(): void {}
  fill(): void {}
  stroke(): void {}
  save(): void {}
  restore(): void {}
  translate(): void {}
  rotate(): void {}
  scale(): void {}
  clip(): void {}
  fillText(): void {}
  strokeText(): void {}
  setTransform(): void {}
  drawImage(): void {}
  putImageData(): void {}
  measureText(text: string): { width: number } {
    return { width: text.length * 6 };
  }
  createRadialGradient(): FakeGradient {
    return { addColorStop: () => {} };
  }
  createLinearGradient(): FakeGradient {
    return { addColorStop: () => {} };
  }
  createPattern(): null {
    return null;
  }
  getImageData(_x: number, _y: number, width: number, height: number): { data: Uint8ClampedArray } {
    return { data: new Uint8ClampedArray(width * height * 4) };
  }
}

class FakeCanvas {
  width = 256;
  height = 256;
  style: Record<string, string> = {};
  getContext(): FakeContext {
    return new FakeContext();
  }
  addEventListener(): void {}
  removeEventListener(): void {}
  appendChild(): void {}
  getBoundingClientRect(): { left: number; top: number; width: number; height: number } {
    return { left: 0, top: 0, width: this.width, height: this.height };
  }
}

const documentStub = {
  createElement(tag: string): FakeCanvas {
    void tag;
    return new FakeCanvas();
  },
  createElementNS(_ns: string, tag: string): FakeCanvas {
    void tag;
    return new FakeCanvas();
  },
  getElementById(): null {
    return null;
  },
  addEventListener(): void {},
};

const globals = globalThis as unknown as Record<string, unknown>;
globals.document = documentStub;
globals.window = {
  devicePixelRatio: 1,
  innerWidth: 1280,
  innerHeight: 720,
  addEventListener: () => {},
  removeEventListener: () => {},
};
if (!('navigator' in globals) || !globals.navigator) {
  Object.defineProperty(globals, 'navigator', { value: { getGamepads: () => [] }, configurable: true });
}
globals.self = globals;
