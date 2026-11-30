import { describe, expect, it } from "vitest";
import { chartOf, playNotes, songById } from "../chart";
import { OPEN, TRUMPET_BB, valves, type Valves } from "../music";
import { InputMachine, TONGUE_GRACE_MS, type InputAction } from "./input";
import { DEFAULT_WINDOWS, Judge, type JudgeEvent, type NoteOutcome } from "./judge";
import { gradeFor, ScoreKeeper, timingStats } from "./scoring";
import { breathPlan, timedNotes, timeline, type TimedNote } from "./timing";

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

describe("Judge: a próxima nota pede este dedilhado?", () => {
  it("só a primeira nota pendente conta (dedilhado de passagem não adianta a de depois)", () => {
    // Semicolcheias a 100 ms: Mi4 (1-2) e logo Fá4 (1), as duas dentro da janela.
    const judge = new Judge([note(0, 64, 1000, 100), note(1, 65, 1100, 100)], TRUMPET_BB);
    expect(judge.expects(1050, valves(1, 2))).toBe(true);
    expect(judge.expects(1050, valves(1))).toBe(false);
    judge.attack(1000, valves(1, 2));
    expect(judge.expects(1090, valves(1))).toBe(true);
  });

  it("sopro automático: antes do começo da nota, nada é esperado (a língua é do jogo)", () => {
    const judge = new Judge([note(0, 60, 1000)], TRUMPET_BB);
    expect(judge.expects(990, OPEN, true)).toBe(false);
    expect(judge.expects(1030, OPEN, true)).toBe(true);
  });

  it("longe da janela de acerto, nada é esperado", () => {
    const judge = new Judge([note(0, 60, 1000)], TRUMPET_BB);
    expect(judge.expects(1000 - DEFAULT_WINDOWS.good - 1, OPEN)).toBe(false);
    expect(judge.expects(1000 + DEFAULT_WINDOWS.good + 1, OPEN)).toBe(false);
  });
});

describe("InputMachine: língua", () => {
  it("válvulas sozinhas não atacam; a língua ataca com o dedilhado atual", () => {
    const input = new InputMachine();
    expect(input.valveDown(1, 0)).toEqual([]);
    expect(input.valveDown(3, 5)).toEqual([]);
    expect(input.blowDown(100)).toEqual([]);
    expect(input.flush(100 + TONGUE_GRACE_MS)).toEqual([{ type: "attack", timeMs: 100, valves: valves(1, 3), slur: false }]);
    expect(input.blowUp(400)).toEqual([{ type: "release", timeMs: 400 }]);
  });

  it("dedilhado que a próxima nota pede: ataca na hora, sem esperar", () => {
    const input = new InputMachine({ isTarget: (v) => v === valves(1, 3) });
    input.valveDown(1, 0);
    input.valveDown(3, 5);
    expect(input.blowDown(100)).toEqual([{ type: "attack", timeMs: 100, valves: valves(1, 3), slur: false }]);
  });

  it("dedo que chega logo depois da língua entra no mesmo ataque, no tempo dela", () => {
    const input = new InputMachine();
    input.valveDown(1, 0);
    input.blowDown(100);
    input.valveDown(3, 130);
    expect(input.flush(100 + TONGUE_GRACE_MS)).toEqual([{ type: "attack", timeMs: 100, valves: valves(1, 3), slur: false }]);
  });

  it("sem ar, os dedos só preparam", () => {
    const input = new InputMachine({ isTarget: () => true });
    input.blowDown(0);
    input.blowUp(300);
    expect([...input.valveDown(2, 350), ...input.flush(1000)]).toEqual([]);
  });

  it("mesmo dedilhado de novo pede língua de novo", () => {
    const input = new InputMachine({ isTarget: () => true });
    input.blowDown(0);
    expect(input.flush(1000)).toEqual([]); // ar segurado, nada mudou: nenhuma nota nova
    expect([...input.blowUp(1000), ...input.blowDown(1010)]).toEqual([
      { type: "release", timeMs: 1000 },
      { type: "attack", timeMs: 1010, valves: OPEN, slur: false },
    ]);
  });
});

describe("InputMachine: nota ligada (ar passando)", () => {
  // A próxima nota pede `want`: o que o juiz responderia.
  const machine = (want: () => Valves) => new InputMachine({ isTarget: (v) => v === want() });

  it("trocar o dedilhado com o ar passando toca a próxima nota, na hora", () => {
    let want: Valves = valves(1, 2);
    const input = machine(() => want);
    input.valveDown(1, 0);
    input.valveDown(2, 0);
    input.blowDown(100);
    want = valves(1);
    expect(input.valveUp(2, 600)).toEqual([{ type: "attack", timeMs: 600, valves: valves(1), slur: true }]);
  });

  it("troca que passa por outro dedilhado (1-2 pra 2-3 via 2) ataca uma vez só", () => {
    let want: Valves = valves(1, 2);
    const input = machine(() => want);
    input.valveDown(1, 0);
    input.valveDown(2, 0);
    input.blowDown(100);
    want = valves(2, 3);
    const actions = [...input.valveUp(1, 596), ...input.valveDown(3, 604), ...input.flush(1000)];
    expect(actions).toEqual([{ type: "attack", timeMs: 604, valves: valves(2, 3), slur: true }]);
  });

  it("dedilhado que a próxima nota não pede (ou fora do tempo dela) é só preparação", () => {
    const input = new InputMachine();
    input.blowDown(0);
    input.flush(100);
    expect([...input.valveDown(1, 500), ...input.valveDown(2, 520), ...input.flush(2000)]).toEqual([]);
  });

  it("língua vencida num quadro atrasado ataca com os dedos de antes", () => {
    const input = new InputMachine();
    input.valveDown(1, 0);
    input.blowDown(100);
    expect(input.valveDown(2, 100 + TONGUE_GRACE_MS + 5)).toEqual([{ type: "attack", timeMs: 100, valves: valves(1), slur: false }]);
  });

  it("esbarrão que volta pro dedilhado que soava não faz nada", () => {
    const input = new InputMachine();
    input.blowDown(0);
    input.flush(100);
    expect([...input.valveDown(2, 300), ...input.valveUp(2, 320), ...input.flush(1000)]).toEqual([]);
  });

});

describe("InputMachine: sopro automático", () => {
  it("o Espaço não faz nada; a língua bate no começo da nota se os dedos servem", () => {
    const input = new InputMachine({ autoBreath: true });
    input.valveDown(1, 0);
    expect(input.blowDown(900)).toEqual([]);
    expect(input.breatheIn(1000, true)).toEqual([{ type: "attack", timeMs: 1000, valves: valves(1), slur: false }]);
  });

  it("dedos atrasados: o ar fica passando e a nota sai quando eles chegam", () => {
    const input = new InputMachine({ autoBreath: true, isTarget: (v) => v === valves(1, 3) });
    expect(input.breatheIn(1000, false)).toEqual([]);
    expect(input.isBlowing).toBe(true);
    // Acorde torto: 1 e 3 com 12 ms de diferença viram UM ataque, quando o 3 chega.
    const actions = [...input.valveDown(1, 1030), ...input.valveDown(3, 1042), ...input.flush(1200)];
    expect(actions).toEqual([{ type: "attack", timeMs: 1042, valves: valves(1, 3), slur: true }]);
  });

  it("fim de nota antes de pausa: o ar para; mexer os dedos na pausa não toca nada", () => {
    const input = new InputMachine({ autoBreath: true, isTarget: () => true });
    input.breatheIn(1000, true);
    expect(input.breatheOut(1500)).toEqual([{ type: "release", timeMs: 1500 }]);
    expect([...input.valveDown(2, 1600), ...input.flush(2000)]).toEqual([]);
  });

  it("plano do ar: emenda notas seguidas e para antes de pausa e no fim", () => {
    const plan = breathPlan([note(0, 60, 0, 500), note(1, 62, 500, 500), note(2, 64, 1500, 500)]);
    expect(plan).toEqual([
      { type: "in", timeMs: 0, noteId: 0 },
      { type: "in", timeMs: 500, noteId: 1 },
      { type: "out", timeMs: 1000 },
      { type: "in", timeMs: 1500, noteId: 2 },
      { type: "out", timeMs: 2000 },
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

  /**
   * Pela entrada, com dedos de gente: quem solta antes de apertar (8 ms entre
   * um e outro). "ligado": ar segurado, troca de dedos no tempo, língua só pra
   * repetir dedilhado. "destacado": solta o ar, prepara os dedos, língua no tempo.
   */
  const playByHand = (style: "ligado" | "destacado" | "prepara-soprando") => {
    const judge = new Judge(notes, TRUMPET_BB);
    const input = new InputMachine({ isTarget: (v, t) => judge.expects(t, v) });
    const attacks: Extract<InputAction, { type: "attack" }>[] = [];
    const run = (actions: InputAction[]) => {
      for (const action of actions) {
        if (action.type === "attack") {
          attacks.push(action);
          judge.attack(action.timeMs, action.valves);
        } else {
          judge.release(action.timeMs);
        }
      }
    };
    let held: Valves = OPEN;
    const move = (to: Valves, t: number) => {
      for (const n of [1, 2, 3] as const) if (held & BIT[n] && !(to & BIT[n])) run(input.valveUp(n, t - 4));
      for (const n of [1, 2, 3] as const) if (!(held & BIT[n]) && to & BIT[n]) run(input.valveDown(n, t + 4));
      held = to;
    };
    notes.forEach((n, i) => {
      const want = fingering(n.midi);
      const before = notes[i - 1];
      if (style === "ligado" && before && fingering(before.midi) !== want) {
        move(want, n.startMs);
      } else if (style === "prepara-soprando") {
        // O anel aparece cedo: dedos trocados 200 ms antes, ainda soprando a anterior.
        move(want, n.startMs - 200);
        if (before) run(input.blowUp(n.startMs - 30));
        run(input.blowDown(n.startMs));
      } else {
        if (before) run(input.blowUp(n.startMs - 40));
        move(want, n.startMs - 30);
        run(input.blowDown(n.startMs));
      }
      run(input.flush(n.startMs + 60));
    });
    const last = notes[notes.length - 1];
    run(input.blowUp(last.startMs + last.durationMs));
    judge.tick(1e9);
    return { attacks, outcomes: notes.map((n) => judge.outcome(n.id)!.judgment) };
  };

  it.each(["ligado", "destacado", "prepara-soprando"] as const)("%s: um ataque por nota, todas perfeitas", (style) => {
    const { attacks, outcomes } = playByHand(style);
    expect(attacks).toHaveLength(notes.length);
    expect(outcomes.every((j) => j === "perfect")).toBe(true);
    if (style === "ligado") expect(attacks.filter((a) => a.slur).length).toBeGreaterThan(notes.length / 2);
  });
});

const BIT = { 1: 1, 2: 2, 3: 4 } as const;
