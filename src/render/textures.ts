/**
 * Texturas desenhadas uma vez em Canvas 2D (gradientes completos) e usadas
 * como sprites no Pixi. A peça de marca: o botão de válvula em madrepérola,
 * igual ao topo dos pistos de um trompete de verdade.
 */
import { Texture } from "pixi.js";

/** Botão de válvula: madrepérola dentro de um aro de latão. */
export function pearlCapTexture(radius: number, resolution: number): Texture {
  const pad = 6;
  const size = Math.ceil((radius + pad) * 2 * resolution);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(resolution, resolution);
  const c = radius + pad;

  // Aro de latão
  const rim = ctx.createLinearGradient(0, c - radius, 0, c + radius);
  rim.addColorStop(0, "#f6dc93");
  rim.addColorStop(0.45, "#c9973f");
  rim.addColorStop(1, "#7a5420");
  ctx.beginPath();
  ctx.arc(c, c, radius, 0, Math.PI * 2);
  ctx.fillStyle = rim;
  ctx.fill();

  // Madrepérola: base clara + iridescência (cônica) + brilho
  const inner = radius * 0.8;
  const base = ctx.createRadialGradient(c - inner * 0.3, c - inner * 0.35, inner * 0.1, c, c, inner);
  base.addColorStop(0, "#ffffff");
  base.addColorStop(0.55, "#efe9f7");
  base.addColorStop(1, "#c9c3dc");
  ctx.beginPath();
  ctx.arc(c, c, inner, 0, Math.PI * 2);
  ctx.fillStyle = base;
  ctx.fill();

  if ("createConicGradient" in ctx) {
    const iris = ctx.createConicGradient(Math.PI / 5, c, c);
    ["#ffd9ec", "#d8f1ff", "#e6dcff", "#fff2cf", "#d6fff1", "#ffd9ec"].forEach((color, i, all) =>
      iris.addColorStop(i / (all.length - 1), color),
    );
    ctx.globalAlpha = 0.45;
    ctx.globalCompositeOperation = "multiply";
    ctx.beginPath();
    ctx.arc(c, c, inner, 0, Math.PI * 2);
    ctx.fillStyle = iris;
    ctx.fill();
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
  }

  const shine = ctx.createRadialGradient(c - inner * 0.35, c - inner * 0.45, 0, c - inner * 0.35, c - inner * 0.45, inner * 0.55);
  shine.addColorStop(0, "rgba(255,255,255,0.95)");
  shine.addColorStop(1, "rgba(255,255,255,0)");
  ctx.beginPath();
  ctx.arc(c, c, inner, 0, Math.PI * 2);
  ctx.fillStyle = shine;
  ctx.fill();

  // Sombra interna na borda da pérola
  ctx.beginPath();
  ctx.arc(c, c, inner, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(60,40,20,0.35)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  return Texture.from(canvas);
}

/** Ponto de luz suave (partículas e brilho), branco pra receber tint. */
export function softDotTexture(radius: number, resolution: number): Texture {
  const size = Math.ceil(radius * 2 * resolution);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const r = size / 2;
  const g = ctx.createRadialGradient(r, r, 0, r, r, r);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,255,255,0.65)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return Texture.from(canvas);
}

/**
 * Luz de palco: um disco branco que some suave até a borda. Vai pintado pela
 * cor da nota (tint) e somado ao fundo (blend add), então só clareia.
 */
export function stageLightTexture(): Texture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,255,255,0.55)");
  g.addColorStop(0.7, "rgba(255,255,255,0.15)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return Texture.from(canvas);
}

/** Degradê vertical da cor do fundo pro transparente (topo da pista). */
export function topFadeTexture(color: number): Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 4;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const [r, g, b] = [(color >> 16) & 255, (color >> 8) & 255, color & 255];
  const gradient = ctx.createLinearGradient(0, 0, 0, 128);
  gradient.addColorStop(0, `rgba(${r},${g},${b},1)`);
  gradient.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 4, 128);
  return Texture.from(canvas);
}
