/**
 * Latest Instagram posts for the "Aus der Kabine" section.
 *
 *   GET /.netlify/functions/instagram             -> { posts: [...] } (the latest 4 photos and carousels)
 *   GET /.netlify/functions/instagram?image=<id>  -> image of one post
 *
 * Images are served through this function as well, so visitors never load
 * anything from Instagram's servers. That also sidesteps Instagram's signed
 * image URLs, which expire after about a day. Only media of the connected
 * account can be requested: the Graph API rejects foreign ids for this token.
 *
 * If Instagram fails (for example because Meta invalidated the token), the last
 * good posts and their images are served from Netlify Blobs instead, marked with
 * the header X-Instagram-Fallback (see netlify/lib/instagram-fallback.mts).
 *
 * Environment variable (scope must include Functions): INSTAGRAM_ACCESS_TOKEN
 */
import { graphErrorReason } from '../lib/instagram-error.mts';
import { FALLBACK_HEADER, readFallbackImage, readFallbackPosts, saveFallbackImage, saveFallbackPosts } from '../lib/instagram-fallback.mts';
import { getCurrentToken } from '../lib/instagram-token.mts';

const GRAPH_API = 'https://graph.instagram.com';
const POST_COUNT = 4;
// Reels are left out (their upright covers do not suit the stage), so the latest
// posts are read in one batch large enough for several reels in a row
const FETCH_COUNT = 30;
const CAPTION_LENGTH = 200;
const RASTER_IMAGE = /^image\/(jpeg|png|webp|gif|avif)\b/;

interface Post {
  id: string;
  permalink: string;
  caption: string;
  mediaType: InstagramMedia['media_type'];
  timestamp: string;
  image: string;
}

interface InstagramMedia {
  id: string;
  caption?: string;
  media_type: 'IMAGE' | 'VIDEO' | 'CAROUSEL_ALBUM';
  media_url?: string;
  thumbnail_url?: string;
  permalink: string;
  timestamp: string;
}

function jsonResponse(body: unknown, status: number, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers }
  });
}

/**
 * Browser and Netlify CDN caching, so page views do not hit the Instagram API
 */
function cacheHeaders(browserSeconds: number, cdnSeconds: number): Record<string, string> {
  return {
    'Cache-Control': `public, max-age=${browserSeconds}`,
    'Netlify-CDN-Cache-Control': `public, durable, s-maxage=${cdnSeconds}, stale-while-revalidate=86400`
  };
}

/**
 * Picture of a post: videos and reels only have a still in thumbnail_url
 */
function pictureUrl(media: Pick<InstagramMedia, 'media_type' | 'media_url' | 'thumbnail_url'>): string | undefined {
  return media.media_type === 'VIDEO' ? media.thumbnail_url : media.media_url;
}

/**
 * Caption on one line, shortened by characters so emoji are not cut in half
 */
function shortCaption(caption = ''): string {
  const characters = Array.from(caption.replace(/\s+/g, ' ').trim());
  return characters.length > CAPTION_LENGTH ? `${characters.slice(0, CAPTION_LENGTH - 1).join('').trimEnd()}…` : characters.join('');
}

function graphRequest(path: string, token: string): Promise<Response> {
  const separator = path.includes('?') ? '&' : '?';
  return fetch(`${GRAPH_API}${path}${separator}access_token=${encodeURIComponent(token)}`);
}

/**
 * The last good posts instead of an error; short cache so the live feed returns soon after a fix
 */
async function fallbackPosts(): Promise<Response> {
  const posts = await readFallbackPosts<Post>();
  if (!posts) {
    return jsonResponse({ error: 'Instagram request failed' }, 502);
  }
  console.warn(`Serving ${posts.length} saved Instagram posts instead`);
  return jsonResponse({ posts }, 200, { ...cacheHeaders(300, 300), [FALLBACK_HEADER]: 'true' });
}

async function fallbackImage(id: string, error: Response): Promise<Response> {
  const saved = await readFallbackImage(id);
  if (!saved) {
    return error;
  }
  return new Response(saved.data, {
    status: 200,
    headers: { 'Content-Type': saved.contentType, 'X-Content-Type-Options': 'nosniff', ...cacheHeaders(3600, 3600), [FALLBACK_HEADER]: 'true' }
  });
}

async function latestPosts(token: string): Promise<Response> {
  const response = await graphRequest(
    `/me/media?fields=id,caption,media_type,media_url,thumbnail_url,permalink,timestamp&limit=${FETCH_COUNT}`,
    token
  );
  if (!response.ok) {
    console.error(`Instagram media request failed with status ${response.status}: ${await graphErrorReason(response)}`);
    return fallbackPosts();
  }

  const { data = [] } = await response.json() as { data?: InstagramMedia[] };
  const posts: Post[] = data
    // Photos and carousels only: reels (media type VIDEO) are left out
    .filter(media => media.media_type !== 'VIDEO' && pictureUrl(media))
    .slice(0, POST_COUNT)
    .map(media => ({
      id: media.id,
      permalink: media.permalink,
      caption: shortCaption(media.caption),
      mediaType: media.media_type,
      timestamp: media.timestamp,
      image: `/.netlify/functions/instagram?image=${media.id}`
    }));

  await saveFallbackPosts(posts);
  return jsonResponse({ posts }, 200, cacheHeaders(300, 900));
}

async function postImage(token: string, id: string): Promise<Response> {
  if (!/^\d{1,30}$/.test(id)) {
    return jsonResponse({ error: 'Invalid image id' }, 400);
  }

  const mediaResponse = await graphRequest(`/${id}?fields=media_type,media_url,thumbnail_url`, token);
  if (!mediaResponse.ok) {
    // Unknown id, deleted post or media of another account, or a token Instagram no longer accepts
    console.warn(`Instagram image ${id} not available (status ${mediaResponse.status}): ${await graphErrorReason(mediaResponse)}`);
    return fallbackImage(id, jsonResponse({ error: 'Image not found' }, 404));
  }
  const source = pictureUrl(await mediaResponse.json() as InstagramMedia);
  if (!source || !source.startsWith('https://')) {
    return jsonResponse({ error: 'Image not found' }, 404);
  }

  const image = await fetch(source);
  const contentType = image.headers.get('content-type') ?? '';
  // Never serve anything but raster images from this origin (an SVG could run script)
  if (!image.ok || !RASTER_IMAGE.test(contentType)) {
    console.error(`Instagram image download failed with status ${image.status} (${contentType || 'no content type'})`);
    return fallbackImage(id, jsonResponse({ error: 'Instagram request failed' }, 502));
  }

  const data = await image.arrayBuffer();
  await saveFallbackImage(id, data, contentType);
  return new Response(data, {
    status: 200,
    headers: { 'Content-Type': contentType, 'X-Content-Type-Options': 'nosniff', ...cacheHeaders(86400, 604800) }
  });
}

export default async (req: Request): Promise<Response> => {
  if (req.method !== 'GET') {
    return jsonResponse({ error: 'Method not allowed' }, 405, { 'Allow': 'GET' });
  }

  const current = await getCurrentToken();
  if (!current) {
    console.error('INSTAGRAM_ACCESS_TOKEN must be set');
    return jsonResponse({ error: 'Instagram is not configured' }, 503);
  }

  const imageId = new URL(req.url).searchParams.get('image');
  try {
    return imageId === null ? await latestPosts(current.token) : await postImage(current.token, imageId);
  } catch (error) {
    // Instagram unreachable or an unexpected answer
    console.error('Instagram proxy error:', error);
    const failed = jsonResponse({ error: 'Instagram request failed' }, 502);
    if (imageId === null) {
      return fallbackPosts();
    }
    return /^\d{1,30}$/.test(imageId) ? fallbackImage(imageId, failed) : failed;
  }
};
