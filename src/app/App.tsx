import { lazy, Suspense } from "react";
import { HashRouter, Route, Routes } from "react-router";
import { Library } from "./Library";

/**
 * A tela de jogo traz PixiJS, Tone e VexFlow (a maior parte do peso).
 * Carregada sob demanda, a biblioteca abre na hora; ela mesma pede esse
 * pedaço em segundo plano assim que aparece (ver Library).
 */
const Play = lazy(() => import("./Play").then((m) => ({ default: m.Play })));

/** Hash router: funciona em qualquer hospedagem estática sem configurar rewrites. */
export function App() {
  return (
    <HashRouter>
      <Suspense fallback={<p className="p-10 text-[15px] text-muted">Abrindo a partitura...</p>}>
        <Routes>
          <Route path="/" element={<Library />} />
          <Route path="/tocar/:id" element={<Play />} />
        </Routes>
      </Suspense>
    </HashRouter>
  );
}
