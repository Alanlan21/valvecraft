/**
 * Leitor mínimo de ZIP: só o que o .mxl (MusicXML comprimido) precisa.
 *
 * Acha as entradas pelo diretório central e descomprime "stored" (0) ou
 * "deflate" (8) com o DecompressionStream do navegador, sem dependência.
 * ZIP64, criptografia e outros métodos viram erro com mensagem clara.
 */

export class ZipError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ZipError";
  }
}

export interface ZipEntry {
  readonly name: string;
  readonly method: number;
  readonly compressedSize: number;
  readonly size: number;
  /** Onde começa o cabeçalho local da entrada. */
  readonly offset: number;
  readonly encrypted: boolean;
}

const EOCD = 0x06054b50;
const CENTRAL = 0x02014b50;
const LOCAL = 0x04034b50;
/** Bem acima de qualquer partitura; protege contra arquivo corrompido. */
const MAX_SIZE = 64 * 1024 * 1024;

export function isZip(bytes: Uint8Array): boolean {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

/** Entradas do arquivo, na ordem do diretório central. */
export function listZip(bytes: Uint8Array): ZipEntry[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  // O fim do diretório central fica nos últimos 22 bytes, mais um comentário opcional.
  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === EOCD) {
      end = i;
      break;
    }
  }
  if (end < 0) throw new ZipError("O arquivo .mxl está corrompido (não achei o índice do ZIP).");

  const count = view.getUint16(end + 10, true);
  const start = view.getUint32(end + 16, true);
  if (count === 0xffff || start === 0xffffffff) throw new ZipError("ZIP64 não é suportado; exporte a partitura de novo.");

  const decoder = new TextDecoder();
  const entries: ZipEntry[] = [];
  let p = start;
  for (let k = 0; k < count; k++) {
    if (p + 46 > bytes.length || view.getUint32(p, true) !== CENTRAL) {
      throw new ZipError("O arquivo .mxl está corrompido (índice do ZIP quebrado).");
    }
    const nameLength = view.getUint16(p + 28, true);
    const extraLength = view.getUint16(p + 30, true);
    const commentLength = view.getUint16(p + 32, true);
    entries.push({
      name: decoder.decode(bytes.subarray(p + 46, p + 46 + nameLength)),
      method: view.getUint16(p + 10, true),
      compressedSize: view.getUint32(p + 20, true),
      size: view.getUint32(p + 24, true),
      offset: view.getUint32(p + 42, true),
      encrypted: (view.getUint16(p + 8, true) & 1) === 1,
    });
    p += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

/** Conteúdo descomprimido de uma entrada. */
export async function readZipEntry(bytes: Uint8Array, entry: ZipEntry): Promise<Uint8Array> {
  if (entry.encrypted) throw new ZipError("O arquivo .mxl está protegido por senha.");
  if (entry.size > MAX_SIZE) throw new ZipError("A partitura dentro do .mxl é grande demais.");
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (entry.offset + 30 > bytes.length || view.getUint32(entry.offset, true) !== LOCAL) {
    throw new ZipError("O arquivo .mxl está corrompido (entrada não encontrada).");
  }
  // O cabeçalho local tem o próprio tamanho de nome e de extra (pode diferir do central).
  const dataStart = entry.offset + 30 + view.getUint16(entry.offset + 26, true) + view.getUint16(entry.offset + 28, true);
  const data = bytes.subarray(dataStart, dataStart + entry.compressedSize);
  if (entry.method === 0) return data;
  if (entry.method !== 8) throw new ZipError(`Compressão ${entry.method} não é suportada; exporte a partitura de novo.`);
  return inflateRaw(data);
}

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  // Cópia num ArrayBuffer próprio: o Blob não aceita uma fatia de buffer compartilhado.
  const stream = new Blob([new Uint8Array(data)]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  try {
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    throw new ZipError("O arquivo .mxl está corrompido (falha ao descomprimir).");
  }
}
