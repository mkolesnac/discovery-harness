/**
 * Buffer, read in plain fields: which channel is the settings' profile, what a draft is
 * sent as (a draft, never scheduled), and where a post handed over stands.
 */
import { describe, expect, test } from 'vitest';

import { channelsOf, draftInput, graphqlProblem, matchChannel, parseCreate, parsePostState, profileKey } from './buffer.mjs';

const CHANNELS = channelsOf({
  data: {
    channels: [
      { id: 'ch-linkedin', name: 'Wordbill', service: 'linkedin', externalLink: 'https://www.linkedin.com/company/wordbill/' },
      { id: 'ch-x', name: 'wordbill', service: 'twitter', externalLink: 'https://twitter.com/wordbill' },
      { id: 'ch-b1', name: 'a', service: 'bluesky', externalLink: null },
      { id: 'ch-m1', name: 'm', service: 'mastodon', externalLink: 'https://mastodon.example/@wordbill', isDisconnected: true },
    ],
  },
});

describe('Buffer', () => {
  test("a profile's address, compared loosely", () => {
    expect(profileKey('https://www.LinkedIn.com/company/wordbill/')).toBe('linkedin.com/company/wordbill');
    expect(profileKey('https://twitter.com/wordbill?ref=x')).toBe('x.com/wordbill');
  });

  test("the channel is the settings' profile, or none", () => {
    expect(matchChannel(CHANNELS, 'linkedin', 'https://www.linkedin.com/company/wordbill').channel.id).toBe('ch-linkedin');
    expect(matchChannel(CHANNELS, 'x', 'https://x.com/wordbill').channel.id).toBe('ch-x');
    expect(matchChannel(CHANNELS, 'bluesky', 'https://bsky.app/profile/wordbill.example').channel.id).toBe('ch-b1');
    expect(matchChannel(CHANNELS, 'x', 'https://x.com/someoneelse').problem).toBe("none of Buffer's x channels is https://x.com/someoneelse (Buffer has https://twitter.com/wordbill): connect it in Buffer, or change the profile with --set social=…");
    expect(matchChannel(CHANNELS, 'threads', 'https://www.threads.net/@wordbill').problem).toBe('Buffer has no threads channel connected: connect https://www.threads.net/@wordbill in Buffer first');
    expect(matchChannel(CHANNELS, 'mastodon', 'https://mastodon.example/@wordbill').problem).toBe("Buffer's mastodon channel https://mastodon.example/@wordbill is disconnected: reconnect it in Buffer first");
  });

  test('a draft is saved as a draft, never scheduled', () => {
    expect(draftInput('Text', 'ch-x')).toEqual({ text: 'Text', channelId: 'ch-x', schedulingType: 'automatic', mode: 'addToQueue', saveToDraft: true });
    expect(parseCreate({ data: { createPost: { post: { id: 'p1', status: 'draft' } } } })).toEqual({ id: 'p1', status: 'draft' });
    expect(parseCreate({ data: { createPost: { message: 'Text too long' } } })).toEqual({ problem: 'Buffer did not save the draft: Text too long' });
  });

  test("an answer's problems", () => {
    expect(graphqlProblem({ status: 401, json: null, text: '' })).toBe('Buffer refused the API key (HTTP 401): make a new one in Buffer and put it in the key file');
    expect(graphqlProblem({ status: 200, json: { errors: [{ message: 'Bad query' }] }, text: '' })).toBe('Buffer answered: Bad query');
    expect(graphqlProblem({ status: 200, json: { data: {} }, text: '' })).toBeNull();
  });

  test('where a post stands', () => {
    const ok = (post) => ({ status: 200, json: { data: { post } } });
    expect(parsePostState(ok({ status: 'sent', sentAt: '2026-12-17T09:30:00Z', externalLink: 'https://x.com/wordbill/status/1' }))).toEqual({ state: 'sent', on: '2026-12-17', url: 'https://x.com/wordbill/status/1' });
    expect(parsePostState(ok({ status: 'sent', sentAt: null, externalLink: null }))).toEqual({ state: 'sent', on: null, url: null });
    expect(parsePostState(ok({ status: 'error', error: { message: 'Token expired' } }))).toEqual({ state: 'error', message: 'Token expired' });
    expect(parsePostState(ok({ status: 'scheduled' }))).toEqual({ state: 'waiting', status: 'scheduled' });
    expect(parsePostState({ status: 200, json: { data: null, errors: [{ message: 'Post not found' }] } })).toEqual({ state: 'gone' });
    expect(parsePostState({ status: 200, json: { data: null, errors: [{ message: 'Internal error' }] } })).toEqual({ state: 'unknown', message: 'Internal error' });
  });
});
