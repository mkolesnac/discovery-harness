/**
 * The pure half of `discovery-harness product`: what a first draft of the product record
 * is read from.
 */

const MAX_README_LINES = 300;

/** The draft's sources: the README (its first lines), the manifest's name and description, the docs by name. */
export function draftSources({ readme, manifest, docs }) {
  const lines = readme ? readme.split('\n') : [];
  return {
    readme: readme ? { text: lines.slice(0, MAX_README_LINES).join('\n'), cut: lines.length > MAX_README_LINES } : null,
    manifest: manifest ? { name: manifest.name ?? null, description: manifest.description ?? null, homepage: manifest.homepage ?? null } : null,
    docs,
    shape: {
      name: 'the product as buyers know it',
      paragraph: 'what it is and who it is for, in three to five sentences',
      does: ['one thing it does today, as a buyer would say it'],
      never: ['one thing a buyer might expect and it does not do'],
      buyers: [{ name: 'a kind of buyer', text: 'their situation, and what they use today', market: 'a two-letter market, such as us or cz' }],
    },
  };
}
