/**
 * Checks that the live Instagram and Spotify feeds deliver content.
 *
 *   node scripts/check-feeds.mjs [site-url]   (default https://schnittstellenpass.de)
 *
 * Run daily by .github/workflows/feed-check.yml, which opens an issue when a
 * check fails. Each request carries a unique query parameter: Netlify's CDN
 * keys its cache by query, so the request reaches the function and the
 * function reaches Instagram or Spotify instead of an answer cached earlier.
 * A check that fails is tried once more a minute later, so a brief hiccup
 * does not raise an alarm.
 *
 * An answer marked with X-Instagram-Fallback counts as a failure: the
 * Instagram function then serves its saved posts because Instagram failed.
 *
 * Prints a Markdown report (used as the issue text) and exits with 1 if a
 * feed failed.
 */
const SITE = (process.argv[2] ?? 'https://schnittstellenpass.de').replace(/\/$/, '');
const RETRY_DELAY_MS = 60_000;
const TIMEOUT_MS = 30_000;

const checks = [
  {
    name: 'Instagram',
    path: '/.netlify/functions/instagram',
    // The four tiles of "Aus der Kabine"; an empty list leaves the placeholders
    count: body => body.posts?.length ?? 0,
    what: ['Beitrag', 'Beiträge'],
    hint: 'Meist ist das Token gesperrt oder abgelaufen: neues `INSTAGRAM_ACCESS_TOKEN` setzen und neu deployen (README, „Instagram Feed“). Eine leere Liste heißt dagegen, dass unter den letzten 30 Beiträgen nur Reels sind.'
  },
  {
    name: 'Spotify',
    path: '/.netlify/functions/spotify?resource=episodes&limit=1&offset=0',
    count: body => body.items?.length ?? 0,
    what: ['Folge', 'Folgen'],
    hint: 'Meist sind `SPOTIFY_CLIENT_ID` oder `SPOTIFY_CLIENT_SECRET` ungültig geworden oder die Spotify-App wurde gesperrt (README, „Spotify API Configuration“).'
  }
];

async function runOnce(check) {
  const url = new URL(check.path, SITE);
  url.searchParams.set('check', `${Date.now()}-${Math.random().toString(36).slice(2)}`);
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { 'Cache-Control': 'no-cache' } });
    const text = await response.text();
    if (!response.ok) {
      return { ok: false, detail: `Status ${response.status}: \`${text.slice(0, 200)}\`` };
    }
    // The function answered with the last saved posts because Instagram failed:
    // visitors still see the tiles, but the feed is out of date
    if (response.headers.get('x-instagram-fallback')) {
      return { ok: false, detail: `Instagram antwortet nicht, die Seite zeigt die zuletzt gespeicherten ${check.what[1]}` };
    }
    let count;
    try {
      count = check.count(JSON.parse(text));
    } catch {
      return { ok: false, detail: `Status ${response.status}, aber keine lesbare Antwort: \`${text.slice(0, 200)}\`` };
    }
    return count > 0
      ? { ok: true, detail: `${count} ${check.what[count === 1 ? 0 : 1]}` }
      : { ok: false, detail: `Status ${response.status}, aber keine ${check.what[1]}` };
  } catch (error) {
    return { ok: false, detail: `Keine Antwort: ${error.message}` };
  }
}

async function run(check) {
  const first = await runOnce(check);
  if (first.ok) {
    return first;
  }
  await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS));
  return runOnce(check);
}

const results = await Promise.all(checks.map(async check => ({ check, ...(await run(check)) })));
const failed = results.filter(result => !result.ok);

const lines = results.map(({ check, ok, detail }) => `- ${ok ? '✅' : '❌'} **${check.name}**: ${detail}`);
if (failed.length) {
  lines.push('', '### Was tun?');
  lines.push(...failed.map(({ check }) => `- **${check.name}**: ${check.hint}`));
  lines.push('', 'Den genauen Grund nennt das Function-Log in Netlify (*Logs → Functions*).');
}
console.log(lines.join('\n'));
process.exitCode = failed.length ? 1 : 0;
