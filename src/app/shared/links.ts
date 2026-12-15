import { environment } from '../../environments/environment';

/** External profiles of the podcast */
export const LINKS = {
  spotify: `https://open.spotify.com/show/${environment.spotify.showId}`,
  applePodcasts: 'https://podcasts.apple.com/us/podcast/schnittstellenpass-zwischen-profi-und-amateur/id1561845736',
  youtube: 'https://www.youtube.com/@schnittstellenpass1105',
  instagram: 'https://www.instagram.com/schnittstellenpass/',
  // Shop on Shopify (first product: the football journal NEXT WIN); own subdomain, connected in Shopify by a CNAME to shops.myshopify.com (the CMS can override it)
  shop: 'https://shop.schnittstellenpass.de',
  // Feed of the podcast host (Spotify for Creators), read by Apple Podcasts and other apps
  rssFeed: 'https://anchor.fm/s/fead9f68/podcast/rss'
} as const;
