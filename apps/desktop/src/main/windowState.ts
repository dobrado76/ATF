import fs from 'node:fs';
import path from 'node:path';
import { app, screen, type BrowserWindow, type Rectangle } from 'electron';

export type PersistedWindowState = {
  x: number;
  y: number;
  width: number;
  height: number;
  isMaximized: boolean;
};

const DEFAULT_STATE: PersistedWindowState = {
  x: 0,
  y: 0,
  width: 1440,
  height: 960,
  isMaximized: false,
};

const MIN_WIDTH = 1100;
const MIN_HEIGHT = 720;
const SAVE_DEBOUNCE_MS = 250;

function statePath(): string {
  return path.join(app.getPath('userData'), 'window-state.json');
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function readState(): PersistedWindowState {
  try {
    const file = statePath();
    if (!fs.existsSync(file)) return { ...DEFAULT_STATE };
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<PersistedWindowState>;
    const width = Number(raw.width);
    const height = Number(raw.height);
    const x = Number(raw.x);
    const y = Number(raw.y);
    return {
      x: Number.isFinite(x) ? Math.round(x) : DEFAULT_STATE.x,
      y: Number.isFinite(y) ? Math.round(y) : DEFAULT_STATE.y,
      width: Number.isFinite(width)
        ? Math.round(clamp(width, MIN_WIDTH, 10_000))
        : DEFAULT_STATE.width,
      height: Number.isFinite(height)
        ? Math.round(clamp(height, MIN_HEIGHT, 10_000))
        : DEFAULT_STATE.height,
      isMaximized: raw.isMaximized === true,
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

function writeState(state: PersistedWindowState): void {
  try {
    const file = statePath();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  } catch {
    // Window geometry is best-effort; never block quit on a write failure.
  }
}

/**
 * Keep the window fully visible on some display. If the saved monitor is gone
 * (dock changes, laptop undock), center on the nearest work area instead.
 */
function fitToVisibleDisplay(state: PersistedWindowState): Rectangle {
  const displays = screen.getAllDisplays();
  const width = clamp(state.width, MIN_WIDTH, 10_000);
  const height = clamp(state.height, MIN_HEIGHT, 10_000);
  const bounds: Rectangle = { x: state.x, y: state.y, width, height };

  const fullyVisible = displays.some((display) => {
    const area = display.workArea;
    return (
      bounds.x >= area.x &&
      bounds.y >= area.y &&
      bounds.x + bounds.width <= area.x + area.width &&
      bounds.y + bounds.height <= area.y + area.height
    );
  });
  if (fullyVisible) return bounds;

  const nearest = screen.getDisplayNearestPoint({ x: state.x, y: state.y }).workArea;
  return {
    x: nearest.x + Math.max(0, Math.floor((nearest.width - width) / 2)),
    y: nearest.y + Math.max(0, Math.floor((nearest.height - height) / 2)),
    width: Math.min(width, nearest.width),
    height: Math.min(height, nearest.height),
  };
}

export function loadWindowOptions(): {
  x?: number;
  y?: number;
  width: number;
  height: number;
  isMaximized: boolean;
} {
  const saved = readState();
  const fitted = fitToVisibleDisplay(saved);
  return {
    x: fitted.x,
    y: fitted.y,
    width: fitted.width,
    height: fitted.height,
    isMaximized: saved.isMaximized,
  };
}

/**
 * Persist normal (non-maximized) bounds and the maximized flag across sessions.
 * Call once after BrowserWindow creation.
 */
export function trackWindowState(win: BrowserWindow): void {
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let normalBounds = win.getBounds();

  const persist = (): void => {
    writeState({
      x: normalBounds.x,
      y: normalBounds.y,
      width: Math.max(MIN_WIDTH, normalBounds.width),
      height: Math.max(MIN_HEIGHT, normalBounds.height),
      isMaximized: win.isMaximized(),
    });
  };

  const schedulePersist = (): void => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      persist();
    }, SAVE_DEBOUNCE_MS);
  };

  const captureNormalBounds = (): void => {
    if (!win.isMaximized() && !win.isMinimized() && !win.isFullScreen()) {
      normalBounds = win.getBounds();
    }
  };

  win.on('resize', () => {
    captureNormalBounds();
    schedulePersist();
  });
  win.on('move', () => {
    captureNormalBounds();
    schedulePersist();
  });
  win.on('maximize', schedulePersist);
  win.on('unmaximize', () => {
    captureNormalBounds();
    schedulePersist();
  });
  win.on('close', () => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    captureNormalBounds();
    persist();
  });
}
