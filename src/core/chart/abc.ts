/**
 * Parser do subconjunto de ABC que o Valvecraft usa no repertório.
 *
 * ABC é um padrão aberto de partitura em texto (abcnotation.com): legível,
 * diff limpo no git e com muito repertório de domínio público disponível.
 *
 * Suportado: T C M L Q K no cabeçalho; notas com ^ _ = e oitavas ' ,;
 * durações (2, 3/2, /2, /, //); pausas z/x; barras | || |]; ligadura -;
 * anacruse. Comentários com %. Anotações "..." e decorações !...! são ignoradas.
 * Fora (erro explícito, nunca silêncio): repetições, acordes, quiálteras,
 * ritmo pontuado com > <, apojaturas.
 */
import { pitch, toMidi, type Alter, type Step } from "../music";
import {
  measureLength,
  type Beats,
  type Chart,
  type ChartEvent,
  type KeySignature,
  type Measure,
  type Meter,
} from "./chart";

export class AbcError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AbcError";
  }
}

// ── Cabeçalho ───────────────────────────────────────────────────────────────

function parseFraction(text: string, field: string): number {
  const match = /^\s*(\d+)\s*\/\s*(\d+)\s*$/.exec(text);
  if (!match) throw new AbcError(`${field} inválido: "${text}"`);
  return Number(match[1]) / Number(match[2]);
}

function parseMeter(text: string): Meter {
  const t = text.trim();
  if (t === "C") return { beats: 4, unit: 4 };
  if (t === "C|") return { beats: 2, unit: 2 };
  const match = /^(\d+)\/(\d+)$/.exec(t);
  if (!match) throw new AbcError(`Compasso (M:) inválido: "${text}"`);
  return { beats: Number(match[1]), unit: Number(match[2]) };
}

/** "1/4=90" ou "90" (semínima). Devolve semínimas por minuto. */
function parseTempo(text: string): number {
  const t = text.trim();
  const full = /^(\d+)\/(\d+)\s*=\s*(\d+(?:\.\d+)?)$/.exec(t);
  if (full) {
    const noteWhole = Number(full[1]) / Number(full[2]);
    return Number(full[3]) * (noteWhole / 0.25);
  }
  if (/^\d+(?:\.\d+)?$/.test(t)) return Number(t);
  throw new AbcError(`Andamento (Q:) inválido: "${text}"`);
}

const MAJOR_FIFTHS: Record<string, number> = {
  C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, "F#": 6, "C#": 7,
  F: -1, Bb: -2, Eb: -3, Ab: -4, Db: -5, Gb: -6, Cb: -7,
};

function parseKey(text: string): KeySignature {
  const t = text.trim().split(/\s+/)[0] ?? "C";
  const minor = /m$/.test(t) && !/^[A-G][#b]?maj/.test(t);
  const tonic = minor ? t.slice(0, -1) : t;
  const major = MAJOR_FIFTHS[tonic];
  if (major === undefined) throw new AbcError(`Tonalidade (K:) não suportada: "${text}"`);
  // Menor relativa: 3 quintas abaixo da maior de mesma tônica.
  return { fifths: minor ? major - 3 : major, name: t };
}

const SHARP_ORDER: readonly Step[] = ["F", "C", "G", "D", "A", "E", "B"];
const FLAT_ORDER: readonly Step[] = ["B", "E", "A", "D", "G", "C", "F"];

/** Alteração que a armadura dá a cada nota. */
export function keyAlterations(key: KeySignature): Record<Step, Alter> {
  const alters: Record<Step, Alter> = { C: 0, D: 0, E: 0, F: 0, G: 0, A: 0, B: 0 };
  if (key.fifths > 0) SHARP_ORDER.slice(0, key.fifths).forEach((s) => (alters[s] = 1));
  if (key.fifths < 0) FLAT_ORDER.slice(0, -key.fifths).forEach((s) => (alters[s] = -1));
  return alters;
}

// ── Corpo ───────────────────────────────────────────────────────────────────

const UNSUPPORTED: Record<string, string> = {
  "(": "quiálteras",
  "[": "acordes",
  "{": "apojaturas",
  ">": "ritmo pontuado com >",
  "<": "ritmo pontuado com <",
};

interface Cursor {
  text: string;
  i: number;
}

/** Lê a duração depois da nota: "", "2", "3/2", "/2", "/", "//", "3/". */
function readDuration(c: Cursor): number {
  const start = c.i;
  let num = "";
  while (/\d/.test(c.text[c.i] ?? "")) num += c.text[c.i++];
  let value = num ? Number(num) : 1;
  let slashes = 0;
  while (c.text[c.i] === "/") {
    c.i++;
    slashes++;
    let den = "";
    while (/\d/.test(c.text[c.i] ?? "")) den += c.text[c.i++];
    if (den) {
      value /= Number(den);
      if (slashes > 1) throw new AbcError(`Duração inválida perto de "${c.text.slice(start, c.i)}"`);
    } else {
      value /= 2;
    }
  }
  return value;
}

export function parseAbc(source: string): Chart {
  const header: Record<string, string> = {};
  const bodyLines: string[] = [];
  let inBody = false;

  for (const rawLine of source.split(/\r?\n/)) {
    const line = rawLine.replace(/%.*$/, "").trim();
    if (!line) continue;
    const field = /^([A-Za-z]):\s*(.*)$/.exec(line);
    if (!inBody && field) {
      // Primeiro valor de cada campo vale (ex.: título principal).
      header[field[1]] ??= field[2];
      if (field[1] === "K") inBody = true;
      continue;
    }
    if (!inBody) throw new AbcError("O cabeçalho precisa terminar com K: antes das notas");
    bodyLines.push(line);
  }

  if (!header.T) throw new AbcError("Falta o título (T:)");
  const meter = parseMeter(header.M ?? "4/4");
  // Padrão do ABC: L = 1/16 se o compasso for menor que 3/4, senão 1/8.
  const unitWhole = header.L
    ? parseFraction(header.L, "L:")
    : meter.beats / meter.unit < 0.75 ? 1 / 16 : 1 / 8;
  const unitBeats = unitWhole * 4;
  const bpm = parseTempo(header.Q ?? "100");
  const key = parseKey(header.K ?? "C");
  const keyAlters = keyAlterations(key);
  const fullMeasure = measureLength(meter);

  const events: ChartEvent[] = [];
  const measureDurations: Beats[] = [];
  let measureStart: Beats = 0;
  let now: Beats = 0;
  // Acidente explícito vale até o fim do compasso para a mesma nota e oitava.
  let measureAccidentals = new Map<string, Alter>();
  let ended = false;

  const closeMeasure = () => {
    const duration = now - measureStart;
    if (duration > 1e-9) measureDurations.push(duration);
    measureStart = now;
    measureAccidentals = new Map();
  };

  const c: Cursor = { text: bodyLines.join(" "), i: 0 };
  while (c.i < c.text.length) {
    const ch = c.text[c.i];

    if (/\s/.test(ch)) {
      c.i++;
      continue;
    }
    if (ended) throw new AbcError("Há notas depois do fim |]");

    if (ch === ":" || (ch === "|" && c.text[c.i + 1] === ":")) {
      throw new AbcError("Repetições (|: :|) ainda não são suportadas");
    }
    if (ch === "|") {
      c.i++;
      if (c.text[c.i] === "]") {
        c.i++;
        ended = true;
      } else if (c.text[c.i] === "|") {
        c.i++;
      }
      closeMeasure();
      continue;
    }
    if (ch === '"') {
      const close = c.text.indexOf('"', c.i + 1);
      if (close === -1) throw new AbcError("Anotação sem aspas de fechamento");
      c.i = close + 1;
      continue;
    }
    if (ch === "!") {
      const close = c.text.indexOf("!", c.i + 1);
      if (close === -1) throw new AbcError("Decoração !...! sem fechamento");
      c.i = close + 1;
      continue;
    }
    if (ch === "." || ch === "~") {
      c.i++;
      continue;
    }
    if (UNSUPPORTED[ch]) throw new AbcError(`Ainda não suportado: ${UNSUPPORTED[ch]}`);

    // Pausa
    if (ch === "z" || ch === "x") {
      c.i++;
      const duration = readDuration(c) * unitBeats;
      events.push({ kind: "rest", start: now, duration, measure: measureDurations.length });
      now += duration;
      continue;
    }

    // Nota: [acidente] letra [oitava] [duração] [-]
    let explicit: Alter | null = null;
    if (ch === "^" || ch === "_" || ch === "=") {
      if (c.text[c.i + 1] === ch && ch !== "=") throw new AbcError("Acidentes dobrados não são suportados");
      explicit = ch === "^" ? 1 : ch === "_" ? -1 : 0;
      c.i++;
    }
    const letter = c.text[c.i];
    if (!/[A-Ga-g]/.test(letter ?? "")) {
      throw new AbcError(`Símbolo inesperado "${letter ?? ch}" na posição ${c.i}`);
    }
    c.i++;
    let octave = letter === letter.toUpperCase() ? 4 : 5;
    while (c.text[c.i] === "'" || c.text[c.i] === ",") {
      octave += c.text[c.i] === "'" ? 1 : -1;
      c.i++;
    }
    const step = letter.toUpperCase() as Step;
    const accidentalKey = `${step}${octave}`;
    if (explicit !== null) measureAccidentals.set(accidentalKey, explicit);
    const alter = measureAccidentals.get(accidentalKey) ?? keyAlters[step];

    const duration = readDuration(c) * unitBeats;
    const tieToNext = c.text[c.i] === "-";
    if (tieToNext) c.i++;

    const p = pitch(step, octave, alter);
    events.push({
      kind: "note",
      pitch: p,
      midi: toMidi(p),
      start: now,
      duration,
      tieToNext,
      measure: measureDurations.length,
    });
    now += duration;
  }
  closeMeasure();

  // Ligadura só faz sentido entre notas de mesma altura.
  events.forEach((event, index) => {
    if (event.kind !== "note" || !event.tieToNext) return;
    const next = events[index + 1];
    if (!next || next.kind !== "note" || next.midi !== event.midi) {
      throw new AbcError(`Ligadura sem nota igual em seguida (compasso ${event.measure + 1})`);
    }
  });

  // Compassos: só o primeiro (anacruse) e o último podem ser incompletos.
  measureDurations.forEach((duration, index) => {
    const isEdge = index === 0 || index === measureDurations.length - 1;
    const tooLong = duration - fullMeasure > 1e-9;
    const tooShort = fullMeasure - duration > 1e-9;
    if (tooLong || (tooShort && !isEdge)) {
      throw new AbcError(
        `Compasso ${index + 1} tem ${duration} tempos; o compasso pede ${fullMeasure}`,
      );
    }
  });

  const first = measureDurations[0] ?? 0;
  const pickup = first < fullMeasure - 1e-9 && measureDurations.length > 1 ? first : 0;
  let start = 0;
  const measures: Measure[] = measureDurations.map((duration, index) => {
    const m = { index, start, duration };
    start += duration;
    return m;
  });

  return {
    title: header.T,
    composer: header.C,
    meter,
    key,
    bpm,
    events,
    measures,
    pickup,
    totalBeats: now,
  };
}
