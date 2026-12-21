/**
 * Buffer (buffer.com), the scheduler a post draft the owner approved can be handed to
 * (`scheduler: "buffer"` in the settings): its GraphQL API at api.buffer.com, with the
 * owner's personal API key (BUFFER_API_KEY in the key file) as a bearer token.
 *
 * The plugin asks Buffer for three things only: the channels (the profiles connected to
 * the owner's Buffer account), to save one post on one channel as a draft
 * (`saveToDraft: true`: Buffer publishes nothing until the owner schedules it there),
 * and where such a post stands (draft, scheduled, sent with its address, error, or gone).
 * It never schedules, publishes or deletes a post, and never touches a channel.
 *
 * The builders and parsers are pure; `client` sends through lib/net.mjs, which replays
 * a recorded response under test.
 */
import { HarnessError } from '../errors.mjs';
import { apiError, request } from '../net.mjs';

export const BUFFER_API = 'https://api.buffer.com';

/** Buffer's name for each network the post drafts are written for. */
export const BUFFER_SERVICES = { linkedin: 'linkedin', x: 'twitter', bluesky: 'bluesky', threads: 'threads', mastodon: 'mastodon', facebook: 'facebook' };

export const ORGANIZATIONS_QUERY = 'query Organizations { account { organizations { id name } } }';
export const CHANNELS_QUERY = 'query Channels($organizationId: OrganizationId!) { channels(input: { organizationId: $organizationId }) { id name service externalLink isDisconnected } }';
export const CREATE_DRAFT_MUTATION =
  'mutation CreateDraft($input: CreatePostInput!) { createPost(input: $input) { ... on PostActionSuccess { post { id status } } ... on MutationError { message } } }';
export const POST_QUERY = 'query Post($id: PostId!) { post(input: { id: $id }) { id status sentAt externalLink error { message } } }';

/** A profile's address, compared loosely: no scheme, no www., no trailing slash, twitter.com as x.com, small letters. */
export function profileKey(url) {
  return String(url ?? '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .replace(/^twitter\.com\//, 'x.com/')
    .replace(/[?#].*$/, '')
    .replace(/\/+$/, '');
}

/** The organizations' ids from Buffer's answer. */
export function organizationsOf(json) {
  return (json?.data?.account?.organizations || []).map((o) => o.id).filter(Boolean);
}

/** The channels from Buffer's answer: [{ id, name, service, externalLink, isDisconnected }]. */
export function channelsOf(json) {
  return (json?.data?.channels || []).map((c) => ({ id: c.id, name: c.name ?? '', service: c.service, externalLink: c.externalLink ?? null, isDisconnected: !!c.isDisconnected }));
}

/**
 * The Buffer channel a post for `network` goes to, the one whose address is the
 * profile the settings name: { channel } or { problem }. Where Buffer gives a channel
 * of that network no address, it is taken only when it is the only one of the network.
 * A disconnected channel takes nothing: the owner reconnects it in Buffer.
 */
export function matchChannel(channels, network, profile) {
  const service = BUFFER_SERVICES[network];
  if (!service) return { problem: `Buffer takes no ${network} post` };
  const same = channels.filter((c) => c.service === service);
  if (!same.length) return { problem: `Buffer has no ${network} channel connected: connect ${profile} in Buffer first` };
  const want = profileKey(profile);
  let channel = same.find((c) => c.externalLink && profileKey(c.externalLink) === want) ?? null;
  if (!channel && same.length === 1 && !same[0].externalLink) channel = same[0];
  if (!channel) return { problem: `none of Buffer's ${network} channels is ${profile} (Buffer has ${same.map((c) => c.externalLink || c.name).join(', ')}): connect it in Buffer, or change the profile with --set social=…` };
  if (channel.isDisconnected) return { problem: `Buffer's ${network} channel ${channel.externalLink || channel.name} is disconnected: reconnect it in Buffer first` };
  return { channel };
}

/** What `createPost` is given for a draft: the text alone, saved as a draft, never scheduled. */
export function draftInput(text, channelId) {
  return { text, channelId, schedulingType: 'automatic', mode: 'addToQueue', saveToDraft: true };
}

/** The problem a GraphQL answer carries, or null. */
export function graphqlProblem(res) {
  if (res.status === 401 || res.status === 403) return `Buffer refused the API key (HTTP ${res.status}): make a new one in Buffer and put it in the key file`;
  if (res.status !== 200) return `Buffer answered ${apiError(res)}`;
  const errs = res.json?.errors;
  if (Array.isArray(errs) && errs.length) return `Buffer answered: ${errs.map((e) => e.message).join('; ')}`;
  if (!res.json?.data) return 'Buffer answered with no data';
  return null;
}

/** The new draft from `createPost`'s answer: { id, status } or { problem }. */
export function parseCreate(json) {
  const r = json?.data?.createPost;
  if (r?.post?.id) return { id: r.post.id, status: r.post.status ?? null };
  return { problem: `Buffer did not save the draft: ${r?.message || 'no reason given'}` };
}

/**
 * Where a post stands from the `post` query's answer: { state: 'sent', on, url } once
 * published (url null where Buffer gives none), { state: 'error', message },
 * { state: 'gone' } where Buffer no longer holds it, or { state: 'waiting', status }
 * (a draft, scheduled, waiting for approval, being sent).
 */
export function parsePostState(res) {
  const errs = res.json?.errors;
  const post = res.json?.data?.post ?? null;
  if (!post) {
    if (res.status === 404 || !Array.isArray(errs) || errs.some((e) => /not ?found/i.test(`${e.message} ${e.extensions?.code ?? ''}`))) return { state: 'gone' };
    return { state: 'unknown', message: errs.map((e) => e.message).join('; ') };
  }
  if (post.status === 'sent') return { state: 'sent', on: post.sentAt ? String(post.sentAt).slice(0, 10) : null, url: post.externalLink || null };
  if (post.status === 'error') return { state: 'error', message: post.error?.message || 'Buffer gives no reason' };
  return { state: 'waiting', status: post.status };
}

/** A Buffer client for one API key. */
export function client({ key, env = process.env }) {
  if (!key) throw new HarnessError('no Buffer API key: put BUFFER_API_KEY in the key file (`discovery-harness doctor` says where)');
  const call = (query, variables) => request({ method: 'POST', url: BUFFER_API, headers: { authorization: `Bearer ${key}` }, body: { query, variables } }, env);
  const must = async (query, variables) => {
    const res = await call(query, variables);
    const problem = graphqlProblem(res);
    if (problem) throw new HarnessError(problem);
    return res.json;
  };
  return {
    /** Every channel of every organization the key reaches. */
    async channels() {
      const out = [];
      for (const organizationId of organizationsOf(await must(ORGANIZATIONS_QUERY, {}))) out.push(...channelsOf(await must(CHANNELS_QUERY, { organizationId })));
      return out;
    },
    /** Saves one post as a draft on one channel: { id, status }. */
    async createDraft(text, channelId) {
      const got = parseCreate(await must(CREATE_DRAFT_MUTATION, { input: draftInput(text, channelId) }));
      if (got.problem) throw new HarnessError(got.problem);
      return got;
    },
    /** Where one post stands (parsePostState). */
    async postState(id) {
      const res = await call(POST_QUERY, { id });
      if (res.status === 401 || res.status === 403 || (res.status !== 200 && res.status !== 404)) throw new HarnessError(graphqlProblem(res));
      return parsePostState(res);
    },
  };
}
