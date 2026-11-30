/** Ajustes gerais: instrumento, nomes das notas e latência. */
import { useEffect, useRef } from "react";
import { useStore } from "./store";
import { Segmented } from "./ui";

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const settings = useStore();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(e) => e.target === dialog.current && onClose()}
      className="m-auto w-[min(92vw,420px)] rounded-2xl border border-line bg-stage p-0 text-cream backdrop:bg-night/70"
    >
      <div className="p-6">
        <h2 className="font-display text-2xl font-bold">Ajustes</h2>
        <div className="mt-4 space-y-2">
          <Segmented
            label="Trompete"
            value={settings.instrument}
            onChange={(value) => settings.update({ instrument: value })}
            options={[
              { value: "trumpet-bb", label: "Si♭ (o mais comum)" },
              { value: "trumpet-c", label: "Dó" },
            ]}
          />
          <Segmented
            label="Nomes das notas"
            value={settings.nomenclature}
            onChange={(value) => settings.update({ nomenclature: value })}
            options={[
              { value: "latin", label: "Dó Ré Mi" },
              { value: "anglo", label: "C D E" },
            ]}
          />
          <label className="block py-2">
            <span className="flex justify-between text-[15px]">
              Latência da entrada
              <span className="tabular-nums text-muted">
                {settings.latencyMs > 0 ? "+" : ""}
                {settings.latencyMs} ms
              </span>
            </span>
            <input
              type="range"
              min={-150}
              max={150}
              step={5}
              value={settings.latencyMs}
              onChange={(e) => settings.update({ latencyMs: Number(e.target.value) })}
              className="mt-2 w-full accent-[var(--color-brass)]"
            />
            <span className="mt-1 block text-[13px] leading-snug text-muted">
              Se o resultado sempre diz que você atrasa (ou adianta) a mesma quantidade, coloque esse
              valor aqui. Fone Bluetooth costuma pedir +100 ms ou mais.
            </span>
          </label>
        </div>
        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-brass px-5 py-2 text-[15px] font-semibold text-night hover:bg-brass-bright"
          >
            Pronto
          </button>
        </div>
      </div>
    </dialog>
  );
}
