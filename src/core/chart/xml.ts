/**
 * Leitor de XML mínimo, em TS puro (roda no navegador e nos testes em node,
 * sem DOMParser). Cobre o que arquivos MusicXML usam: declaração, DOCTYPE,
 * comentários, CDATA, atributos com aspas simples ou duplas, tags que se
 * fecham sozinhas e as entidades padrão. Não valida contra DTD.
 */

export interface XmlElement {
  readonly name: string;
  readonly attrs: Readonly<Record<string, string>>;
  readonly children: readonly XmlElement[];
  /** Texto direto do elemento (sem o dos filhos), já sem espaços nas pontas. */
  readonly text: string;
}

export class XmlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "XmlError";
  }
}

interface Building {
  name: string;
  attrs: Record<string, string>;
  children: XmlElement[];
  text: string;
}

const NAMED_ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function decode(raw: string): string {
  return raw.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, body: string) => {
    if (body[0] === "#") {
      const code = body[1] === "x" || body[1] === "X" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? whole;
  });
}

const ATTR = /([^\s=/>]+)\s*=\s*("([^"]*)"|'([^']*)')/g;

export function parseXml(source: string): XmlElement {
  const stack: Building[] = [];
  let root: XmlElement | null = null;
  let i = 0;

  const finish = (node: Building): XmlElement => ({
    name: node.name,
    attrs: node.attrs,
    children: node.children,
    text: node.text.trim(),
  });

  while (i < source.length) {
    const lt = source.indexOf("<", i);
    // Texto entre tags pertence ao elemento aberto.
    const textEnd = lt === -1 ? source.length : lt;
    if (textEnd > i && stack.length > 0) stack[stack.length - 1].text += decode(source.slice(i, textEnd));
    if (lt === -1) break;

    if (source.startsWith("<!--", lt)) {
      const end = source.indexOf("-->", lt + 4);
      if (end === -1) throw new XmlError("Comentário sem fim");
      i = end + 3;
    } else if (source.startsWith("<![CDATA[", lt)) {
      const end = source.indexOf("]]>", lt + 9);
      if (end === -1) throw new XmlError("CDATA sem fim");
      if (stack.length > 0) stack[stack.length - 1].text += source.slice(lt + 9, end);
      i = end + 3;
    } else if (source.startsWith("<?", lt)) {
      const end = source.indexOf("?>", lt + 2);
      if (end === -1) throw new XmlError("Instrução de processamento sem fim");
      i = end + 2;
    } else if (source.startsWith("<!", lt)) {
      // DOCTYPE (pode ter [subconjunto interno] com '>' dentro).
      let depth = 0;
      let j = lt + 2;
      for (; j < source.length; j++) {
        const c = source[j];
        if (c === "[") depth++;
        else if (c === "]") depth--;
        else if (c === ">" && depth <= 0) break;
      }
      i = j + 1;
    } else if (source[lt + 1] === "/") {
      const end = source.indexOf(">", lt);
      if (end === -1) throw new XmlError("Tag de fechamento sem fim");
      const name = source.slice(lt + 2, end).trim();
      const open = stack.pop();
      if (!open || open.name !== name) throw new XmlError(`Fechou <${name}> sem ter aberto`);
      const element = finish(open);
      if (stack.length > 0) stack[stack.length - 1].children.push(element);
      else root = element;
      i = end + 1;
    } else {
      // Procura o '>' que fecha a tag, pulando o que estiver entre aspas.
      let j = lt + 1;
      let quote: string | null = null;
      for (; j < source.length; j++) {
        const c = source[j];
        if (quote) {
          if (c === quote) quote = null;
        } else if (c === '"' || c === "'") quote = c;
        else if (c === ">") break;
      }
      if (j >= source.length) throw new XmlError("Tag sem fim");
      const selfClosing = source[j - 1] === "/";
      const inner = source.slice(lt + 1, selfClosing ? j - 1 : j);
      const nameEnd = inner.search(/[\s/]|$/);
      const name = inner.slice(0, nameEnd);
      const attrs: Record<string, string> = {};
      for (const match of inner.slice(nameEnd).matchAll(ATTR)) {
        attrs[match[1]] = decode(match[3] ?? match[4] ?? "");
      }
      const node: Building = { name, attrs, children: [], text: "" };
      if (selfClosing) {
        const element = finish(node);
        if (stack.length > 0) stack[stack.length - 1].children.push(element);
        else root = element;
      } else {
        stack.push(node);
      }
      i = j + 1;
    }
  }

  if (stack.length > 0) throw new XmlError(`<${stack[stack.length - 1].name}> não foi fechado`);
  if (!root) throw new XmlError("Arquivo sem elemento raiz");
  return root;
}

/** Primeiro filho com esse nome. */
export function child(element: XmlElement | undefined, name: string): XmlElement | undefined {
  return element?.children.find((c) => c.name === name);
}

/** Todos os filhos diretos com esse nome. */
export function childrenNamed(element: XmlElement | undefined, name: string): XmlElement[] {
  return element ? element.children.filter((c) => c.name === name) : [];
}

/** Texto do primeiro filho com esse nome (ou undefined). */
export function childText(element: XmlElement | undefined, name: string): string | undefined {
  return child(element, name)?.text;
}
