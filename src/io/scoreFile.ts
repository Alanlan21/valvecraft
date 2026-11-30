/**
 * Arquivo escolhido pelo jogador → texto do MusicXML.
 *
 * Aceita .mxl (o MusicXML comprimido, padrão do MuseScore), .musicxml e .xml.
 * O formato é decidido pelo conteúdo, não pela extensão: um .xml que na
 * verdade é ZIP também funciona.
 */
import { parseXml } from "../core/chart";
import { isZip, listZip, readZipEntry, ZipError } from "./zip";

export class ScoreFileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ScoreFileError";
  }
}

/** Partitura bem maior que isso não é uma linha de trompete. */
const MAX_FILE_BYTES = 20 * 1024 * 1024;

/** "Minha música.mxl" → "Minha música". */
export function titleFromFile(fileName: string): string {
  return fileName.replace(/\.(mxl|musicxml|xml)$/i, "").trim() || "Partitura importada";
}

export async function readScoreFile(file: File): Promise<string> {
  if (file.size > MAX_FILE_BYTES) throw new ScoreFileError("Arquivo grande demais pra uma partitura.");
  return scoreText(new Uint8Array(await file.arrayBuffer()));
}

const NOT_MUSICXML = "Isso não parece um MusicXML (.mxl ou .musicxml).";

export async function scoreText(bytes: Uint8Array): Promise<string> {
  if (!isZip(bytes)) return xmlOrError(decodeXml(bytes));
  try {
    const entries = listZip(bytes);
    // O container diz qual é a partitura; sem ele, o primeiro XML fora de META-INF.
    const container = entries.find((e) => e.name === "META-INF/container.xml");
    let path: string | undefined;
    if (container) {
      const root = parseXml(decodeXml(await readZipEntry(bytes, container)));
      const rootfiles = root.children.find((c) => c.name === "rootfiles")?.children ?? [];
      path = rootfiles.find((r) => r.name === "rootfile" && !/pdf|image/i.test(r.attrs["media-type"] ?? ""))?.attrs["full-path"];
    }
    const entry =
      entries.find((e) => e.name === path) ??
      entries.find((e) => !e.name.startsWith("META-INF/") && /\.(musicxml|xml)$/i.test(e.name));
    if (!entry) throw new ScoreFileError("Não achei a partitura dentro do .mxl.");
    return xmlOrError(decodeXml(await readZipEntry(bytes, entry)));
  } catch (error) {
    if (error instanceof ZipError) throw new ScoreFileError(error.message);
    throw error;
  }
}

/** Imagem, PDF ou outro binário: nem tenta ler como XML. */
function xmlOrError(text: string): string {
  if (!/^\s*</.test(text)) throw new ScoreFileError(NOT_MUSICXML);
  return text;
}

/** Bytes → texto, respeitando BOM e a codificação declarada (UTF-8 na maioria). */
export function decodeXml(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  // UTF-16 sem BOM: "<" seguido de byte zero.
  if (bytes[0] === 0x3c && bytes[1] === 0x00) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0x00 && bytes[1] === 0x3c) return new TextDecoder("utf-16be").decode(bytes);
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 200));
  const declared = /encoding=["']([\w.:-]+)["']/i.exec(head)?.[1];
  if (declared && !/^utf-?8$/i.test(declared)) {
    try {
      return new TextDecoder(declared).decode(bytes);
    } catch {
      // Codificação desconhecida: cai pro UTF-8.
    }
  }
  return new TextDecoder("utf-8").decode(bytes);
}
