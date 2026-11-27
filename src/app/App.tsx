import { HashRouter, Route, Routes } from "react-router";
import { Library } from "./Library";
import { Play } from "./Play";

/** Hash router: funciona em qualquer hospedagem estática sem configurar rewrites. */
export function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<Library />} />
        <Route path="/tocar/:id" element={<Play />} />
      </Routes>
    </HashRouter>
  );
}
