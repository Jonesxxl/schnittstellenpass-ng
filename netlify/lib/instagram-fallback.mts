/**
 * Last good Instagram feed, kept in Netlify Blobs (store "instagram").
 *
 * When Instagram rejects the token or cannot be reached, the instagram function
 * serves these posts and images instead of an error, so the tiles keep showing
 * the latest known posts. Such an answer is marked with the header
 * X-Instagram-Fallback, which the daily feed check (scripts/check-feeds.mjs)
 * reports as a failure: the outage is still noticed.
 *
 * Images are saved when the function serves them, which the tiles request right
 * after the post list. Only images of the saved posts are kept.
 */
import { getStore } from '@netlify/blobs';

const STORE_NAME = 'instagram';
const POSTS_KEY = 'fallback/posts';
const IMAGE_PREFIX = 'fallback/image/';

export const FALLBACK_HEADER = 'X-Instagram-Fallback';

export interface FallbackPost {
  id: string;
}

interface SavedImage {
  data: ArrayBuffer;
  contentType: string;
}

function store() {
  return getStore(STORE_NAME);
}

/**
 * The saved posts, or null if none have been saved yet or the store is unavailable
 */
export async function readFallbackPosts<T extends FallbackPost>(): Promise<T[] | null> {
  try {
    const value = await store().get(POSTS_KEY, { type: 'json' }) as { posts?: unknown } | null;
    return Array.isArray(value?.posts) && value.posts.length ? value.posts as T[] : null;
  } catch (error) {
    console.error('Reading the saved Instagram posts failed:', error);
    return null;
  }
}

/**
 * Saves the posts if they changed and removes images of posts that are no longer among them
 */
export async function saveFallbackPosts(posts: FallbackPost[]): Promise<void> {
  if (!posts.length) {
    return;
  }
  try {
    const current = await readFallbackPosts();
    if (JSON.stringify(current) === JSON.stringify(posts)) {
      return;
    }
    await store().setJSON(POSTS_KEY, { posts, savedAt: new Date().toISOString() });

    const keep = new Set(posts.map(post => `${IMAGE_PREFIX}${post.id}`));
    const { blobs } = await store().list({ prefix: IMAGE_PREFIX });
    await Promise.all(blobs.filter(blob => !keep.has(blob.key)).map(blob => store().delete(blob.key)));
  } catch (error) {
    console.error('Saving the Instagram posts failed:', error);
  }
}

export async function readFallbackImage(id: string): Promise<SavedImage | null> {
  try {
    const result = await store().getWithMetadata(`${IMAGE_PREFIX}${id}`, { type: 'arrayBuffer' });
    const contentType = result?.metadata['contentType'];
    return result && typeof contentType === 'string' ? { data: result.data, contentType } : null;
  } catch (error) {
    console.error(`Reading the saved Instagram image ${id} failed:`, error);
    return null;
  }
}

/**
 * Saves the image of a post if that post is among the saved posts
 */
export async function saveFallbackImage(id: string, data: ArrayBuffer, contentType: string): Promise<void> {
  try {
    const posts = await readFallbackPosts();
    if (posts?.some(post => post.id === id)) {
      await store().set(`${IMAGE_PREFIX}${id}`, data, { metadata: { contentType } });
    }
  } catch (error) {
    console.error(`Saving the Instagram image ${id} failed:`, error);
  }
}
