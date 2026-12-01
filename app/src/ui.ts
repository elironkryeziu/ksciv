import { t } from "./i18n";
// Shared UI pieces: the right-hand drawer and the top-bar buttons that open it.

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
    this.el.querySelector(".close")!.addEventListener("click", () => this.close());
    window.addEventListener("keydown", (e) => { if (e.key === "Escape" && !this.el.hidden) this.close(); });
  }

  open(id: string, title: string, html: string | HTMLElement): HTMLElement {
    this.current = id;
    this.titleEl.innerHTML = title;
    this.body.replaceChildren();
    if (typeof html === "string") this.body.innerHTML = html;
    else this.body.append(html);
    this.el.hidden = false;
    this.body.scrollTop = 0;
    document.querySelectorAll<HTMLButtonElement>(".topbar .tb").forEach((b) => b.classList.toggle("on", b.dataset.id === id));
    return this.body;
  }

  close(): void {
    this.el.hidden = true;
    this.current = "";
    document.querySelectorAll<HTMLButtonElement>(".topbar .tb").forEach((b) => b.classList.remove("on"));
    this.onClose?.();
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
    if (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA") return;
    if (e.key.toLowerCase() === key.toLowerCase() && !e.metaKey && !e.ctrlKey) onClick();
  });
}

export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
