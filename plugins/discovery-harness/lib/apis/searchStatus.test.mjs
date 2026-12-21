/**
 * Google Search's status dashboard, read in plain fields: when an update began (an
 * update only announced ahead not yet), when it ended, and which ran in a week.
 */
import { describe, expect, test } from 'vitest';

import { parseIncidents, statedDay, updatesIn } from './searchStatus.mjs';

const u = (when, text) => ({ when, text });

describe("Google's status dashboard", () => {
  test('the day an update says it was released on', () => {
    expect(statedDay('Released the December 2026 core update on December 2, 2026. This core update applies…')).toBe('2026-12-02');
    expect(statedDay('The rollout began on March 7, 2026.')).toBe('2026-03-07');
    expect(statedDay('Released the spam update.')).toBe(null);
    expect(statedDay('Released it on Smarch 2, 2026.')).toBe(null);
  });

  test('an update announced ahead begins with its first other update; one only announced is left out', () => {
    const list = parseIncidents([
      { begin: '2026-12-16T18:00:00+00:00', external_desc: 'January 2027 core update', service_name: 'Ranking', uri: 'incidents/a', updates: [u('2026-12-16T22:51:05+00:00', 'Preannounced the January 2027 core update. It is scheduled to be released in January 2027.')] },
      { begin: '2026-11-24T15:02:00+00:00', end: '2026-12-18T10:09:00+00:00', external_desc: 'December 2026 core update', service_name: 'Ranking', uri: 'incidents/b', updates: [u('2026-12-18T10:09:53+00:00', 'The rollout was complete.'), u('2026-12-16T16:35:47+00:00', 'Released the December 2026 core update on December 2, 2026.'), u('2026-11-24T15:03:11+00:00', 'Preannounced the December 2026 core update.')] },
      { begin: '2026-12-01T09:00:00+00:00', external_desc: 'Indexing issue', service_name: 'Indexing', updates: [u('2026-12-01T09:05:00+00:00', 'We are investigating.')] },
      { begin: '2026-10-01T09:00:00+00:00', end: '2026-10-03T09:00:00+00:00', external_desc: ' ', service_name: 'Ranking', updates: [] },
    ]);
    expect(list).toEqual([
      { name: 'December 2026 core update', service: 'Ranking', kind: 'ranking', begin: '2026-12-02', end: '2026-12-18', url: 'https://status.search.google.com/incidents/b' },
      { name: 'Indexing issue', service: 'Indexing', kind: 'issue', begin: '2026-12-01', end: null, url: 'https://status.search.google.com/' },
      { name: 'An update', service: 'Ranking', kind: 'ranking', begin: '2026-10-01', end: '2026-10-03', url: 'https://status.search.google.com/' },
    ]);
    expect(parseIncidents({ not: 'a list' })).toEqual([]);
  });

  test('the updates that ran in a week: begun by its last day, not ended before its first; one still running counts', () => {
    const list = [
      { name: 'a', begin: '2026-12-02', end: '2026-12-18' },
      { name: 'b', begin: '2026-12-14', end: null },
      { name: 'c', begin: '2026-11-20', end: '2026-12-06' },
      { name: 'd', begin: '2026-12-07', end: '2026-12-07' },
    ];
    expect(updatesIn(list, '2026-12-07', '2026-12-13').map((x) => x.name)).toEqual(['a', 'd']);
    expect(updatesIn(list, '2026-12-14', '2026-12-20').map((x) => x.name)).toEqual(['a', 'b']);
    expect(updatesIn(null, '2026-12-14', '2026-12-20')).toEqual([]);
  });
});
