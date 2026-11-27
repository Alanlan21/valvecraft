/** Formatos de número das telas de jogo (pt-BR). */

export const percent = (value: number) => value.toLocaleString("pt-BR", { maximumFractionDigits: 1 });

/** Frase da tendência de tempo: a média sozinha diz pra que lado corrigir. */
export function tendencySentence(meanMs: number, attacks: number): string {
  if (attacks === 0) return "Nenhum ataque caiu numa nota.";
  const ms = Math.round(meanMs);
  if (Math.abs(ms) <= 12) return "No tempo, em média.";
  return ms > 0 ? `Você tende a atrasar ${ms} ms.` : `Você tende a adiantar ${-ms} ms.`;
}
