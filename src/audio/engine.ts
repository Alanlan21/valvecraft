/**
 * Áudio do jogo, só com Web Audio nativo: um AudioContext (fonte da verdade do
 * tempo), um sampler de trompete, um de piano (acompanhamento) e o clique do
 * metrônomo, cada um no seu barramento de volume.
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

/** Piano em altura real, uma amostra a cada terça menor (Salamander, ver CREDITS.md). */
const PIANO_SAMPLES: ReadonlyArray<readonly [Midi, string]> = [
  "A1", "C2", "Ds2", "Fs2", "A2", "C3", "Ds3", "Fs3", "A3", "C4", "Ds4",
  "Fs4", "A4", "C5", "Ds5", "Fs5", "A5", "C6", "Ds6", "Fs6", "A6", "C7",
].map((name) => [noteMidi(name), `${name}.mp3`] as const);

/** Volume geral do trompete (-4 dB) e quanto a nota leva pra sumir ao soltar. */
const MASTER_GAIN = 10 ** (-4 / 20);
const RELEASE_S = 0.18;
/** Piano atrás do trompete; acorde de várias notas não pode estourar. */
const PIANO_BUS_GAIN = 10 ** (-6 / 20);
const PIANO_NOTE_GAIN = 0.32;
const PIANO_RELEASE_S = 0.35;
/** O compressor do piano olha 6 ms à frente (Chrome e Firefox): a nota sai antes pra chegar na hora. */
const COMPRESSOR_LOOKAHEAD_S = 0.006;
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
  private pianoBus: GainNode | null = null;
  private buffers = new Map<Midi, AudioBuffer>();
  private pianoBuffers = new Map<Midi, AudioBuffer>();
  private loading: Promise<AudioStatus> | null = null;
  private pianoLoading: Promise<AudioStatus> | null = null;
  private voice: Voice | null = null;
  private accompanimentVolume = 1;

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

    // Piano: volume próprio e um compressor que segura acorde grande sem estourar.
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -12;
    limiter.knee.value = 6;
    limiter.ratio.value = 6;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.2;
    limiter.connect(ctx.destination);
    this.pianoBus = ctx.createGain();
    this.pianoBus.gain.value = PIANO_BUS_GAIN * this.accompanimentVolume;
    this.pianoBus.connect(limiter);

    try {
      await withTimeout(this.loadSamples(ctx), LOAD_TIMEOUT_MS);
      return { ok: true };
    } catch (error) {
      console.error("Valvecraft: amostras de trompete não carregaram", error);
      return { ok: false, reason: error instanceof Error ? error.message : String(error) };
    }
  }

  private async loadSamples(ctx: AudioContext): Promise<void> {
    this.buffers = await fetchSamples(ctx, "trumpet", TRUMPET_SAMPLES);
  }

  /**
   * Piano do acompanhamento, baixado só quando uma peça precisa (~1,5 MB).
   * Nunca rejeita: sem piano, o jogo segue com o trompete sozinho.
   */
  loadPiano(): Promise<AudioStatus> {
    this.pianoLoading ??= (async (): Promise<AudioStatus> => {
      await this.load();
      if (!this.ctx) return { ok: false, reason: "sem áudio" };
      try {
        this.pianoBuffers = await withTimeout(fetchSamples(this.ctx, "piano", PIANO_SAMPLES), LOAD_TIMEOUT_MS);
        return { ok: true };
      } catch (error) {
        console.error("Valvecraft: amostras de piano não carregaram", error);
        this.pianoLoading = null; // deixa tentar de novo na próxima peça
        return { ok: false, reason: error instanceof Error ? error.message : String(error) };
      }
    })();
    return this.pianoLoading;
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

  /** 0 a 1. Vale na hora, até no meio da música. */
  setAccompanimentVolume(value: number): void {
    this.accompanimentVolume = value;
    if (this.pianoBus) this.pianoBus.gain.setTargetAtTime(PIANO_BUS_GAIN * value, this.pianoBus.context.currentTime, 0.02);
  }

  /**
   * Nota de piano agendada no relógio do áudio (altura real), várias ao mesmo
   * tempo. Devolve como cortar a nota (pausa, recomeço), ou null sem piano.
   */
  pianoNote(atContextTime: number, concert: Midi, durationS: number, velocity = 0.7): (() => void) | null {
    const ctx = this.ctx;
    if (!ctx || !this.pianoBus || this.pianoBuffers.size === 0) return null;
    const at = Math.max(ctx.currentTime, atContextTime - COMPRESSOR_LOOKAHEAD_S);
    const [sampleMidi, buffer] = nearest(this.pianoBuffers, concert);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = 2 ** ((concert - sampleMidi) / 12);

    // Ataque curto, sustenta o que a amostra der e abafa no fim da duração (o abafador).
    const gain = ctx.createGain();
    const peak = PIANO_NOTE_GAIN * velocity;
    const end = at + Math.max(0.05, durationS);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(peak, at + 0.002);
    gain.gain.setValueAtTime(peak, end);
    gain.gain.setTargetAtTime(0, end, PIANO_RELEASE_S / 4);
    source.connect(gain).connect(this.pianoBus);
    source.start(at);
    source.stop(end + PIANO_RELEASE_S + 0.1);
    source.onended = () => gain.disconnect();

    return () => {
      const now = ctx.currentTime;
      try {
        if (now < at) {
          source.stop(); // ainda nem começou: não toca
          return;
        }
        gain.gain.cancelScheduledValues(now);
        gain.gain.setTargetAtTime(0, now, 0.02);
        source.stop(now + 0.12);
      } catch {
        // Já tinha acabado.
      }
    };
  }
}

/** "Ds4" → 63. Nome de arquivo com "s" no lugar de sustenido. */
function noteMidi(name: string): Midi {
  const [, letter, sharp, octave] = /^([A-G])(s?)(\d)$/.exec(name)!;
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[letter as "C"];
  return 12 * (Number(octave) + 1) + base + (sharp ? 1 : 0);
}

async function fetchSamples(ctx: AudioContext, folder: string, files: ReadonlyArray<readonly [Midi, string]>): Promise<Map<Midi, AudioBuffer>> {
  const base = `${import.meta.env.BASE_URL}samples/${folder}/`;
  const loaded = await Promise.all(
    files.map(async ([midi, file]) => {
      const response = await fetch(base + file);
      if (!response.ok) throw new Error(`${folder}/${file} respondeu ${response.status}`);
      return [midi, await ctx.decodeAudioData(await response.arrayBuffer())] as const;
    }),
  );
  return new Map(loaded);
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
