// Flat single-colour SVG icons (24×24 grid), used inline in HTML and drawn on the overlay canvas.
// Every shape uses currentColor, so an icon takes the colour of its context (or the colour passed in).

const S = (d: string) => `<path d="${d}"/>`;
const EO = (d: string) => `<path fill-rule="evenodd" d="${d}"/>`;
const LINE = (d: string, w = 2.2) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;

const grain = (cx: number, cy: number, rot: number) => `<ellipse cx="${cx}" cy="${cy}" rx="2" ry="3.3" transform="rotate(${rot} ${cx} ${cy})"/>`;
const sunRays = Array.from({ length: 8 }, (_, k) => {
  const a = (k * Math.PI) / 4, c = Math.cos(a), s = Math.sin(a);
  return `M${(12 + 6.8 * c).toFixed(2)} ${(12 + 6.8 * s).toFixed(2)}L${(12 + 9.6 * c).toFixed(2)} ${(12 + 9.6 * s).toFixed(2)}`;
}).join("");

export const ICONS = {
  people: `<circle cx="9" cy="7.2" r="3.7"/>${S("M2 20.5c0-4.2 3.1-7.3 7-7.3s7 3.1 7 7.3z")}<circle cx="17" cy="8" r="2.9"/>${S("M15.6 13.4c3.7-.5 6.4 2.6 6.4 7.1h-4.4c0-2.9-.7-5.2-2-7.1z")}`,
  wheat: `<rect x="11.2" y="7" width="1.6" height="15.5" rx=".8"/>${grain(12, 4.3, 0)}${grain(9.2, 8.6, -38)}${grain(14.8, 8.6, 38)}${grain(9.2, 12.8, -38)}${grain(14.8, 12.8, 38)}${grain(9.4, 17, -38)}${grain(14.6, 17, 38)}`,
  gear: `<circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" stroke-width="3.6" stroke-dasharray="3.4 3.35"/>${EO("M12 5a7 7 0 1 0 .01 0zM12 9a3 3 0 1 1-.01 0z")}`,
  coins: [17, 12.5, 8, 3.5].map((y, k) => `<path d="M4 ${y + 2}v3c0 1.66 3.58 3 8 3s8-1.34 8-3v-3z"/><ellipse cx="12" cy="${y + 2}" rx="8" ry="3" ${k === 3 ? "" : 'stroke="#000" stroke-opacity=".35" stroke-width="1"'}/>`).join(""),
  flask: EO("M8.5 2h7v2h-1.2v5l5.6 9.5A2.4 2.4 0 0 1 17.8 22H6.2a2.4 2.4 0 0 1-2.1-3.5L9.7 9V4H8.5zM8.6 14l-2.8 4.9c-.2.4 0 .8.5.8h11.4c.5 0 .7-.4.5-.8L15.4 14z"),
  mask: EO("M4 3h16v7.5C20 16.3 16.4 21 12 21S4 16.3 4 10.5zM6.8 9.8q2-2.2 4 0q-2 1.3-4 0zM13.2 9.8q2-2.2 4 0q-2 1.3-4 0zM8 14q4 3.4 8 0q-4 1.6-8 0z"),
  briefcase: EO("M9 3.5h6a1.6 1.6 0 0 1 1.6 1.6V7H20a2 2 0 0 1 2 2v9.5a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h3.4V5.1A1.6 1.6 0 0 1 9 3.5zm.2 1.8V7h5.6V5.3zM10.4 11.5h3.2v3h-3.2z"),
  book: S("M2 4.8c3.2-1.3 6.2-1.1 9.1.7V20c-3-1.6-6.1-1.8-9.1-.6zM22 4.8c-3.2-1.3-6.2-1.1-9.1.7V20c3-1.6 6.1-1.8 9.1-.6z"),
  books: S("M2.5 4h4.2v16H2.5zM8 4h4.2v16H8zM13.6 5.4l4-1.1 4.1 15.4-4 1.1z"),
  landmark: S("M12 2l10 5v2.2H2V7zM3.8 10.5h3v7.5h-3zM10.5 10.5h3v7.5h-3zM17.2 10.5h3v7.5h-3zM2 19.2h20V22H2z"),
  mountain: EO("M1 21L9 6.5l3.8 6.3 2.9-4.1L23 21zM9 6.5l-2.4 4.4 1.4-.9 1.2 1.2 1.3-1.1 1-.2z"),
  lens: `<circle cx="10" cy="10" r="6.3" fill="none" stroke="currentColor" stroke-width="2.6"/>${LINE("M14.8 14.8L21 21", 3.2)}`,
  bolt: S("M13.5 1.5L3.5 13.8h6.8L8.8 22.5l10.4-13h-6.8z"),
  factory: EO("M2 21.5V11l5.5-3.2v3.2l5.5-3.2v3.2l4.5-2.6V2.5h4.5v19zM5 15h2.5v2.5H5zM10 15h2.5v2.5H10zM15 15h2.5v2.5H15z"),
  drop: S("M12 2s-7 8.2-7 13.2a7 7 0 0 0 14 0C19 10.2 12 2 12 2z"),
  wind: LINE("M2.5 8.5h11a3.2 3.2 0 1 0-3.2-3.2M2.5 12.5h16a3.2 3.2 0 1 1-3.2 3.2M2.5 16.5h7.5"),
  sun: `<circle cx="12" cy="12" r="4.6"/>${LINE(sunRays, 2.2)}`,
  pick: `${LINE("M5.5 21.5L13.6 6.5", 3.4)}${S("M2.2 9.2C7.4 1.6 17.6.9 22.8 6.6 16.6 4.8 8.6 5.6 2.2 9.2z")}`,
  bricks: S("M2 3.5h9.2v5H2zM12.8 3.5H22v5h-9.2zM2 10h3.6v5H2zM7.2 10h9.6v5H7.2zM18.4 10H22v5h-3.6zM2 16.5h9.2v5H2zM12.8 16.5H22v5h-9.2z"),
  cart: `${LINE("M1.8 3h3.1l2.6 11.3h10.8l2.4-7.8H6.2", 2.2)}<circle cx="9" cy="19" r="2"/><circle cx="17" cy="19" r="2"/>`,
  truck: `${S("M1.5 5.5h12.5v10.8H1.5zM15.3 8.6h3.9l3.3 3.7v4H15.3z")}<circle cx="6" cy="18" r="2.3"/><circle cx="17.8" cy="18" r="2.3"/>`,
  bed: S("M2 5h2.3v7H22v8h-2.3v-3H4.3v3H2zM5.6 7.6h4.2v3.4H5.6zM11.2 7.6h7.6a3.2 3.2 0 0 1 3.2 3.2v.2H11.2z"),
  laptop: EO("M4.5 4h15v11.5h-15zM6.2 5.7v8.1h11.6V5.7zM1.5 17h21l-1.6 3H3.1z"),
  house: S("M12 2.5l10 9h-3V21h-5v-6h-4v6H5v-9.5H2z"),
  clipboard: EO("M9 2h6v2h4v18H5V4h4zM8 9h8v1.7H8zM8 13h8v1.7H8zM8 17h5v1.7H8z"),
  cap: S("M12 3.5L1 9l11 5.5 8.8-4.4v6.4h2.2V9zM5.6 12.6v3.6c0 1.8 2.9 3.3 6.4 3.3s6.4-1.5 6.4-3.3v-3.6L12 15.8z"),
  cross: S("M8.8 2.5h6.4v6.3h6.3v6.4h-6.3v6.3H8.8v-6.3H2.5V8.8h6.3z"),
  spool: EO("M5 2.5h14V5H5zM5 19h14v2.5H5zM7.5 5h9v14h-9zM7.5 8v1.2h9V8zM7.5 11.4v1.2h9v-1.2zM7.5 14.8V16h9v-1.2z"),
  plane: S("M21.5 15.8v-2.1l-8.2-5.1V3.5a1.3 1.3 0 0 0-2.6 0v5.1l-8.2 5.1v2.1l8.2-2.6v5.4l-2.1 1.6v1.6l3.4-1 3.4 1v-1.6l-2.1-1.6v-5.4z"),
  pin: EO("M12 1.8a7.2 7.2 0 0 0-7.2 7.2c0 5.3 7.2 13.2 7.2 13.2s7.2-7.9 7.2-13.2A7.2 7.2 0 0 0 12 1.8zm0 4.6a2.6 2.6 0 1 1 0 5.2 2.6 2.6 0 0 1 0-5.2z"),
  star: S("M12 1.8l3 6.6 7.2.7-5.4 4.8 1.6 7.1L12 17.3l-6.4 3.7 1.6-7.1-5.4-4.8L9 8.4z"),
  close: LINE("M5.5 5.5l13 13M18.5 5.5l-13 13", 2.6),
  search: `<circle cx="10.5" cy="10.5" r="6" fill="none" stroke="currentColor" stroke-width="2.4"/>${LINE("M15.2 15.2L20.5 20.5", 2.6)}`,
  layers: S("M12 2.5l10 5.2-10 5.2L2 7.7zM2 12l2.6-1.3L12 14.4l7.4-3.7L22 12l-10 5.2zM2 16.3l2.6-1.3L12 18.7l7.4-3.7 2.6 1.3-10 5.2z"),
  dot: `<circle cx="12" cy="12" r="4"/>`,
} as const;

export type IconName = keyof typeof ICONS;

/** Inline SVG markup; colour comes from CSS `color` unless given. */
export function icon(name: IconName, cls = "ic", color?: string): string {
  return `<svg class="${cls}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"${color ? ` style="color:${color}"` : ""}>${ICONS[name]}</svg>`;
}

// ---- canvas ----
const cache = new Map<string, HTMLImageElement>();
let onLoad: () => void = () => {};
/** Called whenever an icon image finishes loading, so the overlay can redraw. */
export function setIconLoadHandler(f: () => void): void { onLoad = f; }

/** Draw an icon centred on (x, y), `size` CSS px wide. The first call for a name+colour starts loading it. */
export function drawIcon(ctx: CanvasRenderingContext2D, name: IconName, x: number, y: number, size: number, color = "#fff"): void {
  const key = `${name}|${color}`;
  let img = cache.get(key);
  if (!img) {
    img = new Image(96, 96);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24" fill="${color}" color="${color}">${ICONS[name]}</svg>`;
    img.onload = () => onLoad();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    cache.set(key, img);
  }
  if (img.complete && img.naturalWidth) ctx.drawImage(img, x - size / 2, y - size / 2, size, size);
}
