/**
 * Áudio do jogo, só com Web Audio nativo: um AudioContext (fonte da verdade do
 * tempo), um sampler de trompete e o clique do metrônomo.
 *
 * Antes o sampler era do Tone.js, mas no Firefox ele recusa um AudioContext
 * nativo ("param must be an AudioParam") e o carregamento travava pra sempre.
 * O que o jogo usava dele (tocar a amostra mais próxima em outra velocidade)
 * cabe em poucas linhas aqui, sem dependência.
 */
import type { Midi } from "../core/music";

/** Amostras em altura REAL (som), por MIDI. Créditos em public/samples/CREDITS.md. */
const TRUMPET_SAMPLES: ReadonlyArray<readonly [Midi, string]> = [
  [53, "F3.mp3"],
  [57, "A3.mp3"],
  [60, "C4.mp3"],
  [63, "Ds4.mp3"],
  [65, "F4.mp3"],
  [67, "G4.mp3"],
  [70, "As4.mp3"],
  [74, "D5.mp3"],
  [77, "F5.mp3"],
  [81, "A5.mp3"],
  [84, "C6.mp3"],
];

/** Volume geral do trompete (-4 dB) e quanto a nota leva pra sumir ao soltar. */
const MASTER_GAIN = 10 ** (-4 / 20);
const RELEASE_S = 0.18;
/** Se o download das amostras empacar, o jogo segue sem elas depois disso. */
const LOAD_TIMEOUT_MS = 15_000;
/** Quanto esperar o navegador liberar o áudio antes de jogar sem som. */
const RESUME_WAIT_MS = 1500;

export type AudioStatus = { readonly ok: true } | { readonly ok: false; readonly reason: string };

interface Voice {
  readonly source: AudioBufferSourceNode;
  readonly gain: GainNode;
}

class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private clickBus: GainNode | null = null;
  private buffers = new Map<Midi, AudioBuffer>();
  private loading: Promise<AudioStatus> | null = null;
  private voice: Voice | null = null;

  /**
   * Cria o contexto e carrega as amostras (uma vez só). Nunca rejeita: se as
   * amostras não vierem, o status diz por quê e o jogo roda só com o clique.
   */
  load(): Promise<AudioStatus> {
    this.loading ??= this.setup();
    return this.loading;
  }

  private async setup(): Promise<AudioStatus> {
    // "interactive" pede o menor buffer que o sistema aguenta.
    const ctx = (this.ctx = new AudioContext({ latencyHint: "interactive" }));

    this.master = ctx.createGain();
    this.master.gain.value = MASTER_GAIN;
    this.master.connect(ctx.destination);

    this.clickBus = ctx.createGain();
    this.clickBus.gain.value = 0.5;
    this.clickBus.connect(ctx.destination);

    try {
      await withTimeout(this.loadSamples(ctx), LOAD_TIMEOUT_MS);
      return { ok: true };
    } catch (error) {
      console.error("Valvecraft: amostras de trompete não carregaram", error);
      return { ok: false, reason: error instanceof Error ? error.message : String(error) };
    }
  }

  private async loadSamples(ctx: AudioContext): Promise<void> {
    const base = `${import.meta.env.BASE_URL}samples/trumpet/`;
    const loaded = await Promise.all(
      TRUMPET_SAMPLES.map(async ([midi, file]) => {
        const response = await fetch(base + file);
        if (!response.ok) throw new Error(`${file} respondeu ${response.status}`);
        return [midi, await ctx.decodeAudioData(await response.arrayBuffer())] as const;
      }),
    );
    this.buffers = new Map(loaded);
  }

  /**
   * Navegadores só liberam áudio depois de um gesto do usuário: chamar no
   * clique/tecla que começa a partida. Diz se o áudio está rodando. Sem saída
   * de som (ou com o navegador segurando), resume() pode nunca responder, então
   * a espera tem limite e o jogo segue sem som.
   */
  async unlock(): Promise<boolean> {
    await this.load();
    const ctx = this.ctx;
    if (!ctx) return false;
    if (ctx.state !== "running") {
      await Promise.race([ctx.resume(), new Promise((resolve) => setTimeout(resolve, RESUME_WAIT_MS))]);
    }
    return ctx.state === "running";
  }

  get context(): AudioContext {
    if (!this.ctx) throw new Error("Áudio ainda não carregado");
    return this.ctx;
  }

  /** Começa a soar uma nota (altura real) até noteOff. Uma de cada vez, como no trompete. */
  noteOn(concert: Midi): void {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.buffers.size === 0) return;
    this.noteOff();

    // Amostra mais próxima, tocada mais rápida ou mais lenta até a altura pedida.
    const [sampleMidi, buffer] = nearest(this.buffers, concert);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = 2 ** ((concert - sampleMidi) / 12);

    // Rampa de 3 ms na entrada: evita o estalo de começar no meio da onda.
    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(0.9, now + 0.003);

    source.connect(gain).connect(this.master);
    source.start(now);
    source.onended = () => gain.disconnect();
    this.voice = { source, gain };
  }

  noteOff(): void {
    const ctx = this.ctx;
    const voice = this.voice;
    if (!ctx || !voice) return;
    this.voice = null;
    // setTargetAtTime parte do valor atual, seja qual for a automação em curso:
    // a nota some em ~RELEASE_S sem estalo (e funciona igual em todo navegador).
    const now = ctx.currentTime;
    voice.gain.gain.cancelScheduledValues(now);
    voice.gain.gain.setTargetAtTime(0, now, RELEASE_S / 4);
    voice.source.stop(now + RELEASE_S + 0.05);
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

/** A amostra de MIDI mais perto do pedido (o mapa nunca está vazio aqui). */
function nearest(buffers: Map<Midi, AudioBuffer>, target: Midi): readonly [Midi, AudioBuffer] {
  let best: readonly [Midi, AudioBuffer] | null = null;
  for (const entry of buffers) {
    if (!best || Math.abs(entry[0] - target) < Math.abs(best[0] - target)) best = entry;
  }
  return best!;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`demorou mais de ${ms / 1000} s`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

export const audio = new AudioEngine();
