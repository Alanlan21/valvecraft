import { describe, expect, it } from "vitest";
import { TRUMPET_BB, TRUMPET_C } from "../music";
import { playNotes } from "./chart";
import { countOutOfRange, fitRange, playableChart, suggestOctave } from "./fit";
import { accompanimentFor, adaptPart, DEFAULT_IMPORT_BPM, importMusicXml, MusicXmlError, playOrder } from "./musicxml";
import { parseXml, XmlError } from "./xml";

// ── Montadores de MusicXML sintético (divisions = 4: semínima = 4) ──────────

const TYPES: Record<number, string> = { 16: "whole", 12: "half", 8: "half", 6: "quarter", 4: "quarter", 2: "eighth", 1: "16th" };

/** Nota: "C4", "F#5", "Bb3"; dur em divisions (4 = semínima). */
function n(name: string, dur = 4, extra = ""): string {
  const [, step, acc, octave] = /^([A-G])(#|b)?(\d)$/.exec(name)!;
  const alter = acc === "#" ? "<alter>1</alter>" : acc === "b" ? "<alter>-1</alter>" : "";
  return `<note><pitch><step>${step}</step>${alter}<octave>${octave}</octave></pitch><duration>${dur}</duration><voice>1</voice><type>${TYPES[dur] ?? "quarter"}</type>${extra}</note>`;
}
const r = (dur = 4) => `<note><rest/><duration>${dur}</duration><voice>1</voice></note>`;
const measureRest = () => `<note><rest measure="yes"/><duration>16</duration><voice>1</voice></note>`;
const tieStart = '<tie type="start"/>';
const tieStop = '<tie type="stop"/>';

function attributes({ fifths = 0, beats = 4, unit = 4, transpose = 0 } = {}) {
  const tr = transpose ? `<transpose><diatonic>-1</diatonic><chromatic>${transpose}</chromatic></transpose>` : "";
  return `<attributes><divisions>4</divisions><key><fifths>${fifths}</fifths></key><time><beats>${beats}</beats><beat-type>${unit}</beat-type></time><clef><sign>G</sign><line>2</line></clef>${tr}</attributes>`;
}

interface PartSpec {
  id?: string;
  name?: string;
  measures: string[];
}

function score(parts: PartSpec[], header = ""): string {
  const list = parts.map((p, i) => `<score-part id="${p.id ?? `P${i + 1}`}"><part-name>${p.name ?? "Trompete em Bb"}</part-name></score-part>`).join("");
  const body = parts
    .map((p, i) => {
      const ms = p.measures.map((m, k) => `<measure number="${k + 1}">${m}</measure>`).join("");
      return `<part id="${p.id ?? `P${i + 1}`}">${ms}</part>`;
    })
    .join("");
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0">${header}<part-list>${list}</part-list>${body}</score-partwise>`;
}

/** Nota com voz, pauta e acorde (piano a duas mãos). */
function pn(name: string, dur: number, { voice = 1, staff = 1, chord = false, extra = "" } = {}): string {
  const [, step, acc, octave] = /^([A-G])(#|b)?(\d)$/.exec(name)!;
  const alter = acc === "#" ? "<alter>1</alter>" : acc === "b" ? "<alter>-1</alter>" : "";
  return `<note>${chord ? "<chord/>" : ""}<pitch><step>${step}</step>${alter}<octave>${octave}</octave></pitch><duration>${dur}</duration>${extra}<voice>${voice}</voice><type>${TYPES[dur] ?? "quarter"}</type><staff>${staff}</staff></note>`;
}
const backup = (dur: number) => `<backup><duration>${dur}</duration></backup>`;

const onePart = (...measures: string[]) => score([{ measures }]);
const notesOf = (xml: string) => importMusicXml(xml).parts[0].chart.events.filter((e) => e.kind === "note");

// ── XML ─────────────────────────────────────────────────────────────────────

describe("parseXml", () => {
  it("lê declaração, DOCTYPE, comentário, atributos e entidades", () => {
    const root = parseXml(`<?xml version="1.0"?><!DOCTYPE a [<!ENTITY x "y">]><!-- oi --><a k='1' j="dois &amp; três"><b/>texto &lt;ok&gt;<c>&#65;</c></a>`);
    expect(root.name).toBe("a");
    expect(root.attrs).toEqual({ k: "1", j: "dois & três" });
    expect(root.children.map((c) => c.name)).toEqual(["b", "c"]);
    expect(root.text).toBe("texto <ok>");
    expect(root.children[1].text).toBe("A");
  });

  it("acusa tag fechada errado", () => {
    expect(() => parseXml("<a><b></a>")).toThrow(XmlError);
  });
});

// ── Leitura ─────────────────────────────────────────────────────────────────

describe("importMusicXml: o básico", () => {
  it("lê notas, compasso, tom, andamento, título e compositor", () => {
    const xml = score(
      [{ measures: [attributes({ fifths: 1 }) + '<direction><sound tempo="90"/></direction>' + n("G4") + n("A4") + n("B4") + n("C5")] }],
      "<work><work-title>Marcha</work-title></work><identification><creator type=\"composer\">Sousa</creator></identification>",
    );
    const imported = importMusicXml(xml);
    const { chart } = imported.parts[0];
    expect(imported.title).toBe("Marcha");
    expect(imported.composer).toBe("Sousa");
    expect(imported.bpm).toBe(90);
    expect(chart.meter).toEqual({ beats: 4, unit: 4 });
    expect(chart.key).toEqual({ fifths: 1, name: "G" });
    expect(chart.events.map((e) => [e.kind, e.start, e.duration])).toEqual([
      ["note", 0, 1],
      ["note", 1, 1],
      ["note", 2, 1],
      ["note", 3, 1],
    ]);
    expect(chart.totalBeats).toBe(4);
  });

  it("título e compositor de exemplo do MuseScore contam como vazios", () => {
    const xml = score(
      [{ measures: [attributes() + n("C4", 16)] }],
      '<work><work-title>Partitura sem título</work-title></work><identification><creator type="composer">Compositor / arranjador</creator></identification>',
    );
    const imported = importMusicXml(xml);
    expect(imported.title).toBeNull();
    expect(imported.composer).toBeNull();
    expect(imported.bpm).toBeNull();
    expect(imported.parts[0].chart.bpm).toBe(DEFAULT_IMPORT_BPM);
  });

  it("andamento pelo metrônomo com mínima vira semínimas", () => {
    const metronome = '<direction><direction-type><metronome><beat-unit>half</beat-unit><per-minute>60</per-minute></metronome></direction-type></direction>';
    expect(importMusicXml(onePart(attributes() + metronome + n("C4", 16))).bpm).toBe(120);
  });

  it("pausa de compasso inteiro e ligadura (que vira uma nota só pra tocar)", () => {
    const xml = onePart(attributes() + measureRest(), n("C5", 8, tieStart) + n("C5", 4, tieStop) + r());
    const { chart } = importMusicXml(xml).parts[0];
    expect(chart.events[0]).toMatchObject({ kind: "rest", start: 0, duration: 4 });
    expect(playNotes(chart).map((p) => [p.start, p.duration])).toEqual([[4, 3]]);
  });

  it("anacruse: primeiro compasso curto", () => {
    const xml = onePart(attributes() + n("G4"), n("C5", 16));
    const { chart } = importMusicXml(xml).parts[0];
    expect(chart.pickup).toBe(1);
    expect(chart.measures.map((m) => m.duration)).toEqual([1, 4]);
  });
});

describe("importMusicXml: o que OMR e vozes deixam", () => {
  it("compasso curto no meio é completado com pausa e vira aviso", () => {
    const xml = onePart(attributes() + n("C4", 16), n("D4", 8), n("E4", 16));
    const part = importMusicXml(xml).parts[0];
    expect(part.chart.measures.map((m) => m.duration)).toEqual([4, 4, 4]);
    expect(part.chart.events[2]).toMatchObject({ kind: "rest", start: 6, duration: 2 });
    expect(part.issues.some((i) => i.level === "warn" && i.message.includes("Compasso 2"))).toBe(true);
  });

  it("segunda voz (depois de <backup>) fica de fora; acorde fica com a mais aguda; appoggiatura sai", () => {
    const grace = '<note><grace/><pitch><step>D</step><octave>5</octave></pitch><voice>1</voice><type>eighth</type></note>';
    const chordTop = '<note><chord/><pitch><step>G</step><octave>5</octave></pitch><duration>8</duration><voice>1</voice><type>half</type></note>';
    const voice2 = '<backup><duration>16</duration></backup><note><pitch><step>C</step><octave>4</octave></pitch><duration>16</duration><voice>2</voice><type>whole</type></note>';
    const xml = onePart(attributes() + grace + n("E5", 8) + chordTop + n("F5", 8) + voice2);
    const part = importMusicXml(xml).parts[0];
    const notes = part.chart.events.filter((e) => e.kind === "note");
    expect(notes.map((e) => e.kind === "note" && e.midi)).toEqual([79, 77]);
    expect(part.issues.map((i) => i.message).join(" ")).toMatch(/outras vozes/);
  });

  it("ligadura sem nota igual em seguida é ignorada", () => {
    const xml = onePart(attributes() + n("C4", 8, tieStart) + n("D4", 8));
    expect(notesOf(xml).map((e) => e.kind === "note" && e.tieToNext)).toEqual([false, false]);
  });

  it("não é MusicXML: erro claro", () => {
    expect(() => importMusicXml("<html><body/></html>")).toThrow(MusicXmlError);
  });
});

describe("acompanhamento: todas as notas, em som real", () => {
  it("acorde, segunda pauta e ligadura atravessando a barra", () => {
    const piano = score([
      {
        name: "Piano",
        measures: [
          attributes() + pn("C5", 8) + pn("E5", 8, { chord: true }) + pn("G5", 8, { chord: true }) + pn("E5", 8) + backup(16) + pn("C3", 16, { voice: 5, staff: 2, extra: tieStart }),
          pn("D5", 16) + backup(16) + pn("C3", 16, { voice: 5, staff: 2, extra: tieStop }),
        ],
      },
    ]);
    const part = importMusicXml(piano).parts[0];
    expect(part.sounding.map((n) => [n.midi, n.start, n.duration])).toEqual([
      [48, 0, 8],
      [72, 0, 2],
      [76, 0, 2],
      [79, 0, 2],
      [76, 2, 2],
      [74, 4, 4],
    ]);
    // A linha melódica continua sendo a de cima.
    expect(part.chart.events.flatMap((e) => (e.kind === "note" ? [e.midi] : []))).toEqual([79, 76, 74]);
  });

  it("a mesma nota em duas vozes no mesmo instante toca uma vez, a mais longa", () => {
    const xml = onePart(attributes() + pn("E4", 8) + pn("G4", 8) + backup(16) + pn("E4", 16, { voice: 2 }));
    expect(importMusicXml(xml).parts[0].sounding.map((n) => [n.midi, n.start, n.duration])).toEqual([
      [64, 0, 4],
      [67, 2, 2],
    ]);
  });

  it("junto do jogador: as outras partes e o resto da parte dele, sem a melodia", () => {
    const xml = score([
      { id: "P1", name: "Trompete em Bb", measures: [attributes({ transpose: -2 }) + n("D5", 8) + pn("B4", 8, { chord: true }) + n("E5", 8), n("F5", 16)] },
      { id: "P2", name: "Piano", measures: [attributes() + pn("C3", 16), pn("F3", 16)] },
    ]);
    const imported = importMusicXml(xml);
    expect(accompanimentFor(imported, "P1").map((n) => [n.midi, n.start, n.duration])).toEqual([
      [48, 0, 4],
      [69, 0, 2], // Si4 escrito pro trompete em Si♭ soa Lá4
      [53, 4, 4],
    ]);
    // Tocando o piano, o trompete inteiro acompanha (em som real).
    expect(accompanimentFor(imported, "P2").map((n) => n.midi)).toEqual([69, 72, 74, 75]);
  });

  it("parte só de mão esquerda acompanha, mas não é tocável", () => {
    const leftHand = [attributes() + '<note><rest/><duration>16</duration><voice>1</voice><staff>1</staff></note>' + backup(16) + pn("C3", 16, { voice: 5, staff: 2 })];
    const both = importMusicXml(score([{ id: "P1", measures: [attributes() + n("C5", 16)] }, { id: "P2", name: "Piano", measures: leftHand }]));
    expect(both.parts.map((part) => [part.id, part.playable])).toEqual([
      ["P1", true],
      ["P2", false],
    ]);
    expect(both.parts[1].sounding).toEqual([{ midi: 48, start: 0, duration: 4 }]);
    expect(() => importMusicXml(score([{ name: "Piano", measures: leftHand }]))).toThrow(MusicXmlError);
  });

  it("repetição desdobrada vale pro acompanhamento", () => {
    const repeat = '<barline location="right"><repeat direction="backward"/></barline>';
    const xml = score([
      { id: "P1", measures: [attributes() + n("C5", 16) + repeat, n("D5", 16)] },
      { id: "P2", name: "Piano", measures: [attributes() + pn("C3", 16) + repeat, pn("G3", 16)] },
    ]);
    expect(accompanimentFor(importMusicXml(xml), "P1").map((n) => [n.midi, n.start])).toEqual([
      [48, 0],
      [48, 4],
      [55, 8],
    ]);
  });
});

describe("compassos vazios no fim", () => {
  it("são cortados (MuseScore cria 32 compassos por padrão)", () => {
    const part = importMusicXml(onePart(attributes() + n("C4", 16), n("D4", 16), measureRest(), measureRest())).parts[0];
    expect(part.chart.measures).toHaveLength(2);
    expect(part.chart.totalBeats).toBe(8);
    expect(part.issues).toContainEqual({ level: "info", message: "2 compasso(s) vazio(s) no fim ficaram de fora." });
  });

  it("ficam enquanto outra parte ainda toca", () => {
    const xml = score([
      { id: "A", measures: [attributes() + n("C4", 16), measureRest(), measureRest()] },
      { id: "B", name: "Piano", measures: [attributes() + n("E4", 16), n("F4", 16), measureRest()] },
    ]);
    const [a, b] = importMusicXml(xml).parts;
    expect(a.chart.measures).toHaveLength(2);
    expect(b.chart.measures).toHaveLength(2);
  });
});

describe("repetições", () => {
  const flags = { repeatForward: false, repeatBackward: 0, endingStart: null as number[] | null, endingStop: false };

  it("ritornelo simples toca o trecho duas vezes", () => {
    const ms = [flags, { ...flags, repeatForward: true }, { ...flags, repeatBackward: 2 }, flags];
    expect(playOrder(ms)).toEqual([0, 1, 2, 1, 2, 3]);
  });

  it("casas de 1ª e 2ª", () => {
    const ms = [
      flags,
      { ...flags, repeatForward: true },
      flags,
      { ...flags, endingStart: [1], endingStop: true, repeatBackward: 2 },
      { ...flags, endingStart: [2], endingStop: true },
      flags,
    ];
    expect(playOrder(ms)).toEqual([0, 1, 2, 3, 1, 2, 4, 5]);
  });

  it("ritornelo sem começo marcado volta pro início", () => {
    const ms = [flags, { ...flags, repeatBackward: 2 }, flags];
    expect(playOrder(ms)).toEqual([0, 1, 0, 1, 2]);
  });

  it("vem do arquivo: barline com repeat e ending", () => {
    const fwd = '<barline location="left"><repeat direction="forward"/></barline>';
    const end1 = '<barline location="left"><ending number="1" type="start"/></barline>';
    const back = '<barline location="right"><ending number="1" type="stop"/><repeat direction="backward"/></barline>';
    const end2 = '<barline location="left"><ending number="2" type="start"/></barline><barline location="right"><ending number="2" type="discontinue"/></barline>';
    const xml = onePart(attributes() + fwd + n("C4", 16), end1 + n("D4", 16) + back, end2 + n("E4", 16));
    expect(notesOf(xml).map((e) => e.kind === "note" && e.midi)).toEqual([60, 62, 60, 64]);
  });
});

describe("adaptPart: escrita do instrumento do jogador", () => {
  const bbPart = () => importMusicXml(onePart(attributes({ transpose: -2 }) + n("C4") + n("E4") + n("G4") + n("C5"))).parts[0];
  const concertPart = () => importMusicXml(score([{ name: "Flauta", measures: [attributes() + n("C5") + n("D5") + n("E5") + n("F5")] }])).parts[0];

  it("parte em Si♭ no trompete em Si♭: a mesma Chart, sem cópia", () => {
    const part = bbPart();
    expect(adaptPart(part, TRUMPET_BB.transposition)).toBe(part.chart);
    expect(part.chart.events.map((e) => e.kind === "note" && e.midi)).toEqual([60, 64, 67, 72]);
  });

  it("parte em Si♭ no trompete em Dó: um tom abaixo, armadura de Si♭", () => {
    const chart = adaptPart(bbPart(), TRUMPET_C.transposition);
    expect(chart.events.map((e) => e.kind === "note" && e.midi)).toEqual([58, 62, 65, 70]);
    expect(chart.key).toEqual({ fifths: -2, name: "Bb" });
    expect(chart.events[0]).toMatchObject({ pitch: { step: "B", alter: -1, octave: 3 } });
  });

  it("parte em som real (flauta) no trompete em Si♭: um tom acima, Ré maior", () => {
    const chart = adaptPart(concertPart(), TRUMPET_BB.transposition);
    expect(chart.events.map((e) => e.kind === "note" && e.midi)).toEqual([74, 76, 78, 79]);
    expect(chart.key).toEqual({ fifths: 2, name: "D" });
  });

  it("oitava abaixo pra caber na extensão", () => {
    const chart = adaptPart(concertPart(), TRUMPET_BB.transposition, -1);
    expect(chart.events.map((e) => e.kind === "note" && e.midi)).toEqual([62, 64, 66, 67]);
  });
});

describe("encaixe na extensão do trompete (Fá#3 a Dó6 escritos)", () => {
  const { low, high } = TRUMPET_BB.range;
  // Parte de flauta (som real) uma oitava acima do que o trompete toca bem.
  const flute = () =>
    importMusicXml(score([{ name: "Flauta", measures: [attributes() + n("C6") + n("D6") + n("E6") + n("F6")] }])).parts[0];

  it("conta e dobra só as notas de fora, mantendo a grafia", () => {
    const part = importMusicXml(onePart(attributes({ transpose: -2 }) + n("E3") + n("C4") + n("D6") + n("C4"))).parts[0];
    expect(countOutOfRange(part.chart, low, high)).toBe(2);
    const { chart, moved } = fitRange(part.chart, low, high);
    expect(moved).toBe(2);
    expect(chart.events.map((e) => e.kind === "note" && e.midi)).toEqual([64, 60, 74, 60]);
    expect(chart.events[2]).toMatchObject({ pitch: { step: "D", alter: 0, octave: 5 } });
  });

  it("ligadura conta uma vez e as duas metades descem juntas", () => {
    const part = importMusicXml(onePart(attributes({ transpose: -2 }) + n("D6", 8, tieStart) + n("D6", 8, tieStop), n("C5", 16))).parts[0];
    const { chart, moved } = fitRange(part.chart, low, high);
    expect(moved).toBe(1);
    expect(playNotes(chart).map((note) => [note.midi, note.duration])).toEqual([[74, 4], [72, 4]]);
  });

  it("tudo dentro: devolve a mesma Chart", () => {
    const part = importMusicXml(onePart(attributes({ transpose: -2 }) + n("C4") + n("G4") + n("C5") + n("G5"))).parts[0];
    expect(fitRange(part.chart, low, high).chart).toBe(part.chart);
  });

  it("sugere a oitava que deixa menos notas de fora", () => {
    expect(suggestOctave(flute(), TRUMPET_BB)).toBe(-1);
    const comfy = importMusicXml(onePart(attributes({ transpose: -2 }) + n("C4") + n("E4") + n("G4") + n("C5"))).parts[0];
    expect(suggestOctave(comfy, TRUMPET_BB)).toBe(0);
  });

  it("peça jogável: escrita do instrumento, oitava, título e andamento escolhidos", () => {
    const { chart, moved } = playableChart(flute(), TRUMPET_BB, { title: "Minha flauta", composer: null, bpm: 90, octave: -1 });
    expect(moved).toBe(0);
    expect(chart).toMatchObject({ title: "Minha flauta", composer: undefined, bpm: 90 });
    expect(chart.events.map((e) => e.kind === "note" && e.midi)).toEqual([74, 76, 78, 79]);
  });
});
