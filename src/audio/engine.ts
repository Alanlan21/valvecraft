/**
 * Áudio do jogo: um AudioContext nativo (fonte da verdade do tempo), o
 * sampler de trompete do Tone.js e o clique do metrônomo.
 *
 * O contexto é nosso (nativo) e entregue ao Tone, pra que o relógio
 * (getOutputTimestamp, outputLatency) venha direto do navegador.
 */
import * as Tone from "tone";
import { frequency, type Midi } from "../core/music";

/** Samples em altura REAL (som), créditos em public/samples/CREDITS.md. */
const TRUMPET_SAMPLES: Record<string, string> = {
  F3: "F3.mp3",
  A3: "A3.mp3",
  C4: "C4.mp3",
  "D#4": "Ds4.mp3",
  F4: "F4.mp3",
  G4: "G4.mp3",
  "A#4": "As4.mp3",
  D5: "D5.mp3",
  F5: "F5.mp3",
  A5: "A5.mp3",
  C6: "C6.mp3",
};

class AudioEngine {
  private ctx: AudioContext | null = null;
  private sampler: Tone.Sampler | null = null;
  private clickBus: GainNode | null = null;
  private loading: Promise<void> | null = null;
  private sounding: string | null = null;

  /** Cria o contexto e carrega os samples (uma vez só). */
  load(): Promise<void> {
    this.loading ??= this.setup();
    return this.loading;
  }

  private async setup(): Promise<void> {
    // "interactive" pede o menor buffer que o sistema aguenta; lookAhead 0
    // faz o Tone tocar na hora (sem os 100 ms de antecedência padrão).
    this.ctx = new AudioContext({ latencyHint: "interactive" });
    Tone.setContext(new Tone.Context({ context: this.ctx, lookAhead: 0 }));

    const master = new Tone.Volume(-4).toDestination();
    this.sampler = new Tone.Sampler({
      urls: TRUMPET_SAMPLES,
      baseUrl: `${import.meta.env.BASE_URL}samples/trumpet/`,
      release: 0.18,
    }).connect(master);

    this.clickBus = this.ctx.createGain();
    this.clickBus.gain.value = 0.5;
    this.clickBus.connect(this.ctx.destination);

    await Tone.loaded();
  }

  /** Navegadores só liberam áudio depois de um gesto do usuário. */
  async unlock(): Promise<void> {
    await this.load();
    if (this.ctx?.state !== "running") await this.ctx?.resume();
    await Tone.start();
  }

  get context(): AudioContext {
    if (!this.ctx) throw new Error("Áudio ainda não carregado");
    return this.ctx;
  }

  /** Começa a soar uma nota (altura real) até noteOff. Uma de cada vez, como no trompete. */
  noteOn(concert: Midi): void {
    if (!this.sampler) return;
    this.noteOff();
    const name = Tone.Frequency(frequency(concert), "hz").toNote();
    this.sampler.triggerAttack(name, Tone.now(), 0.9);
    this.sounding = name;
  }

  noteOff(): void {
    if (!this.sampler || !this.sounding) return;
    this.sampler.triggerRelease(this.sounding, Tone.now());
    this.sounding = null;
  }

  /** Clique agendado no relógio do áudio (preciso mesmo com a thread ocupada). */
  click(atContextTime: number, accent: boolean): void {
    if (!this.ctx || !this.clickBus) return;
    const osc = this.ctx.createOscillator();
    const env = this.ctx.createGain();
    osc.type = "triangle";
    osc.frequency.value = accent ? 1760 : 1175;
    env.gain.setValueAtTime(0, atContextTime);
    env.gain.linearRampToValueAtTime(accent ? 0.9 : 0.55, atContextTime + 0.002);
    env.gain.exponentialRampToValueAtTime(0.001, atContextTime + 0.06);
    osc.connect(env).connect(this.clickBus);
    osc.start(atContextTime);
    osc.stop(atContextTime + 0.07);
  }

  setClickVolume(value: number): void {
    if (this.clickBus) this.clickBus.gain.value = value;
  }
}

export const audio = new AudioEngine();
