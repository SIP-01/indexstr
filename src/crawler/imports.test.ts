import { describe, expect, test } from 'vitest';
import { normalizeTopicTags, parseUrlDataset } from './imports';

describe('parseUrlDataset', () => {
  test('extracts and normalizes URLs from text, CSV, JSON and Markdown', () => {
    const result = parseUrlDataset([
      '# project sources',
      'https://WWW.Example.com/a/?utm_source=test',
      'name,url',
      'GitHub,https://github.com/SIP-01/indexstr',
      '{"links":["https://nostr.com","https://bitcoin.org"]}',
      '- [Docs](https://example.org/docs)',
    ].join('\n'));

    expect(result.urls).toEqual([
      'https://example.com/a',
      'https://github.com/SIP-01/indexstr',
      'https://nostr.com/',
      'https://bitcoin.org/',
      'https://example.org/docs',
    ]);
    expect(result.invalid).toBe(0);
  });

  test('deduplicates normalized URLs and counts duplicates', () => {
    const result = parseUrlDataset([
      'https://example.com/',
      'https://www.example.com/#top',
      'https://example.com/?utm_campaign=one',
    ].join('\n'));

    expect(result.urls).toEqual(['https://example.com/']);
    expect(result.duplicates).toBe(2);
  });

  test('ignores prose and comments while counting malformed HTTP candidates', () => {
    const result = parseUrlDataset([
      '# private bookmark',
      'These are my favourite web resources.',
      'https://%broken',
    ].join('\n'));

    expect(result.urls).toEqual([]);
    expect(result.invalid).toBe(1);
  });

  test('normalizes and validates a bounded topic list', () => {
    expect(normalizeTopicTags([' Nostr ', 'Open Source', 'nostr', 'INVALID/TAG'])).toEqual([
      'nostr',
      'open-source',
    ]);
    expect(normalizeTopicTags(['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'])).toHaveLength(8);
  });
});
