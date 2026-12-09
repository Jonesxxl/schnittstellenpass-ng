/**
 * Reads all episodes from the podcast's RSS feed before the build and writes
 * - public/generated/folgen/index.json: list for the archive (/folgen) and the
 *   prerendered routes (src/app/app.routes.server.ts)
 * - public/generated/folgen/<slug>.json: one file per episode page, so each page
 *   embeds only its own show notes for hydration
 * - public/sitemap.xml: the fixed pages plus one URL per episode
 *
 * The feed is public, no credentials needed. If it cannot be read, a Netlify
 * build fails: the last deploy, with its episode pages, stays online instead of
 * being replaced by one without them. Elsewhere (local, CI) it only warns.
 */
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseFragment, serialize } from 'parse5';

const FEED_URL = 'https://anchor.fm/s/fead9f68/podcast/rss';
// The end-to-end tests build from a fixed feed (e2e/fixtures/feed.xml, see e2e/build.mjs)
const FEED_FILE = process.env.FEED_FILE;
const source = FEED_FILE || FEED_URL;
const SITE_URL = 'https://schnittstellenpass.de';
// Pages that always exist (src/app/app.routes.ts)
const PAGES = ['/', '/folgen', '/impressum', '/datenschutz'];
// Teaser on the episode page and in its structured data / in the archive list
const SUMMARY_LENGTH = 300;
const TEASER_LENGTH = 160;
// Long enough for title and guest name
const SLUG_LENGTH = 100;

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const folder = path.join(root, 'public/generated/folgen');
const sitemap = path.join(root, 'public/sitemap.xml');

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

function decode(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, name) => {
    if (name[0] === '#') {
      const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : Number(name.slice(1));
      // Beyond Unicode or a lone surrogate: keep the text as it is instead of failing the build
      const valid = Number.isInteger(code) && code <= 0x10ffff && (code < 0xd800 || code > 0xdfff);
      return valid ? String.fromCodePoint(code) : entity;
    }
    return ENTITIES[name.toLowerCase()] ?? entity;
  });
}

/** Content of the first <tag> of an item, without CDATA wrapper */
function field(item, tag) {
  const match = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`).exec(item);
  if (!match) {
    return '';
  }
  const value = match[1].trim();
  const cdata = /^<!\[CDATA\[([\s\S]*)\]\]>$/.exec(value);
  return cdata ? cdata[1] : decode(value);
}

function plainText(html) {
  return decode(html.replace(/<(br|\/p|\/li)\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
}

/**
 * The show notes editor of Spotify for Creators writes broken lists: items after
 * the list's end (</ul><li>…</li>), an item that wraps a whole list
 * (<li><ul><li>…</li></ul></li>) and an item that wraps all text after it.
 * Browsers show these with two bullets or out of line. The HTML is read the way a
 * browser reads it (parse5) and the lists are put back in order:
 * - an item outside a list joins the list before it, or gets a list of its own
 * - an item that starts with a list is replaced by that list's items; whatever
 *   follows the list inside it moves behind the outer list
 * - an item holding only one paragraph holds its text directly, so all items
 *   have the same spacing
 * A sub-list under an item with text stays as it is. Also drops empty
 * paragraphs (<p><br></p>, used as spacers) and marks paragraphs that are a
 * quote as a whole („…“) as quotes, so the episode page can set them apart.
 */
function normalizeShownotes(html) {
  const fragment = parseFragment(html);
  const isList = node => node.nodeName === 'ul' || node.nodeName === 'ol';
  const isBlank = node => node.nodeName === '#text' ? !node.value.trim()
    : node.nodeName === 'br' || (node.nodeName === 'p' && (node.childNodes ?? []).every(isBlank));
  const elements = node => (node.childNodes ?? []).filter(child => !isBlank(child));
  const detach = node => {
    const siblings = node.parentNode.childNodes;
    siblings.splice(siblings.indexOf(node), 1);
  };
  const append = (parent, node) => {
    node.parentNode = parent;
    parent.childNodes.push(node);
  };
  const insertAfter = (reference, nodes) => {
    const siblings = reference.parentNode.childNodes;
    siblings.splice(siblings.indexOf(reference) + 1, 0, ...nodes);
    nodes.forEach(node => (node.parentNode = reference.parentNode));
  };
  const all = (node, name, found = []) => {
    for (const child of node.childNodes ?? []) {
      if (child.nodeName === name) {
        found.push(child);
      }
      all(child, name, found);
    }
    return found;
  };

  // Items outside a list
  for (const item of all(fragment, 'li')) {
    if (isList(item.parentNode)) {
      continue;
    }
    const siblings = item.parentNode.childNodes;
    const before = siblings.slice(0, siblings.indexOf(item)).filter(node => !isBlank(node)).at(-1);
    if (before && isList(before)) {
      detach(item);
      append(before, item);
    } else {
      const list = { nodeName: 'ul', tagName: 'ul', attrs: [], namespaceURI: item.namespaceURI, childNodes: [], parentNode: null };
      insertAfter(item, [list]);
      detach(item);
      append(list, item);
    }
  }

  // Items that start with a list
  for (let changed = true; changed;) {
    changed = false;
    for (const item of all(fragment, 'li')) {
      const [first, ...rest] = elements(item);
      if (!first || !isList(first) || !isList(item.parentNode)) {
        continue;
      }
      const outer = item.parentNode;
      insertAfter(item, first.childNodes);
      detach(item);
      if (rest.length) {
        insertAfter(outer, rest);
      }
      changed = true;
      break;
    }
  }

  // Items holding a single paragraph
  for (const item of all(fragment, 'li')) {
    const content = elements(item);
    if (content.length === 1 && content[0].nodeName === 'p') {
      item.childNodes = content[0].childNodes;
      item.childNodes.forEach(node => (node.parentNode = item));
    }
  }

  // Spacer paragraphs
  for (const paragraph of all(fragment, 'p')) {
    if (isBlank(paragraph)) {
      detach(paragraph);
    }
  }

  // Quotes: a paragraph of plain text in quotation marks
  for (const paragraph of all(fragment, 'p')) {
    const text = (paragraph.childNodes ?? []).every(node => node.nodeName === '#text')
      ? paragraph.childNodes.map(node => node.value).join('').trim() : '';
    if (QUOTE.test(text) && paragraph.parentNode.nodeName !== 'li') {
      const quote = { nodeName: 'blockquote', tagName: 'blockquote', attrs: [], namespaceURI: paragraph.namespaceURI, childNodes: [], parentNode: null };
      insertAfter(paragraph, [quote]);
      detach(paragraph);
      append(quote, paragraph);
    }
  }

  return serialize(fragment);
}

// „…“, “…”, "…" or »…« around the whole paragraph, with nothing outside
const QUOTE = /^(?:„[^„“]+“|“[^“”]+”|"[^"]+"|»[^»«]+«)$/;

/**
 * Older show notes are plain text, paragraphs separated by blank lines and
 * bold text marked with **…**. As HTML their line breaks would collapse into
 * one block of text, so they become paragraphs.
 */
function plainTextToHtml(text) {
  const escape = value => value.replace(/&(?!#?\w+;)/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return text.trim().split(/\n\s*\n/)
    .map(paragraph => escape(paragraph.trim()).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\s*\n\s*/g, '<br>'))
    .filter(Boolean)
    .map(paragraph => `<p>${paragraph}</p>`)
    .join('');
}

// Show notes with markup; anything else is plain text
const HTML = /<(?:p|br|ul|ol|li|div|a|strong|b|em|i|h\d)\b/i;

/** Cut by characters (emoji stay whole) at a word boundary */
function shorten(text, length) {
  const characters = Array.from(text);
  if (characters.length <= length) {
    return text;
  }
  const cut = characters.slice(0, length - 1).join('');
  const space = cut.lastIndexOf(' ');
  return `${(space > 0 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

// "… - Saison 4 Folge #9", "… - Saison #3 Folge #5 -", "… - Folge #6",
// "… - Schnittstellenpass Saison #2 Folge #5" at the end of a title
const CODE = /\s*[-–—|:]?\s*\(?(?:Schnittstellenpass\s+)?(?:Saison\s*#?\s*(\d+)[\s,]*)?Folge\s*#?\s*(\d+)\)?\s*[-–—|:]?\s*$/i;

/** Title without the episode code, and the code as shown on the site ("S4 · 9") */
function splitTitle(rawTitle, season, episode) {
  const match = CODE.exec(rawTitle);
  const title = (match ? rawTitle.slice(0, match.index) : rawTitle).replace(/\s+/g, ' ').replace(/\s+([?!.,])/g, '$1').trim() || rawTitle.trim();
  season ||= match?.[1];
  episode ||= match?.[2];
  const code = episode ? (season ? `S${season} · ${episode}` : `Folge ${episode}`) : null;
  return { title, code };
}

function slugify(title) {
  const slug = title.toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    // Letters that NFKD does not split into a base letter and an accent
    .replace(/æ/g, 'ae').replace(/œ/g, 'oe').replace(/ø/g, 'o').replace(/ł/g, 'l').replace(/đ/g, 'd').replace(/þ/g, 'th')
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  if (slug.length <= SLUG_LENGTH) {
    return slug || 'folge';
  }
  const cut = slug.slice(0, SLUG_LENGTH);
  return cut.slice(0, cut.lastIndexOf('-') > 60 ? cut.lastIndexOf('-') : SLUG_LENGTH);
}

/** "00:55:03", "55:03" or seconds → seconds */
function seconds(duration) {
  return duration.split(':').map(Number).reduce((total, part) => total * 60 + part, 0) || 0;
}

// Release day in Germany: episodes come out in the evening, when UTC already
// has the next day in summer or still the same day only until midnight
const berlinDay = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' });

// File names in public/generated/folgen that an episode must not take
const RESERVED_SLUGS = ['index'];

function parseFeed(xml) {
  const items = [...xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/g)].flatMap(([, item], position) => {
    const rawTitle = field(item, 'title');
    const published = new Date(field(item, 'pubDate'));
    // One broken item must not stop every deploy: it is left out until the feed is fixed
    if (Number.isNaN(published.getTime())) {
      console.warn(`Feed: "${rawTitle}" left out, its pubDate cannot be read`);
      return [];
    }
    const { title, code } = splitTitle(rawTitle, field(item, 'itunes:season'), field(item, 'itunes:episode'));
    const description = field(item, 'description') || field(item, 'itunes:summary');
    const descriptionHtml = normalizeShownotes(HTML.test(description) ? description : plainTextToHtml(description));
    return [{
      position,
      published: published.getTime(),
      title,
      code,
      date: berlinDay.format(published),
      durationSeconds: seconds(field(item, 'itunes:duration')),
      summary: shorten(plainText(descriptionHtml), SUMMARY_LENGTH),
      listenUrl: field(item, 'link'),
      descriptionHtml
    }];
  });

  // Slugs oldest first: when a title comes back, the new episode gets "-2" and
  // the old one keeps the address that search engines and shared links know
  const slugs = new Set(RESERVED_SLUGS);
  const oldestFirst = [...items].sort((a, b) => a.published - b.published || b.position - a.position);
  const slugOf = new Map(oldestFirst.map(item => {
    let slug = slugify(item.title);
    for (let n = 2; slugs.has(slug); n++) {
      slug = `${slugify(item.title)}-${n}`;
    }
    slugs.add(slug);
    return [item, slug];
  }));

  // The code comes from the feed (itunes:episode or the title); the same code twice
  // is a mistake in Spotify for Creators, which only its editor can fix
  const codes = Map.groupBy(items.filter(item => item.code), item => item.code);
  for (const [code, same] of codes) {
    if (same.length > 1) {
      console.warn(`Feed: ${same.length} episodes are numbered "${code}": ${same.map(item => item.title).join(' / ')}`);
    }
  }

  return oldestFirst.reverse().map(item => {
    const { position, published, ...episode } = item;
    return { slug: slugOf.get(item), ...episode };
  });
}

function writeSitemap(episodes) {
  const urls = [
    ...PAGES.map(page => `  <url>\n    <loc>${SITE_URL}${page}</loc>\n  </url>`),
    ...episodes.map(episode => `  <url>\n    <loc>${SITE_URL}/folgen/${episode.slug}</loc>\n    <lastmod>${episode.date}</lastmod>\n  </url>`)
  ];
  return writeFile(sitemap, [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!-- Written by scripts/fetch-feed.mjs; URLs as in the canonical links -->',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
    ''
  ].join('\n'));
}

async function download(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`status ${response.status}`);
  }
  return response.text();
}

async function main() {
  // Files from an earlier build must not outlive a failed fetch
  await rm(folder, { recursive: true, force: true });

  let episodes = [];
  try {
    episodes = parseFeed(FEED_FILE ? await readFile(FEED_FILE, 'utf8') : await download(FEED_URL));
    if (episodes.length === 0) {
      throw new Error('no episodes in the feed');
    }
  } catch (error) {
    if (process.env.NETLIFY === 'true') {
      console.error(`Feed: cannot read ${source} (${error.message}); stopping, the last deploy stays online`);
      process.exit(1);
    }
    console.warn(`Feed: cannot read ${source} (${error.message}); building without episode pages`);
  }

  // index.json always exists, also empty: prerendering treats a missing file as an error
  await mkdir(folder, { recursive: true });
  const summaries = episodes.map(({ descriptionHtml, summary, ...rest }) => ({ ...rest, summary: shorten(summary, TEASER_LENGTH) }));
  await writeFile(path.join(folder, 'index.json'), JSON.stringify(summaries));
  await Promise.all(episodes.map(episode => writeFile(path.join(folder, `${episode.slug}.json`), JSON.stringify(episode))));
  await writeSitemap(episodes);
  console.log(`Feed: ${episodes.length} episode pages, sitemap with ${PAGES.length + episodes.length} URLs`);
}

main();
