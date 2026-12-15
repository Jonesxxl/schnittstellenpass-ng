import { Service, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable, catchError, map, of, shareReplay } from 'rxjs';
import { ContentService, ShopContent } from './content.service';

export interface ShopVariant {
  // Numeric Shopify variant id
  id: string;
  // Size or colour; '' for a product without options
  title: string;
  price: { amount: string; currencyCode: string };
  available: boolean;
  // Shopify's cart permalink (https://<shop>/cart/<id>:1); the browser only contacts Shopify once it is followed
  cartUrl: string;
}

export interface ShopProduct {
  handle: string;
  title: string;
  // Product page in the shop
  url: string;
  // Same-origin URL: pictures are served through the function, not by Shopify's CDN
  image: { src: string; alt: string; width: number | null; height: number | null } | null;
  available: boolean;
  // Name of the choice between the variants, e.g. "Größe" or "Ausgabe"; '' with a single variant
  optionName?: string;
  variants: ShopVariant[];
}

@Service()
export class ShopService {
  private readonly http = inject(HttpClient);
  private readonly contentService = inject(ContentService);

  // Netlify function (netlify/functions/shopify.mts) that reads the products from Shopify
  private readonly productsUrl = '/.netlify/functions/shopify';

  // Shared by the shop section and the navigation: one request each per page view
  private content$?: Observable<ShopContent>;
  private products$?: Observable<ShopProduct[]>;

  /** Texts and switch of the section from the CMS (public/content/shop.json) */
  getContent(): Observable<ShopContent> {
    this.content$ ??= this.contentService.getShopContent().pipe(shareReplay({ bufferSize: 1, refCount: false }));
    return this.content$;
  }

  /**
   * Products of the shop's collection; empty if the shop cannot be loaded,
   * in which case the section and its navigation entry stay hidden
   */
  getProducts(): Observable<ShopProduct[]> {
    this.products$ ??= this.http.get<{ products?: unknown }>(this.productsUrl).pipe(
      map(response => (Array.isArray(response.products) ? response.products as ShopProduct[] : [])
        .filter(product => product.variants?.length > 0)),
      catchError(error => {
        console.error('Failed to fetch shop products:', error);
        return of([]);
      }),
      shareReplay({ bufferSize: 1, refCount: false })
    );
    return this.products$;
  }
}

/** Price as shown in Germany, e.g. "29,00 €" */
export function formatPrice(price: ShopVariant['price']): string {
  const amount = Number(price.amount);
  if (!Number.isFinite(amount)) {
    return '';
  }
  try {
    return new Intl.NumberFormat('de-DE', { style: 'currency', currency: price.currencyCode }).format(amount);
  } catch {
    // Unknown currency code
    return `${amount.toFixed(2).replace('.', ',')} ${price.currencyCode}`;
  }
}
