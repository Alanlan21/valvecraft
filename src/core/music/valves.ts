/**
 * Válvulas como bitmask: bit 0 = válvula 1, bit 1 = válvula 2, bit 2 = válvula 3.
 *
 * Na v1 o dedilhado era [boolean, boolean, boolean] + slide, comparado campo a
 * campo em 3 lugares com 2 políticas. Com bitmask, "dedilhado igual" é `a === b`
 * e o slide sai do conceito: é afinação, não dedilhado.
 */

export type Valves = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type ValveNumber = 1 | 2 | 3;

export const OPEN: Valves = 0;
export const ALL_VALVES: readonly Valves[] = [0, 1, 2, 3, 4, 5, 6, 7];

const BIT: Record<ValveNumber, number> = { 1: 1, 2: 2, 3: 4 };

/** valves(1, 3) = combinação 1-3. Sem argumentos = aberto. */
export function valves(...pressed: ValveNumber[]): Valves {
  return pressed.reduce<number>((mask, n) => mask | BIT[n], 0) as Valves;
}

export function isPressed(v: Valves, n: ValveNumber): boolean {
  return (v & BIT[n]) !== 0;
}

/** Ponte com o formato da v1 ([v1, v2, v3]). */
export function fromBooleans(
  pressed: readonly [boolean, boolean, boolean],
): Valves {
  return ((pressed[0] ? 1 : 0) |
    (pressed[1] ? 2 : 0) |
    (pressed[2] ? 4 : 0)) as Valves;
}

export function toBooleans(v: Valves): [boolean, boolean, boolean] {
  return [isPressed(v, 1), isPressed(v, 2), isPressed(v, 3)];
}

/** "0" pra aberto, senão "1-3", "2", "1-2-3". */
export function formatValves(v: Valves): string {
  if (v === OPEN) return "0";
  return ([1, 2, 3] as const).filter((n) => isPressed(v, n)).join("-");
}

/** Aceita "0", "1-3", "13", "1,3", "1 3". Devolve null se tiver algo fora de 1..3. */
export function parseValves(text: string): Valves | null {
  const digits = text.replace(/[\s,-]/g, "");
  if (digits === "0" || digits === "") return OPEN;
  if (!/^[123]+$/.test(digits)) return null;
  return valves(...(digits.split("").map(Number) as ValveNumber[]));
}

/**
 * Quantos semitons a combinação abaixa o som:
 * válvula 1 = 2 (um tom), 2 = 1 (meio tom), 3 = 3 (tom e meio).
 */
export function lowering(v: Valves): number {
  return (
    (isPressed(v, 1) ? 2 : 0) +
    (isPressed(v, 2) ? 1 : 0) +
    (isPressed(v, 3) ? 3 : 0)
  );
}
