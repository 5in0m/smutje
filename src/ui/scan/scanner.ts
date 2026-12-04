// Camera scanner: the browser's BarcodeDetector, else the ponyfill loaded on the first scan with its WebAssembly from the own server; at most 5 frames a second, camera off when the view goes away or hides (ADR-026).
import { ZXING_WASM_PATH } from './wasm-path.ts';

export const SCAN_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'qr_code'] as const;
/** At most 5 frames a second. */
export const FRAME_MS = 200;
/** The same code again within this time counts once. */
export const REPEAT_MS = 2000;

interface Detector {
  detect(source: HTMLVideoElement): Promise<readonly { rawValue: string }[]>;
}
interface DetectorClass {
  new (options: { formats: string[] }): Detector;
  getSupportedFormats(): Promise<readonly string[]>;
}

let detector: Promise<Detector> | undefined;

/** The browser's own detector, if it reads every needed format. */
async function nativeDetector(): Promise<Detector | undefined> {
  const native = (globalThis as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
  if (native === undefined) return undefined;
  const supported = await native.getSupportedFormats().catch((): readonly string[] => []);
  if (!SCAN_FORMATS.every((format) => supported.includes(format))) return undefined;
  return new native({ formats: [...SCAN_FORMATS] });
}

async function ponyfillDetector(): Promise<Detector> {
  const { BarcodeDetector, prepareZXingModule } = await import('barcode-detector/ponyfill');
  prepareZXingModule({
    overrides: {
      locateFile: (path: string, prefix: string) =>
        path.endsWith('.wasm') ? ZXING_WASM_PATH : prefix + path,
    },
  });
  return new BarcodeDetector({ formats: [...SCAN_FORMATS] });
}

function loadDetector(): Promise<Detector> {
  detector ??= nativeDetector().then((native) => native ?? ponyfillDetector());
  return detector;
}

/** Whether this page may ask for a camera at all: https or localhost, and a browser with getUserMedia. */
export function cameraPossible(scope: {
  isSecureContext: boolean;
  navigator: { mediaDevices?: { getUserMedia?: unknown } };
}): boolean {
  return scope.isSecureContext && typeof scope.navigator.mediaDevices?.getUserMedia === 'function';
}

/** Lets a code through once, and again only after `REPEAT_MS` or after another code. */
export function repeatFilter(now: () => number): (code: string) => boolean {
  let last: { code: string; at: number } | undefined;
  return (code) => {
    const at = now();
    const again = last?.code === code && at - last.at < REPEAT_MS;
    last = { code, at };
    return !again;
  };
}

export interface Scanner {
  stop(): void;
}

/**
 * Starts the back camera in `video` and calls `onCode` with each raw value read.
 * Resolves to `no-camera` when there is none or it is refused.
 */
export async function startScanner(
  video: HTMLVideoElement,
  onCode: (raw: string) => void,
): Promise<Scanner | 'no-camera'> {
  if (!cameraPossible(globalThis)) return 'no-camera';
  let stream: MediaStream | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const fresh = repeatFilter(() => performance.now());

  const release = (): void => {
    clearTimeout(timer);
    stream?.getTracks().forEach((track) => {
      track.stop();
    });
    stream = undefined;
    video.srcObject = null;
  };
  const open = async (): Promise<boolean> => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
    } catch {
      return false;
    }
    if (stopped) {
      release();
      return true;
    }
    video.srcObject = stream;
    await video.play().catch(() => undefined);
    const read = await loadDetector();
    const tick = async (): Promise<void> => {
      if (stopped || stream === undefined) return;
      if (video.readyState >= 2) {
        const found = await read.detect(video).catch(() => []);
        for (const { rawValue } of found) if (fresh(rawValue)) onCode(rawValue);
      }
      timer = setTimeout(() => void tick(), FRAME_MS);
    };
    void tick();
    return true;
  };
  const onVisibility = (): void => {
    if (document.visibilityState === 'hidden') release();
    else if (!stopped && stream === undefined) void open();
  };

  if (!(await open())) return 'no-camera';
  document.addEventListener('visibilitychange', onVisibility);
  return {
    stop() {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisibility);
      release();
    },
  };
}
