import "./gestures.css";
// Touch gesture helpers: long-press feedback ring and draggable bottom sheets (snap points + flick).

/** Subtle radial ring shown at the finger while a long-press is charging. Pure CSS animation, no canvas loop. */
export function createPressRing(delay: number, duration: number): { show: (x: number, y: number) => void; fire: () => void; hide: () => void } {
  const el = document.createElement("div");
  el.className = "press-ring";
  el.hidden = true;
  document.body.append(el);
  el.style.setProperty("--ring-dur", `${duration}ms`);
  el.style.setProperty("--ring-delay", `${delay}ms`);
  return {
    show(x, y) {
      el.style.left = `${x}px`; el.style.top = `${y}px`;
      el.classList.remove("fire");
      el.hidden = false;
      el.style.animation = "none"; void el.offsetWidth; el.style.animation = "";
    },
    fire() { el.classList.add("fire"); setTimeout(() => { if (el.classList.contains("fire")) el.hidden = true; }, 260); },
    hide() { el.hidden = true; el.classList.remove("fire"); },
  };
}

/** Height of a sheet at full snap: from just under the top bars (incl. the stats row) to the bottom nav. Also published as --sheet-full. */
export function fullSheetPx(): number {
  let top = document.querySelector(".topbar")?.getBoundingClientRect().bottom ?? 0;
  const stats = document.querySelector(".nation-stats")?.getBoundingClientRect();
  if (stats && stats.height) top = Math.max(top, stats.bottom + 2);
  const nav = document.querySelector(".topbar-actions")?.getBoundingClientRect();
  const bottom = nav && nav.top > window.innerHeight / 2 ? nav.top : window.innerHeight;
  const h = Math.max(200, Math.round(bottom - top));
  document.documentElement.style.setProperty("--sheet-full", `${h}px`);
  return h;
}

export interface SheetOpts {
  /** Ascending snap heights in px (first = peek, last = full). */
  snaps: () => number[];
  /** Index of the snap the sheet is at when a drag starts (height when it started is measured instead). */
  onSnap: (index: number) => void;
  close: () => void;
  /** Tap on the handle (no drag). */
  tap: () => void;
  /** Gate: only act on phones. */
  enabled: () => boolean;
  /** Elements inside the handle that keep their own click (e.g. close button). */
  ignore?: string;
}

/** Make `handle` drag-resize `sheet`: release picks the snap from position + flick velocity; far below peek closes. */
export function sheetDrag(sheet: HTMLElement, handle: HTMLElement, o: SheetOpts): void {
  handle.style.touchAction = "none";
  let id = -1, y0 = 0, h0 = 0, moved = false;
  let samples: { t: number; y: number }[] = [];
  handle.addEventListener("pointerdown", (e) => {
    if (!o.enabled() || e.button > 0) return;
    if (o.ignore && (e.target as HTMLElement).closest(o.ignore)) return;
    id = e.pointerId; y0 = e.clientY; h0 = sheet.getBoundingClientRect().height; moved = false;
    samples = [{ t: e.timeStamp, y: e.clientY }];
    handle.setPointerCapture(id);
  });
  handle.addEventListener("pointermove", (e) => {
    if (e.pointerId !== id) return;
    const dy = e.clientY - y0;
    if (!moved && Math.abs(dy) < 6) return;
    if (!moved) { moved = true; sheet.classList.add("sheet-dragging"); }
    fullSheetPx();
    const sn = o.snaps();
    const h = Math.max(sn[0] * 0.4, Math.min(sn[sn.length - 1], h0 - dy));
    sheet.style.height = `${h}px`;
    samples.push({ t: e.timeStamp, y: e.clientY });
    while (samples.length > 2 && e.timeStamp - samples[0].t > 120) samples.shift();
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    id = -1;
    if (handle.hasPointerCapture(e.pointerId)) handle.releasePointerCapture(e.pointerId);
    if (!moved) { if (e.type === "pointerup") o.tap(); return; }
    const sn = o.snaps();
    const h = sheet.getBoundingClientRect().height;
    const a = samples[0], b = samples[samples.length - 1];
    const v = b.t > a.t ? (b.y - a.y) / (b.t - a.t) : 0; // px/ms, positive = moving down
    const proj = h - v * 160;
    sheet.classList.remove("sheet-dragging");
    sheet.style.height = "";
    if (e.type === "pointercancel") { o.onSnap(sn.reduce((bi, s, i) => Math.abs(s - h) < Math.abs(sn[bi] - h) ? i : bi, 0)); return; }
    if (proj < sn[0] * 0.72) { o.close(); return; }
    let best = 0;
    sn.forEach((s, i) => { if (Math.abs(s - proj) < Math.abs(sn[best] - proj)) best = i; });
    o.onSnap(best);
  };
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", end);
}
