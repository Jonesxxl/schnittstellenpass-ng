/**
 * Wording of an episode page in search results and link previews. The page itself
 * keeps the title and show notes exactly as they are in the feed.
 */

// At least two words that start with a capital letter: "Danny Latza", "Dr. Anselm Küchle",
// "FIFA Videoschiedsrichter Pascal Müller". Keeps "Fußball mit Herz" as it is.
const NAME = String.raw`\p{Lu}[\p{L}.'’-]*(?:\s+["„“”(]?\p{Lu}[\p{L}.'’-]*["“”)]?)+`;

// "… - mit Danny Latza", "… mit Kerem Sahin, Director of Player Recruitment",
// "… - Mit Tim Frohwein & Dr. Fabio Wagner"; the last "mit" of the title counts
const WITH_GUEST = new RegExp(String.raw`^(.+)(?:\s|[-–—])[Mm]it\s+(${NAME}(?:\s+(?:und|&)\s+${NAME})?(?:\s+\([^)]*\))?)(?:,\s.*)?$`, 'u');
// "… – Mustafa Kucukovic", "… – Florian "Flo" Hartmann über seinen ungewöhnlichen Weg"
const GUEST_AFTER_DASH = new RegExp(String.raw`^(.+)\s[-–—]\s+(${NAME}(?:\s+über\s.+)?)$`, 'u');

/**
 * Title with the guest first, because people search for the name and search engines
 * cut long titles at the end: "Der lange Weg nach Hause - mit Danny Latza" →
 * "Danny Latza: Der lange Weg nach Hause". A title without a recognizable guest stays as it is.
 */
export function searchTitle(title: string): string {
  const match = WITH_GUEST.exec(title) ?? GUEST_AFTER_DASH.exec(title);
  const topic = match?.[1].replace(/[\s–—-]+$/, '');
  return match && topic ? `${match[2]}: ${topic}` : title;
}

// "Herzlich willkommen zur neuesten Folge des Schnittstellenpass (Saison 4, Folge 12)!",
// "Herzlich willkommen zur 1. Folge der 2. Staffel (Saison 2) des Schnittstellenpass - zwischen Profi und Amateur"
const GREETING = /^(?:ein\s+)?(?:herzlich(?:es)?\s+)?willkommen\s+zu[rm]\s.{0,100}?Schnittstellenpass(?:[\s-]+Podcasts?)?(?:\s*\([^)]*\))?(?:[\s!.,–—-]*(?:dem\s+Podcast\s+)?zwischen\s+Profi\s+(?:und|&)\s+Amateur)?[\s!.:,–—-]*/i;

// Shorter texts say too little about the episode
const MIN_LENGTH = 40;

/**
 * Show notes without the greeting many of them open with, which would fill the
 * description in search results before it gets to guest and topic
 */
export function withoutGreeting(text: string): string {
  const rest = text.replace(GREETING, '');
  // Goes on in lower case: the greeting is part of a longer sentence
  return rest.length >= MIN_LENGTH && !/^\p{Ll}/u.test(rest) ? rest : text;
}
