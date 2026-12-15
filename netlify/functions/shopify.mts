/**
 * Product preview for the "Shop" section: the products of one Shopify collection.
 *
 *   GET /.netlify/functions/shopify                        -> { products: [...] }
 *   GET /.netlify/functions/shopify?image=<handle>&v=<id>  -> picture of one product
 *
 * The browser never talks to Shopify before a visitor clicks "Kaufen": product
 * data and pictures come from this function, the purchase itself is a plain
 * link to Shopify's cart permalink (https://<shop>/cart/<variant id>:1).
 * Pictures are looked up by product handle, so the function cannot be used to
 * fetch arbitrary files from Shopify's CDN; v only changes the URL when the
 * picture changes, so caches never show an old one.
 *
 * Product data is read at request time (cached by Netlify's CDN for a few
 * minutes), so a change in Shopify needs no new build of the site.
 *
 * Environment variables (scope must include Functions):
 *   SHOPIFY_STORE_DOMAIN       e.g. schnittstellenpass.myshopify.com
 *   SHOPIFY_COLLECTION_HANDLE  handle of the collection shown on the site
 *   SHOPIFY_STOREFRONT_TOKEN   optional public token of the Headless channel;
 *                              without it the Storefront API is used tokenless
 */

export const API_VERSION = '2026-10';
// Products shown on the site; the section is laid out for one to six
export const PRODUCT_COUNT = 6;
// Variants (e.g. sizes or editions) per product; more would not fit the selection
const VARIANT_COUNT = 30;
// Width of the product pictures; the cards are at most about 600 px wide
const IMAGE_WIDTH = 900;
const RASTER_IMAGE = /^image\/(jpeg|png|webp|gif|avif)\b/;
const STORE_DOMAIN = /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/;
const HANDLE = /^[a-z0-9][a-z0-9-]{0,254}$/;

export interface ShopVariant {
  id: string;
  title: string;
  price: { amount: string; currencyCode: string };
  available: boolean;
  cartUrl: string;
}

export interface ShopProduct {
  handle: string;
  title: string;
  url: string;
  image: { src: string; alt: string; width: number | null; height: number | null } | null;
  available: boolean;
  // Name of the choice between the variants, e.g. "Größe" or "Ausgabe"; '' with a single variant
  optionName: string;
  variants: ShopVariant[];
}

interface StorefrontImage {
  id: string;
  url: string;
  altText: string | null;
  width: number | null;
  height: number | null;
}

interface StorefrontProduct {
  handle: string;
  title: string;
  onlineStoreUrl: string | null;
  availableForSale: boolean;
  featuredImage: StorefrontImage | null;
  options: { name: string }[];
  variants: {
    nodes: {
      id: string;
      title: string;
      availableForSale: boolean;
      price: { amount: string; currencyCode: string };
    }[];
  };
}

interface GraphQLResponse<T> {
  data?: T;
  errors?: { message: string }[];
}

// Prices and texts for buyers in Germany
const PRODUCTS_QUERY = `
  query Products($collection: String!, $count: Int!, $variants: Int!) @inContext(country: DE, language: DE) {
    shop { primaryDomain { url } }
    collection(handle: $collection) {
      products(first: $count, sortKey: COLLECTION_DEFAULT) {
        nodes {
          handle
          title
          onlineStoreUrl
          availableForSale
          featuredImage { id url altText width height }
          options(first: 3) { name }
          variants(first: $variants) {
            nodes { id title availableForSale price { amount currencyCode } }
          }
        }
      }
    }
  }
`;

const IMAGE_QUERY = `
  query ProductImage($handle: String!, $width: Int!) {
    product(handle: $handle) {
      featuredImage { url(transform: { maxWidth: $width }) }
    }
  }
`;

interface ShopConfig {
  domain: string;
  collection: string;
  token?: string;
}

function readConfig(): ShopConfig | null {
  const domain = process.env['SHOPIFY_STORE_DOMAIN']?.trim().toLowerCase();
  const collection = process.env['SHOPIFY_COLLECTION_HANDLE']?.trim();
  if (!domain || !STORE_DOMAIN.test(domain) || !collection) {
    return null;
  }
  return { domain, collection, token: process.env['SHOPIFY_STOREFRONT_TOKEN']?.trim() || undefined };
}

function jsonResponse(body: unknown, status: number, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers }
  });
}

/**
 * Browser and Netlify CDN caching, so page views do not each call Shopify
 */
function cacheHeaders(browserSeconds: number, cdnSeconds: number): Record<string, string> {
  return {
    'Cache-Control': `public, max-age=${browserSeconds}`,
    'Netlify-CDN-Cache-Control': `public, durable, s-maxage=${cdnSeconds}, stale-while-revalidate=86400`
  };
}

async function storefront<T>(config: ShopConfig, query: string, variables: Record<string, unknown>): Promise<T> {
  const response = await fetch(`https://${config.domain}/api/${API_VERSION}/graphql.json`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(config.token ? { 'X-Shopify-Storefront-Access-Token': config.token } : {})
    },
    body: JSON.stringify({ query, variables })
  });
  if (!response.ok) {
    throw new Error(`Shopify request failed with status ${response.status}`);
  }
  const result = await response.json() as GraphQLResponse<T>;
  if (result.errors?.length || !result.data) {
    throw new Error(`Shopify request failed: ${result.errors?.map(error => error.message).join('; ') ?? 'no data'}`);
  }
  return result.data;
}

/** Numeric id of a Shopify global id such as gid://shopify/ProductVariant/123 */
function numericId(gid: string): string | null {
  return /\/(\d{1,20})$/.exec(gid)?.[1] ?? null;
}

/** Shop address without trailing slash; only https addresses are used for links */
function shopOrigin(url: string | undefined, fallbackDomain: string): string {
  try {
    const parsed = new URL(url ?? '');
    if (parsed.protocol === 'https:') {
      return parsed.origin;
    }
  } catch {
    // Fall back to the myshopify.com address, which always works
  }
  return `https://${fallbackDomain}`;
}

export function toProducts(nodes: StorefrontProduct[], origin: string): ShopProduct[] {
  return nodes.slice(0, PRODUCT_COUNT).flatMap(product => {
    if (!HANDLE.test(product.handle)) {
      return [];
    }
    const variants = product.variants.nodes.flatMap(variant => {
      const id = numericId(variant.id);
      return id
        ? [{
          id,
          // A product without options has a single variant called "Default Title"
          title: variant.title === 'Default Title' ? '' : variant.title,
          price: { amount: variant.price.amount, currencyCode: variant.price.currencyCode },
          available: variant.availableForSale,
          cartUrl: `${origin}/cart/${id}:1`
        }]
        : [];
    });
    if (variants.length === 0) {
      return [];
    }
    const image = product.featuredImage;
    const imageVersion = image ? numericId(image.id) : null;
    return [{
      handle: product.handle,
      title: product.title,
      url: product.onlineStoreUrl?.startsWith('https://') ? product.onlineStoreUrl : `${origin}/products/${product.handle}`,
      image: image && imageVersion
        ? {
          src: `/.netlify/functions/shopify?image=${product.handle}&v=${imageVersion}`,
          alt: image.altText?.trim() || product.title,
          width: image.width,
          height: image.height
        }
        : null,
      available: product.availableForSale && variants.some(variant => variant.available),
      optionName: variants.length > 1 ? (product.options ?? []).map(option => option.name).join(' / ') : '',
      variants
    }];
  });
}

async function productList(config: ShopConfig): Promise<Response> {
  const data = await storefront<{
    shop: { primaryDomain: { url: string } | null } | null;
    collection: { products: { nodes: StorefrontProduct[] } } | null;
  }>(config, PRODUCTS_QUERY, { collection: config.collection, count: PRODUCT_COUNT, variants: VARIANT_COUNT });

  if (!data.collection) {
    // Wrong handle or collection not published to the sales channel: the site hides the section
    console.warn(`Shopify collection "${config.collection}" not found or not published to the sales channel`);
  }
  const origin = shopOrigin(data.shop?.primaryDomain?.url, config.domain);
  const products = toProducts(data.collection?.products.nodes ?? [], origin);
  return jsonResponse({ products }, 200, cacheHeaders(300, 900));
}

async function productImage(config: ShopConfig, handle: string): Promise<Response> {
  if (!HANDLE.test(handle)) {
    return jsonResponse({ error: 'Invalid image id' }, 400);
  }
  const data = await storefront<{ product: { featuredImage: { url: string } | null } | null }>(
    config, IMAGE_QUERY, { handle, width: IMAGE_WIDTH }
  );
  const source = data.product?.featuredImage?.url;
  if (!source?.startsWith('https://')) {
    return jsonResponse({ error: 'Image not found' }, 404);
  }

  const image = await fetch(source);
  const contentType = image.headers.get('content-type') ?? '';
  // Never serve anything but raster images from this origin (an SVG could run script)
  if (!image.ok || !RASTER_IMAGE.test(contentType)) {
    console.error(`Shopify image download failed with status ${image.status} (${contentType || 'no content type'})`);
    return jsonResponse({ error: 'Shopify request failed' }, 502);
  }
  return new Response(image.body, {
    status: 200,
    headers: { 'Content-Type': contentType, 'X-Content-Type-Options': 'nosniff', ...cacheHeaders(86400, 604800) }
  });
}

export default async (req: Request): Promise<Response> => {
  if (req.method !== 'GET') {
    return jsonResponse({ error: 'Method not allowed' }, 405, { 'Allow': 'GET' });
  }

  const config = readConfig();
  if (!config) {
    console.error('SHOPIFY_STORE_DOMAIN (….myshopify.com) and SHOPIFY_COLLECTION_HANDLE must be set');
    return jsonResponse({ error: 'Shopify is not configured' }, 503);
  }

  try {
    const handle = new URL(req.url).searchParams.get('image');
    return handle === null ? await productList(config) : await productImage(config, handle);
  } catch (error) {
    console.error('Shopify proxy error:', error);
    return jsonResponse({ error: 'Shopify request failed' }, 502);
  }
};
