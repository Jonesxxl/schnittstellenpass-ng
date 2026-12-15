import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ShopProduct, ShopService, formatPrice } from './shop.service';

describe('ShopService', () => {
  let service: ShopService;
  let httpMock: HttpTestingController;

  const product: ShopProduct = {
    handle: 'next-win',
    title: 'NEXT WIN – Das Fußballjournal',
    url: 'https://shop.example.de/products/next-win',
    image: { src: '/.netlify/functions/shopify?image=next-win&v=1', alt: 'Cover von NEXT WIN', width: 800, height: 800 },
    available: true,
    variants: [{ id: '1', title: '', price: { amount: '29.0', currencyCode: 'EUR' }, available: true, cartUrl: 'https://shop.example.de/cart/1:1' }]
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()]
    });
    service = TestBed.inject(ShopService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  // Fails if any unexpected request was made, e.g. directly to Shopify
  afterEach(() => httpMock.verify());

  it('should load the products through the Netlify function only once per page view', () => {
    const results: ShopProduct[][] = [];
    service.getProducts().subscribe(products => results.push(products));
    service.getProducts().subscribe(products => results.push(products));

    const req = httpMock.expectOne('/.netlify/functions/shopify');
    expect(req.request.method).toBe('GET');
    req.flush({ products: [product] });

    expect(results).toEqual([[product], [product]]);
  });

  it('should drop products without variants, which cannot be bought', () => {
    let result: ShopProduct[] | undefined;
    service.getProducts().subscribe(products => result = products);
    httpMock.expectOne('/.netlify/functions/shopify').flush({ products: [product, { ...product, handle: 'leer', variants: [] }] });
    expect(result).toEqual([product]);
  });

  it('should resolve to no products when the function fails', () => {
    const consoleError = spyOn(console, 'error');
    let result: ShopProduct[] | undefined;
    service.getProducts().subscribe(products => result = products);

    httpMock.expectOne('/.netlify/functions/shopify')
      .flush({ error: 'Shopify is not configured' }, { status: 503, statusText: 'Service Unavailable' });

    expect(result).toEqual([]);
    expect(consoleError).toHaveBeenCalled();
  });

  it('should resolve to no products for an unexpected answer', () => {
    let result: ShopProduct[] | undefined;
    service.getProducts().subscribe(products => result = products);
    httpMock.expectOne('/.netlify/functions/shopify').flush({ error: 'oops' });
    expect(result).toEqual([]);
  });

  it('should read the section texts from the CMS once', () => {
    let enabled: boolean | undefined;
    service.getContent().subscribe(content => enabled = content.enabled);
    service.getContent().subscribe();
    httpMock.expectOne('/content/shop.json').flush({ enabled: true });
    expect(enabled).toBeTrue();
  });

  it('should format prices the German way', () => {
    // Intl separates amount and sign with a non-breaking space
    expect(formatPrice({ amount: '29.0', currencyCode: 'EUR' }).replace(/\s/g, ' ')).toBe('29,00 €');
    expect(formatPrice({ amount: '1234.5', currencyCode: 'EUR' }).replace(/\s/g, ' ')).toBe('1.234,50 €');
    expect(formatPrice({ amount: 'abc', currencyCode: 'EUR' })).toBe('');
  });
});
