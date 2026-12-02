import { t } from "./i18n";
import { fullSheetPx, sheetDrag } from "./gestures";
// Shared UI pieces: the right-hand drawer and the top-bar buttons that open it.

/** Phone layout (bottom nav, bottom sheets). Keep in sync with the 760px breakpoint in style.css. */
export const isMobile = () => window.matchMedia("(max-width: 760px)").matches;

/** On phones only one bottom sheet (drawer or lens panel) is open at a time: opening one announces it. */
export function announceSheet(id: string): void {
  window.dispatchEvent(new CustomEvent("sheet-open", { detail: id }));
}
export function onOtherSheet(id: string, close: () => void): void {
  window.addEventListener("sheet-open", (e) => { if ((e as CustomEvent).detail !== id && isMobile()) close(); });
}

export class Drawer {
  readonly el: HTMLElement;
  private body: HTMLElement;
  private titleEl: HTMLElement;
  current = "";
  onClose: (() => void) | null = null;

  constructor() {
    this.el = document.createElement("aside");
    this.el.className = "drawer";
    this.el.hidden = true;
    this.el.innerHTML = `<header><h2></h2><button class="close" title="${t("Close (Esc)")}">×</button></header><div class="drawer-body"></div>`;
    document.body.append(this.el);
    this.body = this.el.querySelector(".drawer-body")!;
    this.titleEl = this.el.querySelector("h2")!;
    this.el.querySelector(".close")!.addEventListener("click", (e) => { e.stopPropagation(); this.close(); });
    // phones: drag the header to resize between peek / half / full (flick picks the snap; far below peek closes); tap cycles half <-> full
    sheetDrag(this.el, this.el.querySelector("header")!, {
      snaps: () => [window.innerHeight * 0.28, window.innerHeight * 0.5, fullSheetPx()],
      enabled: isMobile, ignore: ".close", close: () => this.close(),
      onSnap: (i) => this.setSnap(i),
      tap: () => this.setSnap(this.el.classList.contains("snap-peek") || this.el.classList.contains("expanded") ? 1 : 2),
    });
    onOtherSheet("drawer", () => { if (!this.el.hidden) this.close(); });
    window.addEventListener("keydown", (e) => { if (e.key === "Escape" && !this.el.hidden) this.close(); });
  }

  /** Phone sheet height: 0 peek, 1 half, 2 full. */
  setSnap(i: number): void {
    this.el.classList.toggle("snap-peek", i === 0);
    this.el.classList.toggle("expanded", i === 2);
    if (i === 2) fullSheetPx();
  }

  /** Run the current panel's cleanup exactly once (when it closes or another panel replaces it). */
  private leave(): void {
    const f = this.onClose;
    this.onClose = null;
    f?.();
  }

  /** Opens a panel. The previous panel's onClose runs first, so set onClose *after* calling open(). */
  open(id: string, title: string, html: string | HTMLElement): HTMLElement {
    this.leave();
    this.current = id;
    this.titleEl.innerHTML = title;
    this.body.replaceChildren();
    if (typeof html === "string") this.body.innerHTML = html;
    else this.body.append(html);
    if (this.el.hidden) this.setSnap(1);
    this.el.hidden = false;
    this.body.scrollTop = 0;
    announceSheet("drawer");
    document.querySelectorAll<HTMLButtonElement>(".topbar .tb").forEach((b) => b.classList.toggle("on", b.dataset.id === id));
    return this.body;
  }

  close(): void {
    this.el.hidden = true;
    this.current = "";
    document.querySelectorAll<HTMLButtonElement>(".topbar .tb").forEach((b) => b.classList.remove("on"));
    this.leave();
  }
}

export function topbarButton(id: string, label: string, key: string, onClick: () => void): void {
  const bar = document.querySelector(".topbar-actions")!;
  const b = document.createElement("button");
  b.className = "tb";
  b.dataset.id = id;
  b.innerHTML = `${label} <span class="kbd">${key}</span>`;
  b.addEventListener("click", onClick);
  bar.append(b);
  window.addEventListener("keydown", (e) => {
    const t = e.target as HTMLElement;
    if (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA" || t.isContentEditable) return;
    if (e.key.toLowerCase() === key.toLowerCase() && !e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat) onClick();
  });
}

export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
