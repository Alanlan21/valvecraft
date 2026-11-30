/**
 * Partituras importadas, guardadas no IndexedDB deste navegador.
 *
 * Duas gavetas: "scores" com o que a biblioteca lista (leve) e "sources"
 * com o MusicXML original. A peça é refeita do original sempre que abre,
 * então melhorias no importador valem também pras partituras já salvas.
 * (localStorage não serve: limite de ~5 MB e tudo carregado de uma vez.)
 */
import type { Meter } from "../core/chart";
import type { Midi } from "../core/music";

export interface SavedScore {
  readonly id: string;
  readonly fileName: string;
  /** ISO 8601. */
  readonly addedAt: string;
  readonly title: string;
  readonly composer: string | null;
  readonly partId: string;
  readonly bpm: number;
  readonly octave: number;
  // Resumo pra lista, calculado ao salvar.
  readonly meter: Meter;
  readonly measures: number;
  readonly notes: number;
  /** Extensão em som real: vale pra qualquer trompete escolhido depois. */
  readonly concertLow: Midi;
  readonly concertHigh: Midi;
}

const DB_NAME = "valvecraft";
const DB_VERSION = 1;
const SCORES = "scores";
const SOURCES = "sources";

/** Ids de partitura importada; os do catálogo nunca começam assim. */
export const IMPORTED_PREFIX = "imp-";

export function isImportedId(id: string): boolean {
  return id.startsWith(IMPORTED_PREFIX);
}

export function newScoreId(): string {
  // getRandomValues funciona também fora de HTTPS (randomUUID não).
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return IMPORTED_PREFIX + Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

let opening: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("Este navegador não guarda partituras (IndexedDB indisponível)."));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(SCORES)) database.createObjectStore(SCORES, { keyPath: "id" });
      if (!database.objectStoreNames.contains(SOURCES)) database.createObjectStore(SOURCES, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("Não consegui abrir o armazenamento de partituras."));
  }).catch((error: unknown) => {
    opening = null; // deixa tentar de novo na próxima chamada
    throw error;
  });
  return opening;
}

function result<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function committed(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error("Gravação cancelada (espaço cheio?)."));
  });
}

/** Mais recentes primeiro. */
export async function listScores(): Promise<SavedScore[]> {
  const database = await db();
  const all = await result(database.transaction(SCORES).objectStore(SCORES).getAll() as IDBRequest<SavedScore[]>);
  return all.sort((a, b) => b.addedAt.localeCompare(a.addedAt));
}

export async function getScore(id: string): Promise<{ meta: SavedScore; source: string } | null> {
  const database = await db();
  const tx = database.transaction([SCORES, SOURCES]);
  const [meta, source] = await Promise.all([
    result(tx.objectStore(SCORES).get(id) as IDBRequest<SavedScore | undefined>),
    result(tx.objectStore(SOURCES).get(id) as IDBRequest<{ id: string; text: string } | undefined>),
  ]);
  return meta && source ? { meta, source: source.text } : null;
}

/** Cria (com o MusicXML) ou atualiza só as escolhas (sem `source`). */
export async function saveScore(meta: SavedScore, source?: string): Promise<void> {
  const database = await db();
  const tx = database.transaction([SCORES, SOURCES], "readwrite");
  tx.objectStore(SCORES).put(meta);
  if (source !== undefined) tx.objectStore(SOURCES).put({ id: meta.id, text: source });
  await committed(tx);
}

export async function deleteScore(id: string): Promise<void> {
  const database = await db();
  const tx = database.transaction([SCORES, SOURCES], "readwrite");
  tx.objectStore(SCORES).delete(id);
  tx.objectStore(SOURCES).delete(id);
  await committed(tx);
}
