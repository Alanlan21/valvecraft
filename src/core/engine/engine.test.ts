import { describe, expect, it } from "vitest";
import { chartOf, playNotes, songById } from "../chart";
import { OPEN, TRUMPET_BB, valves, type Valves } from "../music";
import { CHORD_GRACE_MS, InputMachine, type InputAction } from "./input";
import { DEFAULT_WINDOWS, Judge, type JudgeEvent, type NoteOutcome } from "./judge";
import { gradeFor, ScoreKeeper, timingStats } from "./scoring";
import { timedNotes, timeline, type TimedNote } from "./timing";

const note = (id: number, midi: number, startMs: number, durationMs = 500): TimedNote => ({
  id,
  midi,
  startMs,
  durationMs,
});

const judged = (events: JudgeEvent[]): NoteOutcome[] =>
  events.flatMap((e) => (e.type === "judged" ? [e.outcome] : []));

describe("Judge: só o ataque julga", () => {
  it("segurar o dedilhado sem soprar não acerta nada", () => {
    const judge = new Judge([note(0, 64, 1000)], TRUMPET_BB);
    expect(judged(judge.tick(1000 + DEFAULT_WINDOWS.miss + 1))).toEqual([
      { noteId: 0, judgment: "miss", short: false },
    ]);
  });

  it("duas notas iguais (Sol Sol) com um ataque só: 1 acerto + 1 erro", () => {
    const judge = new Judge([note(0, 67, 1000), note(1, 67, 1500)], TRUMPET_BB);
    const first = judged(judge.attack(1000, OPEN));
    const rest = judged(judge.tick(1500 + DEFAULT_WINDOWS.miss + 1));
    expect(first.map((o) => o.judgment)).toEqual(["perfect"]);
    expect(rest.map((o) => o.judgment)).toEqual(["miss"]);
  });

  it("Ré4 com 1-3 acerta, sem slide (o bug da v1)", () => {
    const judge = new Judge([note(0, 62, 1000)], TRUMPET_BB);
    expect(judged(judge.attack(1010, valves(1, 3)))[0].judgment).toBe("perfect");
  });
});

describe("Judge: tempo e dedilhado", () => {
  it.each([
    [0, "perfect"],
    [-40, "perfect"],
    [60, "great"],
    [-110, "good"],
    [150, "miss"],
  ] as const)("offset %i ms → %s", (offset, expected) => {
    const judge = new Judge([note(0, 60, 1000)], TRUMPET_BB);
    const [outcome] = judged(judge.attack(1000 + offset, OPEN));
    expect(outcome.judgment).toBe(expected);
    expect(outcome.offsetMs).toBe(offset);
  });

  it("válvula errada no tempo certo: dedilhado", () => {
    const judge = new Judge([note(0, 62, 1000)], TRUMPET_BB);
    expect(judged(judge.attack(1000, valves(1, 2)))[0].judgment).toBe("wrong");
  });

  it("ataque longe de tudo é solto: não julga nota nenhuma", () => {
    const judge = new Judge([note(0, 60, 1000)], TRUMPET_BB);
    expect(judge.attack(400, OPEN).map((e) => e.type)).toEqual(["stray"]);
    expect(judge.outcome(0)).toBeUndefined();
  });

  it("ataque vai pra nota mais próxima, não pra mais antiga", () => {
    const judge = new Judge([note(0, 60, 1000), note(1, 60, 1200)], TRUMPET_BB);
    const [outcome] = judged(judge.attack(1160, OPEN));
    expect(outcome.noteId).toBe(1);
  });

  it("semicolcheia atrasada continua sendo dela, não da próxima (Parabéns, fá fá mi)", () => {
    // Fá5 (1) de 150 ms e logo depois Mi5 (aberta). Ataque 81 ms atrasado com a 1:
    // está mais perto do Mi5 (-69), mas só o Fá5 aceita esse dedilhado.
    const judge = new Judge([note(0, 77, 11250, 150), note(1, 76, 11400)], TRUMPET_BB);
    const [outcome] = judged(judge.attack(11331, valves(1)));
    expect(outcome).toMatchObject({ noteId: 0, judgment: "good", offsetMs: 81 });
    expect(judge.outcome(1)).toBeUndefined();
  });

  it("dedilhado da nota seguinte, mas ela longe demais: dedilhado errado na atual", () => {
    // Ré4 (1-3) agora e Dó4 (aberta) 150 ms depois. Ataque no Ré4 com a mão aberta.
    const judge = new Judge([note(0, 62, 1000), note(1, 60, 1150)], TRUMPET_BB);
    const [outcome] = judged(judge.attack(1000, OPEN));
    expect(outcome).toMatchObject({ noteId: 0, judgment: "wrong" });
    expect(judge.outcome(1)).toBeUndefined();
  });
});

describe("Judge: sustentação", () => {
  it("soltar na metade de uma nota longa marca curta", () => {
    const judge = new Judge([note(0, 60, 1000, 1200)], TRUMPET_BB);
    judge.attack(1000, OPEN);
    expect(judge.release(1600).map((e) => e.type)).toEqual(["released-early"]);
    expect(judge.outcome(0)?.short).toBe(true);
  });

  it("segurar até o fim completa a nota", () => {
    const judge = new Judge([note(0, 60, 1000, 1200)], TRUMPET_BB);
    judge.attack(1000, OPEN);
    expect(judge.tick(2200).map((e) => e.type)).toEqual(["hold-complete"]);
    expect(judge.release(2300)).toEqual([]);
  });

  it("nota curta não cobra sustentação", () => {
    const judge = new Judge([note(0, 60, 1000, 300)], TRUMPET_BB);
    judge.attack(1000, OPEN);
    expect(judge.release(1050)).toEqual([]);
  });
});

describe("InputMachine", () => {
  it("válvulas sozinhas não atacam; o sopro ataca com o dedilhado atual", () => {
    const input = new InputMachine();
    expect(input.valveDown(1, 0)).toEqual([]);
    expect(input.valveDown(3, 5)).toEqual([]);
    expect(input.blowDown(100)).toEqual([]);
    expect(input.flush(100 + CHORD_GRACE_MS)).toEqual([{ type: "attack", timeMs: 100, valves: valves(1, 3) }]);
    expect(input.blowUp(400)).toEqual([{ type: "release", timeMs: 400 }]);
  });

  it("válvula que chega logo depois do sopro entra no mesmo ataque", () => {
    const input = new InputMachine();
    input.valveDown(1, 0);
    input.blowDown(100);
    input.valveDown(3, 110);
    expect(input.flush(130)).toEqual([{ type: "attack", timeMs: 100, valves: valves(1, 3) }]);
  });

  it("sopro automático: acorde 1-3 vira UM ataque, no tempo da primeira tecla", () => {
    const input = new InputMachine(true);
    const actions: InputAction[] = [];
    actions.push(...input.valveDown(1, 1000));
    actions.push(...input.valveDown(3, 1012));
    actions.push(...input.flush(1000 + CHORD_GRACE_MS));
    expect(actions).toEqual([{ type: "attack", timeMs: 1000, valves: valves(1, 3) }]);
  });

  it("sopro automático: trocar de dedilhado solta e ataca de novo", () => {
    const input = new InputMachine(true);
    input.valveDown(1, 0);
    input.flush(50);
    const actions = [...input.valveUp(1, 500), ...input.valveDown(2, 520), ...input.flush(560)];
    expect(actions).toEqual([
      { type: "release", timeMs: 500 },
      { type: "attack", timeMs: 520, valves: valves(2) },
    ]);
  });
});

describe("partida inteira: Ode à Alegria", () => {
  const chart = chartOf(songById("ode-to-joy-simple")!);
  const tl = timeline(chart.bpm);
  const notes = timedNotes(playNotes(chart), tl);
  const fingering = (midi: number): Valves =>
    ({ 60: OPEN, 62: valves(1, 3), 64: valves(1, 2), 65: valves(1), 67: OPEN })[midi] as Valves;

  const play = (offsetMs: (i: number) => number) => {
    const judge = new Judge(notes, TRUMPET_BB);
    const keeper = new ScoreKeeper();
    notes.forEach((n, i) => {
      const t = n.startMs + offsetMs(i);
      judge.attack(t, fingering(n.midi)).forEach((e) => keeper.apply(e));
      judge.release(n.startMs + n.durationMs - 20).forEach((e) => keeper.apply(e));
    });
    judge.tick(1e9).forEach((e) => keeper.apply(e));
    return { judge, score: keeper.snapshot() };
  };

  it("ataques exatos: 100% perfeito, nota S", () => {
    const { judge, score } = play(() => 0);
    expect(score.counts.perfect).toBe(notes.length);
    expect(score.accuracy).toBe(100);
    expect(gradeFor(score.accuracy)).toBe("S");
    expect(judge.finished).toBe(true);
  });

  it("sempre 60 ms atrasado: tudo ótimo e a média denuncia o atraso", () => {
    const { score } = play(() => 60);
    expect(score.counts.great).toBe(notes.length);
    expect(timingStats(score.offsets).meanMs).toBe(60);
  });
});
