/**
 * Unit tests of the Shopify function with a stubbed Storefront API.
 * Run with: npm run test:functions (Node's test runner, no build needed)
 */
import { afterEach, beforeEach, describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';
import shopify, { API_VERSION, PRODUCT_COUNT } from '../functions/shopify.mts';

const STORE = 'schnittstellenpass-test.myshopify.com';

function product(handle: string, overrides: Record<string, unknown> = {}) {
  return {
    handle,
    title: `Produkt ${handle}`,
    onlineStoreUrl: `https://shop.example.de/products/${handle}`,
    availableForSale: true,
    featuredImage: { id: 'gid://shopify/ProductImage/4711', url: 'https://cdn.shopify.com/s/files/1/0001/files/shirt.jpg', altText: 'Shirt von vorne', width: 1200, height: 1500 },
    options: [{ name: 'Größe' }],
    variants: {
      nodes: [
        { id: 'gid://shopify/ProductVariant/101', title: 'S', availableForSale: false, price: { amount: '29.0', currencyCode: 'EUR' } },
        { id: 'gid://shopify/ProductVariant/102', title: 'M', availableForSale: true, price: { amount: '29.0', currencyCode: 'EUR' } }
      ]
    },
    ...overrides
  };
}

function graphql(data: unknown, status = 200): Response {
  return new Response(JSON.stringify({ data }), { status, headers: { 'Content-Type': 'application/json' } });
}

/** Replaces fetch; returns the recorded requests */
function stubFetch(answer: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; init?: RequestInit }[] = [];
  mock.method(globalThis, 'fetch', async (input: string | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return answer(String(input), init);
  });
  return calls;
}

const request = (query = '', method = 'GET') => new Request(`https://schnittstellenpass.de/.netlify/functions/shopify${query}`, { method });

describe('Shopify-Function', () => {
  beforeEach(() => {
    process.env['SHOPIFY_STORE_DOMAIN'] = STORE;
    process.env['SHOPIFY_COLLECTION_HANDLE'] = 'merch';
    delete process.env['SHOPIFY_STOREFRONT_TOKEN'];
    mock.method(console, 'error', () => undefined);
    mock.method(console, 'warn', () => undefined);
  });

  afterEach(() => mock.restoreAll());

  it('liefert die Produkte der Collection mit Warenkorb-Links und eigenen Bild-URLs', async () => {
    const calls = stubFetch(() => graphql({
      shop: { primaryDomain: { url: 'https://shop.example.de' } },
      collection: { products: { nodes: [product('trikot')] } }
    }));

    const response = await shopify(request());
    assert.equal(response.status, 200);
    assert.match(response.headers.get('Cache-Control') ?? '', /max-age=300/);
    assert.match(response.headers.get('Netlify-CDN-Cache-Control') ?? '', /s-maxage=900/);

    const { products } = await response.json();
    assert.deepEqual(products, [{
      handle: 'trikot',
      title: 'Produkt trikot',
      url: 'https://shop.example.de/products/trikot',
      image: { src: '/.netlify/functions/shopify?image=trikot&v=4711', alt: 'Shirt von vorne', width: 1200, height: 1500 },
      available: true,
      optionName: 'Größe',
      variants: [
        { id: '101', title: 'S', price: { amount: '29.0', currencyCode: 'EUR' }, available: false, cartUrl: 'https://shop.example.de/cart/101:1' },
        { id: '102', title: 'M', price: { amount: '29.0', currencyCode: 'EUR' }, available: true, cartUrl: 'https://shop.example.de/cart/102:1' }
      ]
    }]);

    // Tokenless Storefront API of the configured store, current version
    assert.equal(calls[0].url, `https://${STORE}/api/${API_VERSION}/graphql.json`);
    assert.equal(calls[0].init?.method, 'POST');
    assert.equal(new Headers(calls[0].init?.headers).has('X-Shopify-Storefront-Access-Token'), false);
    const body = JSON.parse(String(calls[0].init?.body));
    assert.deepEqual(body.variables, { collection: 'merch', count: PRODUCT_COUNT, variants: 30 });
  });

  it('schickt den öffentlichen Token mit, wenn er gesetzt ist', async () => {
    process.env['SHOPIFY_STOREFRONT_TOKEN'] = 'public-token';
    const calls = stubFetch(() => graphql({ shop: null, collection: { products: { nodes: [] } } }));
    await shopify(request());
    assert.equal(new Headers(calls[0].init?.headers).get('X-Shopify-Storefront-Access-Token'), 'public-token');
  });

  it('nennt Produkte ohne Optionen ohne Variantennamen und fällt auf die myshopify-Adresse zurück', async () => {
    stubFetch(() => graphql({
      shop: { primaryDomain: null },
      collection: { products: { nodes: [product('schal', {
        onlineStoreUrl: null,
        featuredImage: null,
        variants: { nodes: [{ id: 'gid://shopify/ProductVariant/7', title: 'Default Title', availableForSale: true, price: { amount: '19.5', currencyCode: 'EUR' } }] }
      })] } }
    }));
    const { products } = await (await shopify(request())).json();
    assert.equal(products[0].url, `https://${STORE}/products/schal`);
    assert.equal(products[0].image, null);
    assert.equal(products[0].variants[0].title, '');
    assert.equal(products[0].optionName, '');
    assert.equal(products[0].variants[0].cartUrl, `https://${STORE}/cart/7:1`);
  });

  it('markiert Produkte ohne verfügbare Variante als ausverkauft', async () => {
    stubFetch(() => graphql({
      shop: null,
      collection: { products: { nodes: [product('muetze', {
        availableForSale: false,
        variants: { nodes: [{ id: 'gid://shopify/ProductVariant/9', title: 'Default Title', availableForSale: false, price: { amount: '15.0', currencyCode: 'EUR' } }] }
      })] } }
    }));
    const { products } = await (await shopify(request())).json();
    assert.equal(products[0].available, false);
  });

  it('zeigt höchstens sechs Produkte', async () => {
    const nodes = Array.from({ length: 9 }, (_, i) => product(`produkt-${i}`));
    stubFetch(() => graphql({ shop: null, collection: { products: { nodes } } }));
    const { products } = await (await shopify(request())).json();
    assert.equal(products.length, PRODUCT_COUNT);
  });

  it('liefert eine leere Liste, wenn die Collection fehlt', async () => {
    stubFetch(() => graphql({ shop: null, collection: null }));
    const response = await shopify(request());
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { products: [] });
  });

  it('antwortet mit 502, wenn Shopify einen Fehler meldet', async () => {
    stubFetch(() => new Response(JSON.stringify({ errors: [{ message: 'Throttled' }] }), { status: 200 }));
    const response = await shopify(request());
    assert.equal(response.status, 502);
    assert.deepEqual(await response.json(), { error: 'Shopify request failed' });
  });

  it('antwortet mit 502, wenn Shopify nicht erreichbar ist', async () => {
    stubFetch(() => { throw new TypeError('fetch failed'); });
    assert.equal((await shopify(request())).status, 502);
  });

  it('antwortet mit 503 ohne Konfiguration', async () => {
    delete process.env['SHOPIFY_COLLECTION_HANDLE'];
    const calls = stubFetch(() => graphql({}));
    assert.equal((await shopify(request())).status, 503);
    assert.equal(calls.length, 0);
  });

  it('akzeptiert nur eine myshopify.com-Adresse als Shop', async () => {
    process.env['SHOPIFY_STORE_DOMAIN'] = 'evil.example.com/x?';
    stubFetch(() => graphql({}));
    assert.equal((await shopify(request())).status, 503);
  });

  it('nimmt nur GET an', async () => {
    const response = await shopify(request('', 'POST'));
    assert.equal(response.status, 405);
    assert.equal(response.headers.get('Allow'), 'GET');
  });

  describe('Produktbilder', () => {
    it('liefert das Bild des Produkts aus', async () => {
      const calls = stubFetch(url => url.endsWith('graphql.json')
        ? graphql({ product: { featuredImage: { url: 'https://cdn.shopify.com/s/files/1/0001/files/shirt.jpg?width=900' } } })
        : new Response(new Uint8Array([1, 2, 3]), { headers: { 'Content-Type': 'image/jpeg' } }));

      const response = await shopify(request('?image=trikot&v=4711'));
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('Content-Type'), 'image/jpeg');
      assert.equal(response.headers.get('X-Content-Type-Options'), 'nosniff');
      assert.match(response.headers.get('Cache-Control') ?? '', /max-age=86400/);
      assert.deepEqual(new Uint8Array(await response.arrayBuffer()), new Uint8Array([1, 2, 3]));
      assert.deepEqual(JSON.parse(String(calls[0].init?.body)).variables, { handle: 'trikot', width: 900 });
      assert.equal(calls[1].url, 'https://cdn.shopify.com/s/files/1/0001/files/shirt.jpg?width=900');
    });

    it('lehnt ungültige Handles ab, ohne Shopify zu fragen', async () => {
      const calls = stubFetch(() => graphql({}));
      for (const handle of ['../admin', 'https://evil.example', 'A B', '']) {
        const response = await shopify(request(`?image=${encodeURIComponent(handle)}`));
        assert.equal(response.status, 400, handle);
      }
      assert.equal(calls.length, 0);
    });

    it('antwortet mit 404 für unbekannte Produkte', async () => {
      stubFetch(() => graphql({ product: null }));
      assert.equal((await shopify(request('?image=gibt-es-nicht'))).status, 404);
    });

    it('liefert nichts aus, was kein Rasterbild ist', async () => {
      stubFetch(url => url.endsWith('graphql.json')
        ? graphql({ product: { featuredImage: { url: 'https://cdn.shopify.com/s/files/1/0001/files/logo.svg' } } })
        : new Response('<svg/>', { headers: { 'Content-Type': 'image/svg+xml' } }));
      assert.equal((await shopify(request('?image=trikot'))).status, 502);
    });
  });
});
