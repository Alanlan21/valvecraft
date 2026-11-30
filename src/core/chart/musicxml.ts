/**
 * MusicXML (partwise) → Chart: o que o jogo sabe tocar.
 *
 * É o formato que o MuseScore exporta (e que o OMR gera), então é a porta
 * pra peças maiores. Cada parte é lida de dois jeitos:
 * - `sounding`: todas as notas (acordes, vozes, as duas pautas do piano), em
 *   som real, pro acompanhamento;
 * - `chart`: uma LINHA melódica, a que o jogador toca:
 * - voz principal = a primeira voz com nota na parte, só na pauta 1;
 *   outras vozes viram aviso e ficam de fora;
 * - acorde vira a nota mais aguda (a melodia, quase sempre);
 * - appoggiatura/grace sai (não tem duração no compasso);
 * - repetições e casas de 1ª/2ª são desdobradas na ordem em que se toca;
 *   D.C., D.S., Coda e Fine ainda não: viram aviso.
 * Problemas comuns de OMR (compasso com tempo faltando ou sobrando) viram
 * aviso; compasso curto no meio da peça é completado com pausa.
 *
 * As alturas ficam como estão escritas no arquivo, com a transposição da
 * parte guardada à parte. adaptPart() leva pro instrumento do jogador.
 */
import { spellMidi, toMidi, type Alter, type Midi, type Pitch, type Step } from "../music";
import type { Beats, Chart, ChartEvent, KeySignature, Measure, Meter } from "./chart";
import { child, childrenNamed, childText, parseXml, type XmlElement } from "./xml";

export interface ImportIssue {
  /** "warn" pede atenção na conferência; "info" é só registro. */
  readonly level: "info" | "warn";
  readonly message: string;
}

/** Nota de qualquer voz, em som real, na mesma régua de tempos da Chart. */
export interface SoundingNote {
  readonly midi: Midi;
  readonly start: Beats;
  readonly duration: Beats;
}

export interface ImportedPart {
  readonly id: string;
  readonly name: string;
  /** Semitons do escrito pro som real (trompete em Si♭: -2; em Dó: 0). */
  readonly transpose: number;
  /** Tem melodia pra tocar (a pauta 1 tem nota)? Parte só de mão esquerda acompanha, mas não se toca. */
  readonly playable: boolean;
  /** A linha melódica, com as alturas como escritas no arquivo. */
  readonly chart: Chart;
  /** Todas as notas da parte, em som real, ligaduras juntadas. */
  readonly sounding: readonly SoundingNote[];
  readonly issues: readonly ImportIssue[];
}

export interface ImportedScore {
  /** null quando o arquivo não tem título de verdade (ex.: "Partitura sem título"). */
  readonly title: string | null;
  readonly composer: string | null;
  /** Andamento escrito na partitura (semínimas por minuto), se houver. */
  readonly bpm: number | null;
  readonly parts: readonly ImportedPart[];
}

export class MusicXmlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MusicXmlError";
  }
}

/** Andamento quando a partitura não diz nenhum (o padrão do MuseScore). */
export const DEFAULT_IMPORT_BPM = 120;

const EPS = 1e-6;
const MAX_UNROLLED_MEASURES = 4000;

const PLACEHOLDER_TITLE = /^(untitled( score)?|partitura sem t[ií]tulo|sem t[ií]tulo|t[ií]tulo|title)$/i;
const PLACEHOLDER_COMPOSER = /^(composer|compositor|arranger|arranjador)( ?\/ ?(composer|compositor|arranger|arranjador))?$/i;

const MAJOR_KEYS = ["Cb", "Gb", "Db", "Ab", "Eb", "Bb", "F", "C", "G", "D", "A", "E", "B", "F#", "C#"];
const MINOR_KEYS = ["Abm", "Ebm", "Bbm", "Fm", "Cm", "Gm", "Dm", "Am", "Em", "Bm", "F#m", "C#m", "G#m", "D#m", "A#m"];

export function keyFromFifths(fifths: number, minor = false): KeySignature {
  const clamped = Math.max(-7, Math.min(7, Math.round(fifths)));
  return { fifths: clamped, name: (minor ? MINOR_KEYS : MAJOR_KEYS)[clamped + 7] };
}

// ── Leitura de uma parte ─────────────────────────────────────────────────────

interface RawEvent {
  /** Em semínimas, desde o começo do compasso. */
  pos: Beats;
  dur: Beats;
  pitch: Pitch | null;
  midi: Midi | null;
  tieStart: boolean;
}

/** Nota de qualquer voz ou pauta (pro acompanhamento). */
interface RawNote {
  pos: Beats;
  dur: Beats;
  midi: Midi;
  tieStart: boolean;
  tieStop: boolean;
}

interface RawMeasure {
  /** Número impresso (pode ter letras, ex. "12a"). */
  label: string;
  implicit: boolean;
  /** Só a voz principal (a linha que o jogador toca). */
  events: RawEvent[];
  /** Todas as notas com altura, de todas as vozes e pautas. */
  notes: RawNote[];
  expected: Beats;
  repeatForward: boolean;
  /** Vezes que o trecho toca ao chegar aqui (0 = sem ritornelo). */
  repeatBackward: number;
  endingStart: number[] | null;
  endingStop: boolean;
}

interface PartState {
  divisions: number;
  fifths: number;
  minor: boolean;
  meter: Meter;
  transpose: number;
}

const toNumber = (text: string | undefined): number | undefined => {
  if (text === undefined || text === "") return undefined;
  const n = Number(text);
  return Number.isFinite(n) ? n : undefined;
};

/** "3+2" (compasso composto) soma as partes. */
const sumBeats = (text: string | undefined): number | undefined =>
  text === undefined ? undefined : text.split("+").reduce((total, part) => total + (toNumber(part.trim()) ?? NaN), 0);

function readPitch(el: XmlElement): { pitch: Pitch; midi: Midi } {
  const step = (childText(el, "step") ?? "C").toUpperCase() as Step;
  const alter = Math.round(toNumber(childText(el, "alter")) ?? 0);
  const octave = toNumber(childText(el, "octave")) ?? 4;
  const midi = toMidi({ step, alter: 0, octave }) + alter;
  // Dobrado sustenido/bemol: o jogo só desenha acidente simples, então regrafa.
  const pitch: Pitch = Math.abs(alter) <= 1 ? { step, alter: alter as Alter, octave } : spellMidi(midi, alter > 0 ? "sharp" : "flat");
  return { pitch, midi };
}

function readPart(part: XmlElement, issues: ImportIssue[]): { measures: RawMeasure[]; state: PartState; firstKey: { fifths: number; minor: boolean }; firstMeter: Meter } {
  const state: PartState = { divisions: 1, fifths: 0, minor: false, meter: { beats: 4, unit: 4 }, transpose: 0 };
  let firstKey: { fifths: number; minor: boolean } | null = null;
  let firstMeter: Meter | null = null;
  let mainVoice: string | null = null;
  let grace = 0;
  let chords = 0;
  let otherVoices = 0;
  let unpitched = 0;
  const measures: RawMeasure[] = [];

  childrenNamed(part, "measure").forEach((m, index) => {
    const label = m.attrs.number ?? String(index + 1);
    const raw: RawMeasure = {
      label,
      implicit: m.attrs.implicit === "yes",
      events: [],
      notes: [],
      expected: 0,
      repeatForward: false,
      repeatBackward: 0,
      endingStart: null,
      endingStop: false,
    };
    let pos = 0; // em divisions
    let lastStart = 0; // começo da última nota fora de acorde (o acorde soa junto com ela)
    let lastMain: RawEvent | null = null;

    for (const node of m.children) {
      if (node.name === "attributes") {
        state.divisions = toNumber(childText(node, "divisions")) ?? state.divisions;
        const key = child(node, "key");
        if (key) {
          state.fifths = toNumber(childText(key, "fifths")) ?? state.fifths;
          state.minor = childText(key, "mode") === "minor";
          if (!firstKey) firstKey = { fifths: state.fifths, minor: state.minor };
          else if (firstKey.fifths !== state.fifths) {
            issues.push({ level: "warn", message: `Mudança de tom no compasso ${label}: a pauta pode mostrar acidentes a mais.` });
          }
        }
        const time = child(node, "time");
        if (time) {
          const beats = sumBeats(childText(time, "beats"));
          const unit = toNumber(childText(time, "beat-type"));
          if (beats && unit) state.meter = { beats, unit };
          if (!firstMeter) firstMeter = state.meter;
          else if (firstMeter.beats !== state.meter.beats || firstMeter.unit !== state.meter.unit) {
            issues.push({ level: "warn", message: `Mudança de compasso no compasso ${label}: a pauta segue mostrando ${firstMeter.beats}/${firstMeter.unit}.` });
          }
        }
        const transpose = child(node, "transpose");
        if (transpose) {
          state.transpose = (toNumber(childText(transpose, "chromatic")) ?? 0) + 12 * (toNumber(childText(transpose, "octave-change")) ?? 0);
        }
      } else if (node.name === "note") {
        if (child(node, "grace")) {
          grace++;
          continue;
        }
        if (child(node, "cue")) continue;
        const voice = childText(node, "voice") ?? "1";
        const staff = childText(node, "staff") ?? "1";
        const dur = (toNumber(childText(node, "duration")) ?? 0) / state.divisions;
        const pitchEl = child(node, "pitch");
        const read = pitchEl ? readPitch(pitchEl) : null;
        if (!pitchEl && !child(node, "rest")) unpitched++;
        if (read && mainVoice === null && staff === "1") mainVoice = voice;
        const isMain = staff === "1" && voice === (mainVoice ?? voice);
        const isChord = child(node, "chord") !== undefined;
        if (!isChord) lastStart = pos;
        const ties = childrenNamed(node, "tie");
        if (read) {
          raw.notes.push({
            pos: lastStart / state.divisions,
            dur,
            midi: read.midi,
            tieStart: ties.some((t) => t.attrs.type === "start"),
            tieStop: ties.some((t) => t.attrs.type === "stop"),
          });
        }

        if (isChord) {
          // Mesma hora da nota anterior: fica a mais aguda.
          chords++;
          if (isMain && read && lastMain && (lastMain.midi === null || read.midi > lastMain.midi)) {
            lastMain.pitch = read.pitch;
            lastMain.midi = read.midi;
          }
          continue;
        }
        if (isMain) {
          const tieStart = ties.some((t) => t.attrs.type === "start");
          lastMain = { pos: pos / state.divisions, dur, pitch: read?.pitch ?? null, midi: read?.midi ?? null, tieStart };
          raw.events.push(lastMain);
        } else if (read) {
          otherVoices++;
        }
        pos += dur * state.divisions;
      } else if (node.name === "backup") {
        pos -= toNumber(childText(node, "duration")) ?? 0;
      } else if (node.name === "forward") {
        pos += toNumber(childText(node, "duration")) ?? 0;
      } else if (node.name === "barline") {
        const repeat = child(node, "repeat");
        if (repeat?.attrs.direction === "forward") raw.repeatForward = true;
        if (repeat?.attrs.direction === "backward") raw.repeatBackward = toNumber(repeat.attrs.times) ?? 2;
        const ending = child(node, "ending");
        if (ending) {
          if (ending.attrs.type === "start") {
            raw.endingStart = (ending.attrs.number ?? "1").split(/[,\s]+/).map(Number).filter((n) => n > 0);
          } else {
            raw.endingStop = true;
          }
        }
      } else if (node.name === "direction" || node.name === "sound") {
        const sound = node.name === "sound" ? node : child(node, "sound");
        if (sound && (sound.attrs.dacapo === "yes" || sound.attrs.dalsegno || sound.attrs.tocoda || sound.attrs.fine)) {
          issues.push({ level: "warn", message: `Compasso ${label}: D.C., D.S., Coda e Fine ainda não são seguidos; a peça toca direto.` });
        }
      }
    }

    raw.expected = (state.meter.beats * 4) / state.meter.unit;
    measures.push(raw);
  });

  if (grace > 0) issues.push({ level: "info", message: `${grace} appoggiatura(s) ficaram de fora.` });
  if (chords > 0) issues.push({ level: "info", message: `${chords} nota(s) de acorde: você toca a mais aguda, o resto vai pro acompanhamento.` });
  if (otherVoices > 0) issues.push({ level: "info", message: `${otherVoices} nota(s) de outras vozes vão pro acompanhamento (você toca uma linha).` });
  if (unpitched > 0) issues.push({ level: "warn", message: `${unpitched} nota(s) sem altura (percussão) viraram pausa.` });

  return {
    measures,
    state,
    firstKey: firstKey ?? { fifths: 0, minor: false },
    firstMeter: firstMeter ?? state.meter,
  };
}

// ── Compassos: lacunas, sobras e repetições ──────────────────────────────────

interface CleanMeasure {
  label: string;
  events: RawEvent[];
  length: Beats;
}

/** Ordena a voz principal, preenche buracos com pausa e confere o tamanho do compasso. */
function cleanMeasures(raws: RawMeasure[], issues: ImportIssue[]): CleanMeasure[] {
  return raws.map((raw, index) => {
    const sorted = [...raw.events].sort((a, b) => a.pos - b.pos);
    const events: RawEvent[] = [];
    let cursor = 0;
    for (const event of sorted) {
      if (event.pos > cursor + EPS) {
        events.push({ pos: cursor, dur: event.pos - cursor, pitch: null, midi: null, tieStart: false });
        cursor = event.pos;
      }
      if (event.pos < cursor - EPS) continue; // sobreposição na mesma voz: ignora a que chega atrasada
      events.push(event);
      cursor = event.pos + event.dur;
    }

    const isFirst = index === 0;
    const isLast = index === raws.length - 1;
    let length = cursor;
    if (length < raw.expected - EPS && !isFirst && !isLast && !raw.implicit) {
      issues.push({
        level: "warn",
        message: `Compasso ${raw.label} tem ${fmt(length)} tempo(s), o compasso pede ${fmt(raw.expected)}: completei com pausa.`,
      });
      events.push({ pos: length, dur: raw.expected - length, pitch: null, midi: null, tieStart: false });
      length = raw.expected;
    } else if (length > raw.expected + EPS) {
      issues.push({
        level: "warn",
        message: `Compasso ${raw.label} tem ${fmt(length)} tempos, o compasso pede ${fmt(raw.expected)}.`,
      });
    }
    if (length < EPS) {
      // Compasso vazio (acontece em OMR): vira um compasso de pausa.
      events.push({ pos: 0, dur: raw.expected, pitch: null, midi: null, tieStart: false });
      length = raw.expected;
    }
    return { label: raw.label, events, length };
  });
}

const fmt = (beats: Beats) => (Math.round(beats * 100) / 100).toLocaleString("pt-BR");

/** Ordem em que os compassos tocam, com ritornelos e casas de 1ª/2ª desdobrados. */
export function playOrder(raws: readonly Pick<RawMeasure, "repeatForward" | "repeatBackward" | "endingStart" | "endingStop">[]): number[] {
  const order: number[] = [];
  const played = new Map<number, number>();
  let sectionStart = 0;
  let pass = 1;
  let i = 0;
  while (i < raws.length && order.length < MAX_UNROLLED_MEASURES) {
    const m = raws[i];
    if (m.repeatForward && sectionStart !== i) {
      sectionStart = i;
      pass = 1;
    }
    if (m.endingStart && !m.endingStart.includes(pass)) {
      // Casa que não é desta passada: pula até o fim dela.
      let j = i;
      while (j < raws.length - 1 && !raws[j].endingStop) j++;
      i = j + 1;
      continue;
    }
    order.push(i);
    if (m.repeatBackward > 0) {
      const times = played.get(i) ?? 1;
      if (times < m.repeatBackward) {
        played.set(i, times + 1);
        pass = times + 1;
        i = sectionStart;
        continue;
      }
      played.delete(i);
      pass = 1;
      sectionStart = i + 1;
    }
    i++;
  }
  return order;
}

// ── Montagem da Chart ────────────────────────────────────────────────────────

function buildChart(
  title: string,
  composer: string | undefined,
  bpm: number,
  meter: Meter,
  key: KeySignature,
  clean: CleanMeasure[],
  order: number[],
  issues: ImportIssue[],
): Chart {
  const events: ChartEvent[] = [];
  const measures: Measure[] = [];
  let start = 0;
  order.forEach((source, index) => {
    const m = clean[source];
    for (const e of m.events) {
      const at = start + e.pos;
      events.push(
        e.pitch && e.midi !== null
          ? { kind: "note", pitch: e.pitch, midi: e.midi, start: at, duration: e.dur, tieToNext: e.tieStart, measure: index }
          : { kind: "rest", start: at, duration: e.dur, measure: index },
      );
    }
    measures.push({ index, start, duration: m.length });
    start += m.length;
  });

  // Ligadura sem nota igual em seguida (comum em OMR) é ignorada.
  let brokenTies = 0;
  const fixed = events.map((event, i) => {
    if (event.kind !== "note" || !event.tieToNext) return event;
    const next = events[i + 1];
    if (next?.kind === "note" && next.midi === event.midi) return event;
    brokenTies++;
    return { ...event, tieToNext: false };
  });
  if (brokenTies > 0) issues.push({ level: "info", message: `${brokenTies} ligadura(s) sem nota igual em seguida foram ignoradas.` });

  const fullMeasure = (meter.beats * 4) / meter.unit;
  const first = measures[0]?.duration ?? 0;
  return {
    title,
    composer,
    meter,
    key,
    bpm,
    events: fixed,
    measures,
    pickup: measures.length > 1 && first < fullMeasure - EPS ? first : 0,
    totalBeats: start,
  };
}

/**
 * Todas as notas da parte na ordem em que se toca, em som real. Ligadura junta
 * as notas (até atravessando a barra); a mesma altura no mesmo instante em
 * duas vozes (uníssono) toca uma vez só, a mais longa.
 */
function soundingNotes(raws: RawMeasure[], clean: CleanMeasure[], order: number[], transpose: number): SoundingNote[] {
  const notes: { midi: Midi; start: Beats; duration: Beats }[] = [];
  const open = new Map<Midi, { midi: Midi; start: Beats; duration: Beats }>();
  const onset = new Map<string, { midi: Midi; start: Beats; duration: Beats }>();
  let start = 0;
  for (const source of order) {
    for (const n of [...raws[source].notes].sort((a, b) => a.pos - b.pos)) {
      const at = start + n.pos;
      const tied = n.tieStop ? open.get(n.midi) : undefined;
      if (tied && Math.abs(tied.start + tied.duration - at) < EPS) {
        tied.duration += n.dur;
        if (!n.tieStart) open.delete(n.midi);
        continue;
      }
      const key = `${n.midi}@${at.toFixed(4)}`;
      const unison = onset.get(key);
      if (unison) {
        unison.duration = Math.max(unison.duration, n.dur);
        continue;
      }
      const note = { midi: n.midi + transpose, start: at, duration: n.dur };
      notes.push(note);
      onset.set(key, note);
      if (n.tieStart) open.set(n.midi, note);
      else open.delete(n.midi);
    }
    start += clean[source].length;
  }
  return notes.sort((a, b) => a.start - b.start || a.midi - b.midi);
}

/** A parte que o jogador toca: a pedida, se der; senão a de trompete; senão a primeira tocável. */
export function playerPart(score: ImportedScore, partId?: string): ImportedPart {
  const playable = score.parts.filter((p) => p.playable);
  return (
    playable.find((p) => p.id === partId) ??
    playable.find((p) => /tromp|trump|tpt|corn|flugel|fliscorne/i.test(p.name)) ??
    playable[0] // importMusicXml garante pelo menos uma
  );
}

/**
 * O que toca junto com a parte do jogador, em som real e em ordem de tempo: as
 * outras partes inteiras e, da parte dele, o que não é a melodia que ele toca
 * (resto do acorde, segunda voz, mão esquerda do piano).
 */
export function accompanimentFor(score: ImportedScore, playerPartId: string): SoundingNote[] {
  const at = (midi: Midi, start: Beats) => `${midi}@${start.toFixed(4)}`;
  const notes: SoundingNote[] = [];
  for (const part of score.parts) {
    if (part.id !== playerPartId) {
      notes.push(...part.sounding);
      continue;
    }
    const melody = new Set(part.chart.events.flatMap((e) => (e.kind === "note" ? [at(e.midi + part.transpose, e.start)] : [])));
    notes.push(...part.sounding.filter((n) => !melody.has(at(n.midi, n.start))));
  }
  return notes.sort((a, b) => a.start - b.start || a.midi - b.midi);
}

function readTempo(root: XmlElement): number | null {
  // Busca em largura com ponteiro (shift() seria quadrático num arquivo grande).
  const queue: XmlElement[] = [root];
  for (let head = 0; head < queue.length; head++) {
    const el = queue[head];
    if (el.name === "sound" && toNumber(el.attrs.tempo)) return toNumber(el.attrs.tempo)!;
    if (el.name === "metronome") {
      const perMinute = toNumber(childText(el, "per-minute"));
      const unit = childText(el, "beat-unit");
      const factor = { whole: 4, half: 2, quarter: 1, eighth: 0.5, "16th": 0.25 }[unit ?? "quarter"] ?? 1;
      const dotted = child(el, "beat-unit-dot") ? 1.5 : 1;
      if (perMinute) return perMinute * factor * dotted;
    }
    queue.push(...el.children);
  }
  return null;
}

function realText(text: string | undefined, placeholder: RegExp): string | null {
  const value = text?.trim();
  return value && !placeholder.test(value) ? value : null;
}

/** Lê o arquivo inteiro. Lança MusicXmlError quando não dá pra usar. */
export function importMusicXml(source: string): ImportedScore {
  const root = parseXml(source);
  if (root.name === "score-timewise") throw new MusicXmlError("Partitura em formato \"timewise\" ainda não é suportada; exporte do MuseScore de novo.");
  if (root.name !== "score-partwise") throw new MusicXmlError("Isso não parece um MusicXML (falta <score-partwise>).");

  const title = realText(childText(child(root, "work"), "work-title"), PLACEHOLDER_TITLE) ?? realText(childText(root, "movement-title"), PLACEHOLDER_TITLE);
  const creator = childrenNamed(child(root, "identification"), "creator").find((c) => c.attrs.type === "composer");
  const composer = realText(creator?.text, PLACEHOLDER_COMPOSER);
  const tempo = readTempo(root);
  const bpm = tempo !== null ? Math.round(tempo) : null;

  const names = new Map<string, string>();
  for (const sp of childrenNamed(child(root, "part-list"), "score-part")) {
    names.set(sp.attrs.id ?? "", childText(sp, "part-name") || childText(child(sp, "score-instrument"), "instrument-name") || "Parte");
  }

  const read = [];
  for (const part of childrenNamed(root, "part")) {
    const issues: ImportIssue[] = [];
    const { measures, state, firstKey, firstMeter } = readPart(part, issues);
    if (!measures.some((m) => m.notes.length > 0)) continue; // parte sem nota nenhuma
    const playable = measures.some((m) => m.events.some((e) => e.pitch));
    const clean = cleanMeasures(measures, issues);
    const order = playOrder(measures);
    if (order.length >= MAX_UNROLLED_MEASURES) throw new MusicXmlError("As repetições desta partitura não terminam; confira os ritornelos.");
    if (order.length > measures.length) issues.push({ level: "info", message: `Repetições desdobradas: ${measures.length} compassos escritos viram ${order.length} tocados.` });
    let lastWithNote = -1;
    order.forEach((m, i) => {
      if (measures[m].notes.length > 0) lastWithNote = i;
    });
    read.push({ id: part.attrs.id ?? `P${read.length + 1}`, issues, state, firstKey, firstMeter, measures, clean, order, lastWithNote, playable });
  }
  if (!read.some((r) => r.playable)) throw new MusicXmlError("Nenhuma parte com notas nesta partitura.");

  // Compassos vazios no fim (o MuseScore cria 32 por padrão) só fariam esperar.
  // O corte vale pra partitura toda: se outra parte ainda toca, a pausa fica.
  const end = Math.max(...read.map((r) => r.lastWithNote)) + 1;
  const parts = read.map((r): ImportedPart => {
    const order = r.order.slice(0, end);
    const cut = r.order.length - order.length;
    if (cut > 0) r.issues.push({ level: "info", message: `${cut} compasso(s) vazio(s) no fim ficaram de fora.` });
    const chart = buildChart(
      title ?? "Partitura importada",
      composer ?? undefined,
      bpm ?? DEFAULT_IMPORT_BPM,
      r.firstMeter,
      keyFromFifths(r.firstKey.fifths, r.firstKey.minor),
      r.clean,
      order,
      r.issues,
    );
    return {
      id: r.id,
      name: names.get(r.id) ?? r.id,
      transpose: r.state.transpose,
      playable: r.playable,
      chart,
      sounding: soundingNotes(r.measures, r.clean, order, r.state.transpose),
      issues: r.issues,
    };
  });
  return { title, composer, bpm, parts };
}

// ── Adaptação pro instrumento do jogador ─────────────────────────────────────

/** Quantas quintas a armadura anda quando a música sobe `semitones`. */
function fifthsFor(semitones: number): number {
  const steps = (((semitones * 7) % 12) + 12) % 12;
  return steps > 6 ? steps - 12 : steps;
}

/**
 * Leva a parte pra escrita do instrumento do jogador (ex.: parte de flauta,
 * em som real, vira escrita de trompete em Si♭: um tom acima) e, se pedido,
 * muda de oitava pra caber na extensão.
 */
export function adaptPart(part: ImportedPart, targetTransposition: number, octaveShift = 0): Chart {
  const shift = part.transpose - targetTransposition + 12 * octaveShift;
  if (shift === 0) return part.chart;
  const minor = part.chart.key.name.endsWith("m");
  let fifths = part.chart.key.fifths + fifthsFor(shift);
  if (fifths > 6) fifths -= 12;
  if (fifths < -6) fifths += 12;
  const prefer = fifths >= 0 ? "sharp" : "flat";
  return {
    ...part.chart,
    key: keyFromFifths(fifths, minor),
    events: part.chart.events.map((event) =>
      event.kind === "note" ? { ...event, midi: event.midi + shift, pitch: spellMidi(event.midi + shift, prefer) } : event,
    ),
  };
}
