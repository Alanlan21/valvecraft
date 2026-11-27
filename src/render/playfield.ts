/**
 * Campo de jogo (PixiJS v8): pista de válvulas, sinais de tempo e feedback.
 *
 * Dois sinais separados, porque são duas ações separadas:
 * - PREPARAR: anel na cor da nota cresce em volta das válvulas que a próxima
 *   nota pede (dá pra apertar antes, como no instrumento);
 * - SOPRAR: a barra de sopro enche e completa no instante exato da nota.
 * Depois do ataque: "Perfeito / Ótimo / Bom" + "X ms cedo/tarde" e um traço no
 * medidor de erro (cedo à esquerda, tarde à direita, seta = média recente).
 *
 * Desenha a partir de um FieldFrame lido a cada quadro; não guarda regra de jogo.
 */
import { Application, BlurFilter, Container, Graphics, Sprite, Text, Texture } from "pixi.js";
import { DEFAULT_WINDOWS, type Judgment } from "../core/engine";
import { isPressed, type ValveNumber, type Valves } from "../core/music";
import { JUDGMENT_COLORS, JUDGMENT_LABELS, PARTIAL_COLORS, UI, lighten } from "./palette";
import { pearlCapTexture, softDotTexture, stageLightTexture, topFadeTexture } from "./textures";

export interface FieldNote {
  readonly id: number;
  readonly startMs: number;
  readonly durationMs: number;
  /** Dedilhado principal (o que a pista mostra). */
  readonly valves: Valves;
  readonly partial: number;
  readonly slideHint: boolean;
}

export type NoteStatus = "pending" | "hit" | "missed";

export interface FieldFrame {
  readonly songMs: number;
  readonly valves: Valves;
  readonly blowing: boolean;
  readonly heldNoteId: number | null;
  readonly statusOf: (id: number) => NoteStatus;
  readonly nextNote: FieldNote | null;
  /** Durante a pré-contagem: o número a mostrar. */
  readonly countIn: number | null;
}

export interface FieldBeat {
  readonly ms: number;
  readonly downbeat: boolean;
  /** Número do compasso (só nos tempos 1). */
  readonly measure?: number;
}

const FONT = '"Space Grotesk Variable", "Space Grotesk", system-ui, sans-serif';
const VALVE_NUMBERS: readonly ValveNumber[] = [1, 2, 3];
const LOOKAHEAD_MS = 1900;
const METER_TICKS = 28;

interface Layout {
  w: number;
  h: number;
  laneW: number;
  laneX: [number, number, number];
  left: number;
  right: number;
  hitY: number;
  capR: number;
  soproY: number;
  meterY: number;
  cx: number;
  pxPerMs: number;
}

function computeLayout(w: number, h: number): Layout {
  // A pista é o palco: cresce com a tela até 84 px por válvula, sem passar
  // de uma fração da altura (senão as tampas engolem o espaço das notas).
  const laneW = Math.round(Math.max(40, Math.min(84, w * 0.15, h * 0.13)));
  const gap = Math.round(laneW * 0.62);
  const total = laneW * 3 + gap * 2;
  const left = Math.round((w - total) / 2);
  const laneX: [number, number, number] = [left, left + laneW + gap, left + 2 * (laneW + gap)];
  const capR = Math.round(laneW * 0.44);
  const hitY = h - Math.round(capR * 2 + 108);
  return {
    w,
    h,
    laneW,
    laneX,
    left,
    right: left + total,
    hitY,
    capR,
    soproY: hitY + capR + 30,
    meterY: h - 26,
    cx: w / 2,
    pxPerMs: hitY / LOOKAHEAD_MS,
  };
}

interface Particle {
  sprite: Sprite;
  vx: number;
  vy: number;
  life: number;
  ttl: number;
}

interface MeterTick {
  offset: number;
  color: number;
  at: number;
}

export class Playfield {
  private layout: Layout;
  private notes: readonly FieldNote[] = [];
  private beats: readonly FieldBeat[] = [];
  private msPerBeat = 600;
  private frameSource: (() => FieldFrame | null) | null = null;

  private readonly under = new Graphics();
  private readonly glow = new Graphics();
  private readonly body = new Graphics();
  private readonly over = new Graphics();
  private readonly fx = new Container();
  private readonly caps: Sprite[] = [];
  private readonly capLabels: Text[] = [];
  private readonly measureLabels: Text[] = [];
  private readonly soproLabel: Text;
  private readonly earlyLabel: Text;
  private readonly lateLabel: Text;
  private readonly popup: Text;
  private readonly popupDetail: Text;
  private readonly countText: Text;
  private popupAt = -Infinity;
  private particles: Particle[] = [];
  private dot: Texture;
  private capTexture: Texture | null = null;
  /** Escala que deixa o botão do tamanho certo (a textura é desenhada em alta resolução). */
  private capBaseScale = 1;
  private meterTicks: MeterTick[] = [];
  private meterMean = 0;
  private resizeObserver: ResizeObserver;
  /** Luz de palco atrás da pista: pulsa no tempo, na cor do parcial da nota. */
  private readonly light: Sprite;
  private lightTint: [number, number, number] = rgb(UI.brass);
  private beatIndex = 0;
  private firstVisible = 0;
  private lastNow = -Infinity;
  /** Clarão vermelho nas pistas depois de um erro (1 = acabou de errar). */
  private errorFlash = 0;
  private readonly topFade: Sprite;
  private readonly calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

  private constructor(
    private readonly app: Application,
    private readonly host: HTMLElement,
    keyLabels: readonly string[],
  ) {
    this.layout = computeLayout(app.screen.width, app.screen.height);
    this.dot = softDotTexture(24, 2);

    const glowLayer = new Container();
    // Brilho desfocado em meia resolução: é desfoque, ninguém vê a diferença,
    // e custa um quarto dos pixels (o filtro era o mais caro do quadro).
    glowLayer.filters = [new BlurFilter({ strength: 12, quality: 3, blendMode: "add", resolution: 0.5 })];
    glowLayer.addChild(this.glow);
    this.fx.blendMode = "add";

    this.light = new Sprite(stageLightTexture());
    this.light.anchor.set(0.5);
    this.light.blendMode = "add";
    app.stage.addChild(this.light, this.under, glowLayer, this.body, this.over);
    for (let i = 0; i < 3; i++) {
      const cap = new Sprite();
      cap.anchor.set(0.5);
      this.caps.push(cap);
      app.stage.addChild(cap);
      const label = this.text(keyLabels[i] ?? String(i + 1), 14, UI.cream, "700");
      label.alpha = 0.7;
      this.capLabels.push(label);
    }
    app.stage.addChild(this.fx);
    // As notas nascem do escuro: degradê da cor do fundo no topo da pista.
    this.topFade = new Sprite(topFadeTexture(UI.night));
    app.stage.addChild(this.topFade);

    for (let i = 0; i < 8; i++) {
      const t = this.text("", 11, UI.muted, "500");
      t.anchor.set(1, 0.5);
      this.measureLabels.push(t);
    }
    this.soproLabel = this.text("sopro (Espaço)", 12, UI.muted, "600");
    this.earlyLabel = this.text("cedo", 10, UI.muted, "500");
    this.lateLabel = this.text("tarde", 10, UI.muted, "500");
    this.popup = this.text("", 32, UI.cream, "700", true);
    this.popupDetail = this.text("", 15, UI.cream, "600", true);
    this.countText = this.text("", 112, UI.cream, "700", true);

    this.applyLayout();
    app.ticker.add(this.update);

    this.resizeObserver = new ResizeObserver(() => {
      const { clientWidth, clientHeight } = this.host;
      if (clientWidth > 0 && clientHeight > 0) {
        this.app.renderer.resize(clientWidth, clientHeight);
        this.applyLayout();
      }
    });
    this.resizeObserver.observe(host);
  }

  static async create(host: HTMLElement, keyLabels: readonly string[]): Promise<Playfield> {
    await document.fonts.ready;
    const app = new Application();
    // Canvas opaco, no fundo do palco: compor um canvas transparente (e com
    // máscara CSS) por cima da página custa caro em GPU fraca, e a pista agora
    // ocupa a largura toda.
    await app.init({
      width: host.clientWidth || 440,
      height: host.clientHeight || 640,
      background: UI.night,
      antialias: true,
      resolution: Math.min(window.devicePixelRatio || 1, 2),
      autoDensity: true,
    });
    host.appendChild(app.canvas);
    return new Playfield(app, host, keyLabels);
  }

  destroy(): void {
    this.resizeObserver.disconnect();
    this.app.ticker.remove(this.update);
    this.app.destroy(true, { children: true });
  }

  setChart(notes: readonly FieldNote[], beats: readonly FieldBeat[], msPerBeat: number): void {
    this.notes = notes;
    this.beats = beats;
    this.msPerBeat = msPerBeat;
    this.beatIndex = 0;
    this.firstVisible = 0;
    this.clearFeedback();
  }

  /** No sopro automático o Espaço não faz nada: a legenda da barra diz isso. */
  setBreathLabel(auto: boolean): void {
    this.soproLabel.text = auto ? "sopro automático" : "sopro (Espaço)";
  }

  /** Começo de rodada: some o rastro da anterior (medidor, texto, partículas). */
  clearFeedback(): void {
    this.meterTicks = [];
    this.meterMean = 0;
    this.popupAt = -Infinity;
    this.errorFlash = 0;
    for (const p of this.particles) p.sprite.destroy();
    this.particles = [];
  }

  setFrameSource(source: () => FieldFrame | null): void {
    this.frameSource = source;
  }

  /** Feedback de um julgamento: texto, partículas e traço no medidor. */
  judged(judgment: Judgment, offsetMs: number | undefined, valves: Valves): void {
    const color = JUDGMENT_COLORS[judgment];
    this.popup.text = JUDGMENT_LABELS[judgment];
    this.popup.style.fill = color;
    if (offsetMs === undefined) {
      this.popupDetail.text = judgment === "miss" ? "sem sopro" : "";
    } else if (judgment === "wrong") {
      this.popupDetail.text = "confira as válvulas";
    } else {
      const ms = Math.round(Math.abs(offsetMs));
      this.popupDetail.text = ms <= 10 ? "no tempo" : `${ms} ms ${offsetMs < 0 ? "cedo" : "tarde"}`;
    }
    this.popupAt = performance.now();

    if (offsetMs !== undefined && judgment !== "wrong") {
      this.meterTicks.push({ offset: offsetMs, color, at: performance.now() });
      if (this.meterTicks.length > METER_TICKS) this.meterTicks.shift();
      this.meterMean = this.meterMean * 0.75 + offsetMs * 0.25;
    }

    if (judgment === "miss" || judgment === "wrong") this.errorFlash = 1;

    if (judgment === "perfect" || judgment === "great" || judgment === "good") {
      const xs = valves === 0 ? [this.layout.cx - this.layout.laneW, this.layout.cx, this.layout.cx + this.layout.laneW] : this.capXsFor(valves);
      xs.forEach((x) => this.burst(x, this.layout.hitY, color, judgment === "perfect" ? 14 : 8));
    }
  }

  // ── Interno ────────────────────────────────────────────────────────────────

  private text(
    value: string,
    size: number,
    color: number,
    weight: "500" | "600" | "700",
    outlined = false,
  ): Text {
    const t = new Text({
      text: value,
      style: {
        fontFamily: FONT,
        fontSize: size,
        fontWeight: weight,
        fill: color,
        letterSpacing: size > 20 ? 0.5 : 0.3,
        // Contorno na cor do fundo: o texto continua legível passando por cima das notas.
        ...(outlined
          ? {
              stroke: { color: UI.night, width: Math.max(4, size / 5), join: "round" as const },
              dropShadow: { color: UI.night, alpha: 0.9, blur: 8, distance: 0 },
            }
          : {}),
      },
    });
    t.anchor.set(0.5);
    this.app.stage.addChild(t);
    return t;
  }

  private capXsFor(valves: Valves): number[] {
    return VALVE_NUMBERS.filter((n) => isPressed(valves, n)).map((n) => this.capX(n - 1));
  }

  private capX(index: number): number {
    return this.layout.laneX[index] + this.layout.laneW / 2;
  }

  private applyLayout(): void {
    const L = (this.layout = computeLayout(this.app.screen.width, this.app.screen.height));
    this.capTexture?.destroy(true);
    this.capTexture = pearlCapTexture(L.capR, Math.min(window.devicePixelRatio || 1, 2));
    this.capBaseScale = ((L.capR + 6) * 2) / this.capTexture.width;
    this.caps.forEach((cap, i) => {
      cap.texture = this.capTexture!;
      cap.scale.set(this.capBaseScale);
      cap.position.set(this.capX(i), L.hitY);
    });
    this.capLabels.forEach((label, i) => label.position.set(this.capX(i), L.hitY + L.capR + 14));
    this.soproLabel.position.set(L.cx, L.soproY + 24);
    this.earlyLabel.position.set(L.cx - 178, L.meterY);
    this.lateLabel.position.set(L.cx + 180, L.meterY);
    this.popup.position.set(L.cx, L.hitY - 118);
    this.popupDetail.position.set(L.cx, L.hitY - 90);
    this.countText.position.set(L.cx, L.hitY * 0.42);
    this.topFade.position.set(0, -1);
    this.topFade.width = L.w;
    this.topFade.height = Math.min(130, L.hitY * 0.24);
    this.light.position.set(L.cx, L.hitY * 0.6);
    this.light.width = Math.min(L.w * 1.05, 1300);
    this.light.height = L.hitY * 1.7;
  }

  private burst(x: number, y: number, color: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const sprite = new Sprite(this.dot);
      sprite.anchor.set(0.5);
      sprite.tint = color;
      sprite.position.set(x, y);
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.1;
      const speed = 0.18 + Math.random() * 0.32;
      this.fx.addChild(sprite);
      this.particles.push({ sprite, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 0, ttl: 380 + Math.random() * 260 });
    }
  }

  private update = (): void => {
    const frame = this.frameSource?.();
    const dt = this.app.ticker.deltaMS;
    this.under.clear();
    this.glow.clear();
    this.body.clear();
    this.over.clear();
    this.errorFlash *= Math.exp(-dt / 160);
    this.drawLanes();
    this.drawLight(frame ?? null, dt);
    if (frame) {
      this.drawGrid(frame.songMs);
      this.drawNotes(frame);
      this.drawReceptors(frame);
      this.drawSopro(frame);
      // Contagem: cada tempo "bate" (cresce e assenta) sem nunca ficar transparente demais,
      // porque as primeiras notas já descem por trás dela.
      this.countText.text = frame.countIn === null ? "" : String(frame.countIn);
      const beatPhase = ((frame.songMs % this.msPerBeat) + this.msPerBeat) % this.msPerBeat / this.msPerBeat;
      this.countText.alpha = frame.countIn === null ? 0 : 1 - beatPhase * 0.35;
      this.countText.scale.set(1 + 0.18 * Math.max(0, 1 - beatPhase * 4));
    }
    this.drawMeter();
    this.animatePopup();
    this.animateParticles(dt);
  };

  private drawLanes(): void {
    const L = this.layout;
    for (const x of L.laneX) {
      this.under.roundRect(x, -12, L.laneW, L.hitY + 12, 12).fill({ color: UI.lane, alpha: 0.5 });
      if (this.errorFlash > 0.02) {
        this.under.roundRect(x, -12, L.laneW, L.hitY + 12, 12).fill({ color: JUDGMENT_COLORS.miss, alpha: this.errorFlash * 0.16 });
      }
    }
  }

  /**
   * Luz de palco: acende em cada tempo e apaga até o próximo (mais forte no
   * tempo 1), na cor do parcial da nota que está soando ou vem a seguir.
   * Com "reduzir movimento" ligado no sistema, fica acesa e parada.
   */
  private drawLight(frame: FieldFrame | null, dt: number): void {
    let pulse = 0;
    if (frame && !this.calm && this.beats.length > 0) {
      const now = frame.songMs;
      if (this.beats[this.beatIndex]?.ms > now) this.beatIndex = 0;
      while (this.beatIndex + 1 < this.beats.length && this.beats[this.beatIndex + 1].ms <= now) this.beatIndex++;
      const beat = this.beats[this.beatIndex];
      if (beat.ms <= now) {
        const phase = Math.min(1, (now - beat.ms) / this.msPerBeat);
        pulse = (1 - phase) ** 2.5 * (beat.downbeat ? 1 : 0.55);
      }
    }

    const held = frame?.heldNoteId != null ? this.notes[frame.heldNoteId] : null;
    const target = rgb(PARTIAL_COLORS[(held ?? frame?.nextNote)?.partial ?? -1] ?? UI.brass);
    const k = 1 - Math.exp(-dt / 220);
    this.lightTint = this.lightTint.map((c, i) => c + (target[i] - c) * k) as [number, number, number];
    this.light.tint = (Math.round(this.lightTint[0]) << 16) | (Math.round(this.lightTint[1]) << 8) | Math.round(this.lightTint[2]);
    this.light.alpha = this.calm ? 0.18 : 0.13 + 0.24 * pulse;
  }

  private yOf(ms: number, now: number): number {
    return this.layout.hitY - (ms - now) * this.layout.pxPerMs;
  }

  private drawGrid(now: number): void {
    const L = this.layout;
    let label = 0;
    for (const beat of this.beats) {
      const y = this.yOf(beat.ms, now);
      if (y < -4 || y > L.hitY) continue;
      this.under
        .rect(L.left - 10, y - 0.5, L.right - L.left + 20, beat.downbeat ? 1.5 : 1)
        .fill({ color: beat.downbeat ? UI.brass : UI.cream, alpha: beat.downbeat ? 0.28 : 0.07 });
      if (beat.measure !== undefined && label < this.measureLabels.length) {
        const t = this.measureLabels[label++];
        t.text = String(beat.measure);
        t.position.set(L.left - 18, y);
        t.alpha = 0.8;
      }
    }
    for (; label < this.measureLabels.length; label++) this.measureLabels[label].alpha = 0;
  }

  private noteRects(valves: Valves): Array<[number, number]> {
    const L = this.layout;
    if (valves === 0) return [[L.left - 12, L.right - L.left + 24]];
    return VALVE_NUMBERS.filter((n) => isPressed(valves, n)).map((n) => [L.laneX[n - 1] + 5, L.laneW - 10]);
  }

  private drawNotes(frame: FieldFrame): void {
    const L = this.layout;
    const now = frame.songMs;
    // Pula as notas que já passaram (peça longa: não percorrer todas a cada quadro).
    // Tempo voltando (recomeço, pausa que volta um compasso) recomeça a busca.
    if (now < this.lastNow) this.firstVisible = 0;
    this.lastNow = now;
    while (
      this.firstVisible < this.notes.length &&
      this.notes[this.firstVisible].startMs + this.notes[this.firstVisible].durationMs < now - 600
    ) {
      this.firstVisible++;
    }
    for (let i = this.firstVisible; i < this.notes.length; i++) {
      const note = this.notes[i];
      if (note.startMs - now > LOOKAHEAD_MS + 200) break;
      const status = frame.statusOf(note.id);
      const held = frame.heldNoteId === note.id;
      if (status === "hit" && !held) continue;

      const head = this.yOf(note.startMs, now);
      const tail = head - note.durationMs * L.pxPerMs + 6;
      // Nenhuma nota passa da linha: atrasada ou perdida, ela "escoa" pra dentro do pistão,
      // e o corte fica escondido embaixo da tampa (floor < raio da tampa).
      const floor = L.hitY + L.capR * 0.8;
      const bottom = Math.min(held ? L.hitY : head, floor);
      if (bottom < -20 || tail > floor) continue;
      if (bottom - tail < 3) continue;

      const missed = status === "missed";
      const color = missed ? 0x50557a : (PARTIAL_COLORS[note.partial] ?? UI.cream);
      const alpha = missed ? 0.45 : 0.95;
      const open = note.valves === 0;
      for (const [x, w] of this.noteRects(note.valves)) {
        if (open) {
          // Nota aberta: corpo vazado (nenhuma válvula), só a cabeça é sólida.
          this.body
            .roundRect(x, tail, w, bottom - tail, 10)
            .fill({ color, alpha: missed ? 0.08 : held ? 0.3 : 0.16 })
            .stroke({ color, width: 2, alpha: missed ? 0.35 : 0.85, alignment: 1 });
        } else {
          this.body.roundRect(x, tail, w, bottom - tail, 10).fill({ color, alpha });
        }
        if (!held && !missed) {
          this.body.roundRect(x, bottom - 12, w, 12, 8).fill({ color: lighten(color, 0.6), alpha });
        }
        if (missed) continue;
        if (open) this.glow.roundRect(x, bottom - 14, w, 14, 8).fill({ color, alpha: 0.8 });
        else this.glow.roundRect(x, tail, w, bottom - tail, 10).fill({ color, alpha: held ? 0.9 : 0.5 });
      }
      if (note.slideHint && !missed) {
        // Dica do slide da 3ª: trilho tracejado do lado de fora.
        const x = L.laneX[2] + L.laneW + 8;
        for (let y = tail; y < bottom - 4; y += 10) {
          this.body.rect(x, y, 4, Math.min(6, bottom - y)).fill({ color, alpha: 0.8 });
        }
      }
    }
  }

  private drawReceptors(frame: FieldFrame): void {
    const L = this.layout;
    const next = frame.nextNote;
    const nextColor = next ? (PARTIAL_COLORS[next.partial] ?? UI.cream) : UI.cream;
    const lead = next ? next.startMs - frame.songMs : Infinity;
    const window = this.msPerBeat * 1.5;
    const approach = next && lead < window && lead > -DEFAULT_WINDOWS.good ? 1 - Math.max(0, lead) / window : 0;
    const matches = next !== null && frame.valves === next.valves;

    // Linha de ataque: acende quando a nota chega.
    const due = next !== null && Math.abs(lead) < 70;
    this.over
      .roundRect(L.left - 16, L.hitY - 2, L.right - L.left + 32, 4, 2)
      .fill({ color: due ? lighten(nextColor, 0.35) : UI.line, alpha: due ? 1 : 0.9 });
    if (due) this.glow.rect(L.left - 16, L.hitY - 5, L.right - L.left + 32, 10).fill({ color: nextColor, alpha: 0.9 });

    VALVE_NUMBERS.forEach((n, i) => {
      const x = this.capX(i);
      const pressed = isPressed(frame.valves, n);
      const wanted = next !== null && isPressed(next.valves, n);
      const cap = this.caps[i];
      cap.scale.set(this.capBaseScale * (pressed ? 0.9 : 1));
      cap.y = L.hitY + (pressed ? 3 : 0);
      cap.alpha = pressed ? 1 : 0.88;

      // PREPARAR: anel que fecha em volta da válvula pedida.
      if (wanted && approach > 0) {
        const radius = L.capR + 7 + (1 - approach) * 16;
        this.over.circle(x, L.hitY, radius).stroke({ width: 3, color: nextColor, alpha: 0.25 + approach * 0.75 });
      }
      if (pressed) {
        const color = matches && wanted ? nextColor : UI.cream;
        this.glow.circle(x, L.hitY, L.capR + 8).fill({ color, alpha: 0.85 });
        this.under.circle(x, L.hitY, L.capR + 10).fill({ color, alpha: 0.18 });
      }
    });

    // Nota aberta pedida: as três válvulas soltas, marcamos com um traço.
    if (next && next.valves === 0 && approach > 0) {
      this.over
        .roundRect(L.left - 12, L.hitY - L.capR - 16, L.right - L.left + 24, 4, 2)
        .fill({ color: nextColor, alpha: 0.3 + approach * 0.6 });
    }
  }

  private drawSopro(frame: FieldFrame): void {
    const L = this.layout;
    const x = L.left;
    const w = L.right - L.left;
    const y = L.soproY;
    this.under.roundRect(x, y, w, 12, 6).fill({ color: UI.lane, alpha: 0.95 });

    // SOPRAR: carrega no último tempo antes da nota e fecha no instante exato.
    const next = frame.nextNote;
    if (next) {
      const lead = next.startMs - frame.songMs;
      if (lead > 0 && lead < this.msPerBeat) {
        const color = PARTIAL_COLORS[next.partial] ?? UI.cream;
        const filled = w * (1 - lead / this.msPerBeat);
        this.body.roundRect(x + (w - filled) / 2, y, filled, 12, 6).fill({ color, alpha: 0.5 });
      }
    }
    if (frame.blowing) {
      this.body.roundRect(x, y, w, 12, 6).fill({ color: UI.brassBright, alpha: 1 });
      this.glow.roundRect(x, y - 2, w, 16, 8).fill({ color: UI.brassBright, alpha: 0.9 });
    }
  }

  private drawMeter(): void {
    const L = this.layout;
    const half = 150;
    const scale = half / DEFAULT_WINDOWS.miss;
    const y = L.meterY;
    const zone = (ms: number, color: number, alpha: number) =>
      this.under.roundRect(L.cx - ms * scale, y - 3, ms * scale * 2, 6, 3).fill({ color, alpha });
    zone(DEFAULT_WINDOWS.miss, UI.lane, 1);
    zone(DEFAULT_WINDOWS.good, JUDGMENT_COLORS.good, 0.25);
    zone(DEFAULT_WINDOWS.great, JUDGMENT_COLORS.great, 0.3);
    zone(DEFAULT_WINDOWS.perfect, JUDGMENT_COLORS.perfect, 0.45);
    this.under.rect(L.cx - 1, y - 9, 2, 18).fill({ color: UI.cream, alpha: 0.6 });

    const now = performance.now();
    for (const tick of this.meterTicks) {
      const age = now - tick.at;
      const alpha = Math.max(0, 1 - age / 7000);
      const x = L.cx + Math.max(-half, Math.min(half, tick.offset * scale));
      this.over.rect(x - 1, y - 8, 2, 16).fill({ color: tick.color, alpha });
    }
    if (this.meterTicks.length > 0) {
      const x = L.cx + Math.max(-half, Math.min(half, this.meterMean * scale));
      this.over.poly([x - 6, y - 16, x + 6, y - 16, x, y - 9]).fill({ color: UI.cream, alpha: 0.95 });
    }
  }

  private animatePopup(): void {
    const age = performance.now() - this.popupAt;
    const alpha = age < 520 ? 1 : Math.max(0, 1 - (age - 520) / 300);
    const pop = age < 110 ? 1.28 - (age / 110) * 0.28 : 1;
    this.popup.alpha = alpha;
    this.popupDetail.alpha = alpha * 0.95;
    this.popup.scale.set(pop);
  }

  private animateParticles(dt: number): void {
    this.particles = this.particles.filter((p) => {
      p.life += dt;
      if (p.life >= p.ttl) {
        p.sprite.destroy();
        return false;
      }
      p.sprite.x += p.vx * dt;
      p.sprite.y += p.vy * dt;
      p.vy += 0.0006 * dt;
      const k = 1 - p.life / p.ttl;
      p.sprite.alpha = k;
      p.sprite.scale.set(0.35 + k * 0.4);
      return true;
    });
  }
}

function rgb(color: number): [number, number, number] {
  return [(color >> 16) & 255, (color >> 8) & 255, color & 255];
}
