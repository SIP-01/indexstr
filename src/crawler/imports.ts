/**
 * User-managed URL imports for Indexstr.
 *
 * The imported file is a link manifest, not an arbitrary document upload:
 * URLs are normalized and stored locally, then fetched under the crawler's
 * robots, rate-limit and public-address admission rules when the user starts
 * indexing. Nothing is published at import time.
 */

import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { normalizeIndexUrl } from './webIndex';

export const MAX_IMPORTED_URLS = 50_000;
export const MAX_IMPORT_FILE_BYTES = 10 * 1024 * 1024;
const IMPORT_DB_NAME = 'indexstr-imports';
const URL_RE = /https?:\/\/[^\s<>"']+/gi;
const BARE_HOST_RE = /^(?:www\.)?[a-z0-9][a-z0-9.-]*\.[a-z]{2,}(?::\d+)?(?:\/[^\s]*)?$/i;
const TOPIC_RE = /^[a-z0-9][a-z0-9-]{0,99}$/;

export interface UrlImportPreview {
  urls: string[];
  invalid: number;
  duplicates: number;
  truncated: boolean;
}

export interface ImportedList {
  id: string;
  name: string;
  urls: string[];
  topics: string[];
  createdAt: number;
  sourceFileName?: string;
}

interface ImportedListInput {
  name: string;
  urls: string[];
  topics?: string[];
  sourceFileName?: string;
}

interface ImportsDB extends DBSchema {
  lists: {
    key: string;
    value: ImportedList;
  };
}

let dbPromise: Promise<IDBPDatabase<ImportsDB>> | null = null;

async function getDB(): Promise<IDBPDatabase<ImportsDB>> {
  if (!dbPromise) {
    dbPromise = openDB<ImportsDB>(IMPORT_DB_NAME, 1, {
      upgrade(database) {
        if (!database.objectStoreNames.contains('lists')) {
          database.createObjectStore('lists', { keyPath: 'id' });
        }
      },
    }).catch((error: unknown) => {
      dbPromise = null;
      throw error;
    });
  }
  return dbPromise;
}

function cleanCandidate(value: string): string {
  return value.trim().replace(/[),.;:!?\]}]+$/g, '');
}

/**
 * Extract web URLs from a plain-text, CSV, JSON, TSV or Markdown link list.
 * Bare host/path cells are accepted as well. URL normalization and dedupe
 * happen before the 50,000-entry safety cap is applied.
 */
export function parseUrlDataset(text: string): UrlImportPreview {
  const candidates: string[] = [];
  const absolute = text.match(URL_RE) ?? [];
  for (const match of absolute) candidates.push(cleanCandidate(match));

  // Also accept bare domains in a dedicated line or delimited spreadsheet cell.
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const cells = trimmed.split(/[,\t;]/);
    for (const cell of cells) {
      let candidate = cell.trim().replace(/^["']|["']$/g, '');
      const markdown = candidate.match(/^\[[^\]]+\]\(([^)]+)\)$/);
      if (markdown?.[1]) candidate = markdown[1];
      candidate = cleanCandidate(candidate);
      if (BARE_HOST_RE.test(candidate)) candidates.push('https://' + candidate);
    }
  }

  const urls: string[] = [];
  const seen = new Set<string>();
  let invalid = 0;
  let duplicates = 0;
  let truncated = false;

  for (const candidate of candidates) {
    const normalized = normalizeIndexUrl(candidate);
    if (!normalized) {
      if (/^https?:\/\//i.test(candidate)) invalid++;
      continue;
    }
    if (seen.has(normalized)) {
      duplicates++;
      continue;
    }
    if (urls.length >= MAX_IMPORTED_URLS) {
      truncated = true;
      break;
    }
    seen.add(normalized);
    urls.push(normalized);
  }

  return { urls, invalid, duplicates, truncated };
}

/** Normalize custom and suggested tags to the SIP-01 §6 topic format. */
export function normalizeTopicTags(values: readonly string[]): string[] {
  const topics: string[] = [];
  for (const value of values) {
    const topic = value.toLowerCase().trim().replace(/\s+/g, '-');
    if (!TOPIC_RE.test(topic) || topics.includes(topic)) continue;
    topics.push(topic);
    if (topics.length === 8) break;
  }
  return topics;
}

function makeId(): string {
  return globalThis.crypto?.randomUUID?.() ??
    'import-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10);
}

/** Save a parsed URL list on this device. The source file itself is not kept. */
export async function saveImportedList(input: ImportedListInput): Promise<ImportedList> {
  const urls: string[] = [];
  const seen = new Set<string>();
  for (const raw of input.urls) {
    const normalized = normalizeIndexUrl(raw);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    urls.push(normalized);
    if (urls.length >= MAX_IMPORTED_URLS) break;
  }
  if (urls.length === 0) throw new Error('The list contains no valid HTTP or HTTPS URLs.');

  const list: ImportedList = {
    id: makeId(),
    name: input.name.trim().slice(0, 80) || 'Untitled import',
    urls,
    topics: normalizeTopicTags(input.topics ?? []),
    createdAt: Date.now(),
    ...(input.sourceFileName ? { sourceFileName: input.sourceFileName.slice(0, 160) } : {}),
  };
  await (await getDB()).put('lists', list);
  return list;
}

/** Load local imports, newest first. */
export async function loadImportedLists(): Promise<ImportedList[]> {
  const lists = await (await getDB()).getAll('lists');
  return lists.sort((a, b) => b.createdAt - a.createdAt);
}

/** Delete one local import. Indexed and published observations remain intact. */
export async function deleteImportedList(id: string): Promise<void> {
  await (await getDB()).delete('lists', id);
}
