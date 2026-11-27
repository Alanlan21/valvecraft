import { describe, expect, it } from "vitest";
import { inRange, optionsFor, pitchId, TRUMPET_BB } from "../music";
import { isDrawableDuration, measureLength, playNotes, type NoteEvent } from "./chart";
import { chartOf, SONGS } from "./songs";

describe.each(SONGS.map((s) => [s.id, s] as const))("repertório: %s", (_, song) => {
  const chart = chartOf(song);
  const notes = chart.events.filter((e): e is NoteEvent => e.kind === "note");

  it("parseia com título e notas", () => {
    expect(chart.title.length).toBeGreaterThan(0);
    expect(notes.length).toBeGreaterThan(4);
  });

  it("toda nota está na extensão e tem dedilhado", () => {
    for (const n of notes) {
      expect(inRange(TRUMPET_BB, n.midi), pitchId(n.pitch)).toBe(true);
      expect(optionsFor(TRUMPET_BB, n.midi).length, pitchId(n.pitch)).toBeGreaterThan(0);
    }
  });

  it("toda duração é desenhável na pauta", () => {
    for (const e of chart.events) expect(isDrawableDuration(e.duration), `${e.kind} ${e.duration}`).toBe(true);
  });

  it("anacruse + último compasso fecham um compasso inteiro", () => {
    if (chart.pickup === 0) return;
    const last = chart.measures[chart.measures.length - 1];
    expect(chart.pickup + last.duration).toBe(measureLength(chart.meter));
  });
});

describe("ritmo de verdade (o que a v1 errava)", () => {
  const byId = (id: string) => chartOf(SONGS.find((s) => s.id === id)!);

  it("Parabéns é 3/4 com anacruse pontuada", () => {
    const chart = byId("parabens");
    expect(chart.meter).toEqual({ beats: 3, unit: 4 });
    expect(chart.pickup).toBe(1);
    expect(chart.events.slice(0, 2).map((e) => e.duration)).toEqual([0.75, 0.25]);
  });

  it("Ode à Alegria termina as frases com semínima pontuada + colcheia", () => {
    const durations = playNotes(byId("ode-to-joy-simple")).map((n) => n.duration);
    expect(durations.slice(12, 15)).toEqual([1.5, 0.5, 2]);
  });

  it("Brilha, Brilha tem mínimas (a v1 trocava por notas repetidas)", () => {
    const durations = playNotes(byId("twinkle-twinkle")).map((n) => n.duration);
    expect(durations.filter((d) => d === 2).length).toBe(6);
  });

  it("o exercício de ritmo liga o Sol por cima da barra", () => {
    const notes = playNotes(byId("ritmo-sol-aberto"));
    expect(notes[notes.length - 1].duration).toBe(4);
  });
});
