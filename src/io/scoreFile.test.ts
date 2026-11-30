import { describe, expect, it } from "vitest";
import { decodeXml, ScoreFileError, scoreText } from "./scoreFile";
import { isZip, listZip } from "./zip";

// ── Montador de ZIP pro teste (sem CRC: o leitor não confere) ───────────────

async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([new Uint8Array(data)]).stream().pipeThrough(new CompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

interface FileSpec {
  name: string;
  text: string;
  /** Padrão: comprimido (deflate), como o MuseScore faz. */
  stored?: boolean;
}

async function makeZip(files: FileSpec[]): Promise<Uint8Array> {
  const encoder = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const raw = encoder.encode(file.text);
    const data = file.stored ? raw : await deflate(raw);
    const method = file.stored ? 0 : 8;

    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(8, method, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, raw.length, true);
    local.setUint16(26, name.length, true);
    locals.push(new Uint8Array(local.buffer), name, data);

    const central = new DataView(new ArrayBuffer(46));
    central.setUint32(0, 0x02014b50, true);
    central.setUint16(8, 0x800, true);
    central.setUint16(10, method, true);
    central.setUint32(20, data.length, true);
    central.setUint32(24, raw.length, true);
    central.setUint16(28, name.length, true);
    central.setUint32(42, offset, true);
    centrals.push(new Uint8Array(central.buffer), name);
    offset += 30 + name.length + data.length;
  }
  const centralSize = centrals.reduce((sum, part) => sum + part.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);

  const parts = [...locals, ...centrals, new Uint8Array(end.buffer)];
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

const SCORE = `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><work><work-title>Peça de teste ♭</work-title></work></score-partwise>`;
const container = (path: string) =>
  `<?xml version="1.0" encoding="UTF-8"?><container><rootfiles><rootfile full-path="${path}" media-type="application/vnd.recordare.musicxml+xml"/></rootfiles></container>`;

describe("arquivo de partitura", () => {
  it(".musicxml solto: texto direto", async () => {
    const bytes = new TextEncoder().encode(SCORE);
    expect(isZip(bytes)).toBe(false);
    expect(await scoreText(bytes)).toBe(SCORE);
  });

  it(".mxl: segue o container até a partitura comprimida", async () => {
    const zip = await makeZip([
      { name: "META-INF/container.xml", text: container("musica/peca.musicxml") },
      { name: "outra.xml", text: "<nada/>", stored: true },
      { name: "musica/peca.musicxml", text: SCORE },
    ]);
    expect(listZip(zip).map((e) => [e.name, e.method])).toEqual([
      ["META-INF/container.xml", 8],
      ["outra.xml", 0],
      ["musica/peca.musicxml", 8],
    ]);
    expect(await scoreText(zip)).toBe(SCORE);
  });

  it(".mxl sem container: o primeiro XML fora de META-INF", async () => {
    const zip = await makeZip([{ name: "score.xml", text: SCORE, stored: true }]);
    expect(await scoreText(zip)).toBe(SCORE);
  });

  it(".mxl sem partitura dentro: erro claro", async () => {
    const zip = await makeZip([{ name: "leia-me.txt", text: "oi" }]);
    await expect(scoreText(zip)).rejects.toThrow(ScoreFileError);
  });

  it("ZIP truncado: erro claro", async () => {
    const zip = await makeZip([{ name: "score.xml", text: SCORE }]);
    await expect(scoreText(zip.subarray(0, zip.length - 30))).rejects.toThrow(/corrompido/);
  });

  it("UTF-16 com BOM e codificação declarada", () => {
    const text = '<?xml version="1.0" encoding="UTF-16"?><a>Sol♯</a>';
    const utf16 = new DataView(new ArrayBuffer(2 + text.length * 2));
    utf16.setUint16(0, 0xfeff, true); // BOM: FF FE
    for (let i = 0; i < text.length; i++) utf16.setUint16(2 + 2 * i, text.charCodeAt(i), true);
    expect(decodeXml(new Uint8Array(utf16.buffer))).toBe(text);

    const latin = new Uint8Array([...new TextEncoder().encode('<?xml version="1.0" encoding="ISO-8859-1"?><a>'), 0xe9, ...new TextEncoder().encode("</a>")]);
    expect(decodeXml(latin)).toBe('<?xml version="1.0" encoding="ISO-8859-1"?><a>é</a>');
  });
});
