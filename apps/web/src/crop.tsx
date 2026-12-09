import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from './i18n';

/**
 * Cropping a picture before it is kept: the whole picture is shown under a round mask (that is how avatars are drawn), dragged with
 * the pointer or the arrow keys and zoomed with the slider, the wheel or + and -. What is inside the circle's square becomes the
 * 256 px picture that is sent. The file is decoded with createImageBitmap and drawn on a canvas, never through a blob: address in an
 * <img>, which the page's policy (img-src 'self' data:) does not allow.
 */

/** Side of the square the picture is sent as, in pixels. */
export const OUT_SIZE = 256;
/** What the person may choose; the cropped result is far smaller than this. */
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
const VIEW = 288;
const MAX_ZOOM = 4;

export function checkImageFile(file: File): 'notImage' | 'tooBig' | null {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') return 'notImage';
  if (file.size > MAX_FILE_BYTES) return 'tooBig';
  return null;
}

/** Which part of the picture is shown: `zoom` 1 is the largest square that fits, `cx`/`cy` the point in the picture that is in the middle. */
export interface Frame {
  zoom: number;
  cx: number;
  cy: number;
}

/** The side, in pixels of the picture, of the square that is shown. */
export const sideOf = (f: Frame, w: number, h: number): number => Math.min(w, h) / f.zoom;

/** Keeps the zoom in range and the square inside the picture. */
export function clampFrame(f: Frame, w: number, h: number): Frame {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, f.zoom));
  const half = Math.min(w, h) / zoom / 2;
  return { zoom, cx: Math.min(w - half, Math.max(half, f.cx)), cy: Math.min(h - half, Math.max(half, f.cy)) };
}

function paint(canvas: HTMLCanvasElement, bitmap: ImageBitmap, f: Frame): void {
  const g = canvas.getContext('2d');
  if (!g) return;
  const side = sideOf(f, bitmap.width, bitmap.height);
  g.fillStyle = '#1a2229';
  g.fillRect(0, 0, VIEW, VIEW);
  g.drawImage(bitmap, f.cx - side / 2, f.cy - side / 2, side, side, 0, 0, VIEW, VIEW);
  // dim what the round mask will cut off, and draw its edge
  g.fillStyle = 'rgba(0, 0, 0, 0.55)';
  g.beginPath();
  g.rect(0, 0, VIEW, VIEW);
  g.arc(VIEW / 2, VIEW / 2, VIEW / 2 - 2, 0, Math.PI * 2, true);
  g.fill('evenodd');
  g.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(VIEW / 2, VIEW / 2, VIEW / 2 - 2, 0, Math.PI * 2);
  g.stroke();
}

/** The chosen square as base64 of a JPEG of OUT_SIZE pixels. JPEG has no transparency: what shows through is a dark neutral. */
export function exportCrop(bitmap: ImageBitmap, f: Frame): string {
  const canvas = document.createElement('canvas');
  canvas.width = OUT_SIZE;
  canvas.height = OUT_SIZE;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('no canvas');
  const side = sideOf(f, bitmap.width, bitmap.height);
  g.fillStyle = '#1a2229';
  g.fillRect(0, 0, OUT_SIZE, OUT_SIZE);
  g.drawImage(bitmap, f.cx - side / 2, f.cy - side / 2, side, side, 0, 0, OUT_SIZE, OUT_SIZE);
  const url = canvas.toDataURL('image/jpeg', 0.88);
  return url.slice(url.indexOf(',') + 1);
}

export function CropDialog(props: {
  file: File;
  /** What is being cropped, for the heading ("Picture of the account", "Picture of the character"). */
  title: string;
  /** Gets the base64 of the cropped JPEG; the dialog stays open (and its buttons off) until this resolves. */
  onDone(base64: string): void | Promise<void>;
  onCancel(): void;
  /** The file could not be read as a picture. */
  onUnreadable(): void;
}) {
  const { t } = useI18n();
  const { file, onDone, onCancel, onUnreadable } = props;
  const [bitmap, setBitmap] = useState<ImageBitmap | null>(null);
  const [frame, setFrame] = useState<Frame>({ zoom: 1, cx: 0, cy: 0 });
  const [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; y: number } | null>(null);

  // decode the file once
  useEffect(() => {
    let alive = true;
    let made: ImageBitmap | null = null;
    createImageBitmap(file).then(
      (b) => {
        if (!alive || b.width < 1 || b.height < 1) {
          b.close();
          if (alive) onUnreadable();
          return;
        }
        made = b;
        setBitmap(b);
        setFrame({ zoom: 1, cx: b.width / 2, cy: b.height / 2 });
      },
      () => alive && onUnreadable(),
    );
    return () => {
      alive = false;
      made?.close();
    };
    // the file is what this dialog is for: another file is another dialog
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file]);

  useEffect(() => {
    if (bitmap && canvas.current) paint(canvas.current, bitmap, frame);
  }, [bitmap, frame]);

  useEffect(() => {
    if (bitmap) canvas.current?.focus();
  }, [bitmap]);

  // the wheel zooms; a listener of its own because React's wheel handler is passive and could not stop the page from scrolling
  useEffect(() => {
    const el = canvas.current;
    if (!el || !bitmap) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      setFrame((f) => clampFrame({ ...f, zoom: f.zoom * Math.exp(-e.deltaY * 0.0015) }, bitmap.width, bitmap.height));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [bitmap]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onCancel]);

  /** Moves the picture under the mask by `dx`, `dy` pixels of the preview. */
  function pan(dx: number, dy: number) {
    if (!bitmap) return;
    setFrame((f) => {
      const k = sideOf(f, bitmap.width, bitmap.height) / VIEW;
      return clampFrame({ ...f, cx: f.cx - dx * k, cy: f.cy - dy * k }, bitmap.width, bitmap.height);
    });
  }

  function down(e: ReactPointerEvent<HTMLCanvasElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY };
  }
  function move(e: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drag.current) return;
    // the canvas may be drawn smaller than VIEW pixels (a narrow phone): the pointer moves in screen pixels
    const k = VIEW / e.currentTarget.getBoundingClientRect().width;
    pan((e.clientX - drag.current.x) * k, (e.clientY - drag.current.y) * k);
    drag.current = { x: e.clientX, y: e.clientY };
  }
  function up() {
    drag.current = null;
  }
  function key(e: ReactKeyboardEvent<HTMLCanvasElement>) {
    if (!bitmap) return;
    const step = 12;
    const zoomBy = (m: number) => setFrame((f) => clampFrame({ ...f, zoom: f.zoom * m }, bitmap.width, bitmap.height));
    if (e.key === 'ArrowLeft') pan(step, 0);
    else if (e.key === 'ArrowRight') pan(-step, 0);
    else if (e.key === 'ArrowUp') pan(0, step);
    else if (e.key === 'ArrowDown') pan(0, -step);
    else if (e.key === '+' || e.key === '=') zoomBy(1.1);
    else if (e.key === '-') zoomBy(1 / 1.1);
    else return;
    e.preventDefault();
  }

  async function use() {
    if (!bitmap) return;
    setBusy(true);
    try {
      await onDone(exportCrop(bitmap, frame));
    } finally {
      setBusy(false);
    }
  }

  // drawn at the end of <body>: inside the sheet's sticky header (a blur makes it the containing block of `position: fixed`) the dialog was
  // laid out in the header's box and its top went off the screen
  return createPortal(
    <div className="crop-backdrop">
      <div className="crop-dialog" role="dialog" aria-modal="true" aria-labelledby="crop-title">
        <h2 id="crop-title">{props.title}</h2>
        {!bitmap ? (
          <p className="muted" role="status">
            {t('crop.loading')}
          </p>
        ) : (
          <>
            <canvas
              ref={canvas}
              className="crop-canvas"
              width={VIEW}
              height={VIEW}
              tabIndex={0}
              aria-label={t('crop.canvas')}
              onPointerDown={down}
              onPointerMove={move}
              onPointerUp={up}
              onPointerCancel={up}
              onKeyDown={key}
            />
            <label className="crop-zoom">
              <span className="muted small">{t('crop.zoom')}</span>
              <input
                type="range"
                name="zoom"
                min={100}
                max={MAX_ZOOM * 100}
                step={1}
                value={Math.round(frame.zoom * 100)}
                onChange={(e) => setFrame((f) => clampFrame({ ...f, zoom: Number(e.target.value) / 100 }, bitmap.width, bitmap.height))}
              />
            </label>
            <p className="muted small">{t('crop.help')}</p>
          </>
        )}
        <div className="btn-row inline">
          <button type="button" className="btn primary" name="crop-use" disabled={!bitmap || busy} onClick={() => void use()}>
            {t('crop.use')}
          </button>
          <button type="button" className="btn" name="crop-cancel" disabled={busy} onClick={onCancel}>
            {t('common.cancel')}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
