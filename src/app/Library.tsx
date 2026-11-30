/** Tela inicial: escolher a peça (do repertório ou importada). */
import { useEffect } from "react";
import { Link } from "react-router";
import { chartOf, playNotes, SONGS } from "../core/chart";
import { defaultSpelling, noteName } from "../core/music";
import { SavedScores } from "./library/SavedScores";
import { useStore } from "./store";
import { LevelValves, ValvesMark } from "./ui";

export function Library() {
  // Adianta o download da tela de jogo enquanto a pessoa escolhe a peça.
  useEffect(() => {
    const id = setTimeout(() => void import("./Play"), 400);
    return () => clearTimeout(id);
  }, []);

  return (
    <div className="mx-auto max-w-4xl px-6 pb-20 pt-10 sm:px-10">
      <header className="flex items-center gap-3">
        <ValvesMark size={40} />
        <span className="font-display text-2xl font-bold tracking-tight text-cream">Valvecraft</span>
      </header>

      <section className="mt-16">
        <h1 className="font-display text-[clamp(2.25rem,5vw,3.5rem)] font-bold leading-[1.05] tracking-tight text-cream">
          Escolha uma peça
        </h1>
        <p className="mt-4 max-w-xl text-[17px] leading-relaxed text-muted">
          As notas descem pelas três válvulas. Aperte o dedilhado antes e sopre no tempo, como no
          trompete.
        </p>
      </section>

      <SavedScores catalog={<Catalog />} />

      <footer className="mt-16 text-[13px] leading-relaxed text-muted">
        Samples de trompete:{" "}
        <a className="underline decoration-line underline-offset-2 hover:text-cream" href="https://github.com/nbrosowsky/tonejs-instruments">
          tonejs-instruments
        </a>{" "}
        (CC BY 3.0). Piano:{" "}
        <a className="underline decoration-line underline-offset-2 hover:text-cream" href="https://github.com/Tonejs/audio/tree/master/salamander">
          Salamander Grand Piano
        </a>
        , de Alexander Holm (CC BY 3.0).
      </footer>
    </div>
  );
}

/** Peças que vêm com o jogo (domínio público, escritas pra trompete). */
function Catalog() {
  const bests = useStore((s) => s.bests);
  const nomenclature = useStore((s) => s.nomenclature);

  return (
    <section aria-labelledby="repertorio" className="mt-14">
      <h2 id="repertorio" className="font-display text-2xl font-bold tracking-tight text-cream">
        Repertório
      </h2>
      <ol className="mt-5 divide-y divide-line border-y border-line">
        {SONGS.map((song) => {
          const chart = chartOf(song);
          const notes = playNotes(chart);
          const midis = notes.map((n) => n.midi);
          const low = defaultSpelling(Math.min(...midis));
          const high = defaultSpelling(Math.max(...midis));
          const best = bests[song.id];
          return (
            <li key={song.id}>
              <Link
                to={`/tocar/${song.id}`}
                className="group grid grid-cols-[1fr_auto] items-center gap-x-6 gap-y-1 px-2 py-5 transition-colors hover:bg-lane/60 sm:grid-cols-[1fr_7rem_6rem_5rem] sm:px-4"
              >
                <span>
                  <span className="block font-display text-xl font-semibold text-cream group-hover:text-brass-bright">
                    {chart.title}
                  </span>
                  <span className="mt-0.5 block text-[14px] text-muted">{chart.composer}</span>
                </span>
                <span className="hidden text-[14px] text-muted sm:block">
                  {chart.meter.beats}/{chart.meter.unit}, {chart.bpm} bpm
                  <span className="block">
                    {noteName(low, { nomenclature, withOctave: true })} a{" "}
                    {noteName(high, { nomenclature, withOctave: true })}
                  </span>
                </span>
                <span className="hidden sm:block">
                  <LevelValves level={song.level} />
                </span>
                <span className="text-right font-display text-lg font-semibold tabular-nums text-cream">
                  {best ? `${Math.round(best.accuracy)}%` : <span className="text-[14px] font-normal text-muted">nova</span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
