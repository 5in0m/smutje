// Reads XML answers of a CalDAV server safely: at most 5 MB, no DOCTYPE or entity declarations, only the five built-in entities and character references, namespaces cut off; a multistatus as plain responses (T7, ARCHITECTURE.md §11, ADR-041).
import { XMLParser } from 'fast-xml-parser';

export const MAX_XML_BYTES = 5_000_000;

/** A parsed element: child elements by local name, each a list; text under `#text`. */
export type XmlElement = { readonly [name: string]: readonly XmlNode[] | undefined };
export type XmlNode = XmlElement | string;

const parser = new XMLParser({
  // Entities are decoded below in one pass, so only the built-in ones ever count.
  processEntities: false,
  htmlEntities: false,
  // Attributes only for `comp name="VEVENT"`; they come as `@_name`.
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  ignoreDeclaration: true,
  ignorePiTags: true,
  parseTagValue: false,
  parseAttributeValue: false,
  removeNSPrefix: true,
  trimValues: false,
  isArray: () => true,
  maxNestedTags: 50,
});

const BUILT_IN: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

/** The five built-in entities and numeric character references; anything else stays as it is. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]{1,6}|#\d{1,7}|[a-z]{2,4});/g, (whole, name: string) => {
    if (name.startsWith('#')) {
      const code = name.startsWith('#x') ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    }
    return BUILT_IN[name] ?? whole;
  });
}

/** The root element, or undefined for anything too large, with a DOCTYPE or ENTITY, or no XML. */
export function parseXml(text: string): XmlElement | undefined {
  if (new TextEncoder().encode(text).length > MAX_XML_BYTES) return undefined;
  if (/<!DOCTYPE|<!ENTITY/i.test(text)) return undefined;
  try {
    const root: unknown = parser.parse(text);
    return isElement(root) ? root : undefined;
  } catch {
    return undefined;
  }
}

function isElement(node: unknown): node is XmlElement {
  return typeof node === 'object' && node !== null && !Array.isArray(node);
}

/** The child elements with this local name. */
export function children(node: XmlNode | undefined, name: string): XmlElement[] {
  if (node === undefined || typeof node === 'string') return [];
  return (node[name] ?? []).filter(isElement);
}

/** Whether the element has a child with this local name; an empty one such as `<calendar/>` counts. */
export function has(node: XmlNode | undefined, name: string): boolean {
  return node !== undefined && typeof node !== 'string' && (node[name]?.length ?? 0) > 0;
}

/** The first child with this local name (element or text), if any. */
export function child(node: XmlNode | undefined, name: string): XmlNode | undefined {
  if (node === undefined || typeof node === 'string') return undefined;
  return node[name]?.[0];
}

/** The text of a node, entities decoded; empty for an element without text. */
export function textOf(node: XmlNode | undefined): string {
  if (node === undefined) return '';
  if (typeof node === 'string') return decodeEntities(node);
  return (node['#text'] ?? [])
    .map((part) => (typeof part === 'string' ? decodeEntities(part) : ''))
    .join('');
}

export interface DavResponse {
  href: string;
  /** The status of the whole response (a deleted entry in `sync-collection`), if given. */
  status?: number;
  /** Properties found with a 2xx status, by local name. */
  props: ReadonlyMap<string, XmlNode>;
}
export interface Multistatus {
  responses: DavResponse[];
  syncToken?: string;
}

const statusOf = (text: string): number | undefined => {
  const match = /HTTP\/\d(?:\.\d)?\s+(\d{3})/.exec(text);
  return match === null ? undefined : Number(match[1]);
};

/** A `DAV:multistatus` (RFC 4918 §13); undefined if the answer is none. */
export function readMultistatus(text: string): Multistatus | undefined {
  const root = parseXml(text);
  const multistatus = children(root, 'multistatus')[0];
  if (multistatus === undefined) return undefined;
  const responses: DavResponse[] = [];
  for (const response of children(multistatus, 'response')) {
    const href = textOf(child(response, 'href')).trim();
    if (href === '') continue;
    const props = new Map<string, XmlNode>();
    for (const propstat of children(response, 'propstat')) {
      const status = statusOf(textOf(child(propstat, 'status')));
      if (status === undefined || status < 200 || status > 299) continue;
      for (const prop of children(propstat, 'prop')) {
        for (const [name, values] of Object.entries(prop)) {
          const first = values?.[0];
          if (name !== '#text' && !name.startsWith('@_') && first !== undefined && !props.has(name))
            props.set(name, first);
        }
      }
    }
    const status = statusOf(textOf(child(response, 'status')));
    responses.push({ href, ...(status === undefined ? {} : { status }), props });
  }
  const token = textOf(child(multistatus, 'sync-token')).trim();
  return { responses, ...(token === '' ? {} : { syncToken: token }) };
}

/** The value of an attribute, such as `name` of `comp`. */
export function attributeOf(node: XmlNode | undefined, name: string): string {
  return textOf(child(node, `@_${name}`));
}

/** The names of the children of a `DAV:error` answer, such as `valid-sync-token`. */
export function errorNames(text: string): string[] {
  const error = children(parseXml(text), 'error')[0];
  return error === undefined
    ? []
    : Object.keys(error).filter((n) => !n.startsWith('@_') && n !== '#text');
}

/** The `href` inside a property such as `current-user-principal` or `calendar-home-set`. */
export function hrefIn(node: XmlNode | undefined): string | undefined {
  const href = textOf(child(node, 'href')).trim();
  return href === '' ? undefined : href;
}
