/**
 * Repertório. Música em ABC (texto), metadado em TS tipado.
 * Tudo aqui é domínio público. Escrito para trompete (nota escrita).
 *
 * Nível: 1 = semínimas e mínimas na região média; 2 = colcheias, pontuadas,
 * pausas ou registro mais agudo; 3 = reservado.
 */
import { parseAbc } from "./abc";
import type { Chart } from "./chart";

export type SongKind = "música" | "exercício";

export interface Song {
  /** Ids da v1 foram mantidos quando a peça já existia. */
  readonly id: string;
  readonly level: 1 | 2 | 3;
  readonly kind: SongKind;
  readonly abc: string;
}

export const SONGS: readonly Song[] = [
  {
    id: "c-major-scale",
    level: 1,
    kind: "exercício",
    abc: `
T:Escala de Dó
C:Exercício
M:4/4
L:1/4
Q:1/4=80
K:C
C D E F | G A B c | c B A G | F E D C | C4 |]`,
  },
  {
    id: "ode-to-joy-simple",
    level: 1,
    kind: "música",
    abc: `
T:Ode à Alegria
C:L. van Beethoven
M:4/4
L:1/4
Q:1/4=90
K:C
E E F G | G F E D | C C D E | E3/2 D/ D2 |
E E F G | G F E D | C C D E | D3/2 C/ C2 |]`,
  },
  {
    id: "twinkle-twinkle",
    level: 1,
    kind: "música",
    abc: `
T:Brilha, Brilha Estrelinha
C:Tradicional
M:4/4
L:1/4
Q:1/4=90
K:C
C C G G | A A G2 | F F E E | D D C2 |
G G F F | E E D2 | G G F F | E E D2 |
C C G G | A A G2 | F F E E | D D C2 |]`,
  },
  {
    id: "mary-lamb",
    level: 1,
    kind: "música",
    abc: `
T:Mary Tinha um Carneirinho
C:Tradicional
M:4/4
L:1/4
Q:1/4=100
K:C
E D C D | E E E2 | D D D2 | E G G2 |
E D C D | E E E E | D D E D | C4 |]`,
  },
  {
    id: "ritmo-sol-aberto",
    level: 2,
    kind: "exercício",
    abc: `
T:Ritmo com Sol aberto
C:Exercício
M:4/4
L:1/4
Q:1/4=80
K:C
G G G G | G2 G2 | G G/ G/ G G | G4 |
G z G z | G/ G/ G/ G/ G2 | G3/2 G/ G2- | G2 z2 |]`,
  },
  {
    id: "jingle-bells",
    level: 2,
    kind: "música",
    abc: `
T:Jingle Bells (refrão)
C:J. Pierpont
M:4/4
L:1/4
Q:1/4=110
K:C
E E E2 | E E E2 | E G C3/2 D/ | E4 |
F F F3/2 F/ | F E E E/ E/ | E D D E | D2 G2 |
E E E2 | E E E2 | E G C3/2 D/ | E4 |
F F F F | F E E E/ E/ | G G F D | C4 |]`,
  },
  {
    id: "parabens",
    level: 2,
    kind: "música",
    abc: `
T:Parabéns pra Você
C:M. J. Hill
M:3/4
L:1/4
Q:1/4=100
K:C
G3/4 G/4 | A G c | B2 G3/4 G/4 | A G d | c2 G3/4 G/4 |
g e c | B A f3/4 f/4 | e c d | c2 |]`,
  },
  {
    id: "g-major-scale",
    level: 2,
    kind: "exercício",
    abc: `
T:Escala de Sol
C:Exercício
M:4/4
L:1/4
Q:1/4=80
K:G
G A B c | d e f g | g f e d | c B A G | G4 |]`,
  },
];

const cache = new Map<string, Chart>();

/** Peça já parseada (memoizada). */
export function chartOf(song: Song): Chart {
  let chart = cache.get(song.id);
  if (!chart) {
    chart = parseAbc(song.abc);
    cache.set(song.id, chart);
  }
  return chart;
}

export function songById(id: string): Song | undefined {
  return SONGS.find((s) => s.id === id);
}
