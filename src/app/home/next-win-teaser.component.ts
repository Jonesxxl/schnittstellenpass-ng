import { ChangeDetectionStrategy, Component, PLATFORM_ID, computed, inject } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { rxResource } from '@angular/core/rxjs-interop';
import { RevealDirective } from '../shared/reveal.directive';
import { LINKS } from '../shared/links';
import { ShopService, formatPrice } from '../services/shop.service';

/** Shopify product page of the journal; the shop handles cart and checkout. */
export const NEXT_WIN_SHOP_URL = LINKS.nextWin;
const NEXT_WIN_HANDLE = NEXT_WIN_SHOP_URL.split('/products/')[1];

interface Offer {
  // Price as shown in Germany; "ab …" if the variants differ
  price: string;
  available: boolean;
  // Straight to Shopify's cart with the journal; null if a variant must be chosen in the shop
  cartUrl: string | null;
  productUrl: string;
}

/**
 * NEXT WIN, Agy's football journal for kids, on the home page: a compact product
 * recommendation in NEXT WIN's own colours and type. All styles stay inside this
 * component, so the podcast design around it is untouched.
 */
@Component({
  selector: 'app-next-win-teaser',
  imports: [RevealDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section id="next-win" class="nw" aria-labelledby="next-win-title">
      <!-- Faint centre circle and halfway line: a quiet nod to the pitch -->
      <div class="nw-pitch" aria-hidden="true"></div>
      <div class="nw-inner">
        <div class="nw-head" appReveal>
          <img class="nw-logo" src="assets/next-win/logo-quer.svg" alt="NEXT WIN" width="10274" height="1490" />
          <h2 id="next-win-title" class="nw-title">Finde deinen WIN. Jeden&nbsp;Tag.</h2>
        </div>

        <figure class="nw-media" appReveal>
          <picture>
            <source type="image/webp" srcset="assets/next-win/journal-sticker-720.webp 720w, assets/next-win/journal-sticker-1200.webp 1200w" sizes="(min-width: 900px) 560px, 92vw" />
            <img
              class="nw-photo"
              src="assets/next-win/journal-sticker-720.webp"
              alt="Das NEXT WIN Fußballjournal aufgeschlagen, daneben Sticker wie „Guter Pass“, „Fair geblieben“ und „Mut gemacht“"
              width="1200"
              height="901"
              loading="lazy"
              decoding="async"
            />
          </picture>
        </figure>

        <div class="nw-body" appReveal>
          <p class="nw-lead">Was bleibt nach dem Abpfiff?</p>
          <p class="nw-text">Manchmal ist es das gemeinsame Jubeln, ein gelungenes Zusammenspiel oder das Lachen in der Kabine.</p>
          <p class="nw-text">
            NEXT WIN ist ein Fußballjournal für Kinder und Jugendliche, das ihnen dabei hilft, selbst zu entdecken, welche Momente für sie besonders sind. Unabhängig vom Ergebnis.
          </p>

          <p class="nw-method">
            <span class="nw-discover">Entdecken.</span>
            <span class="nw-understand">Verstehen.</span>
            <span class="nw-celebrate">Feiern.</span>
          </p>
          <p class="nw-claim">Was für dich ein Erfolg ist, entscheidest du.</p>

          <!-- Price and "Kaufen" from Shopify (netlify/functions/shopify.mts), in the browser only; until then
               and whenever the shop cannot be reached, the button leads to the product page -->
          <div class="nw-action">
            @if (offer(); as offer) {
              <p class="nw-price">
                {{ offer.price }}
                @if (!offer.available) {
                  <span class="nw-soldout">Gerade ausverkauft</span>
                }
              </p>
              @if (offer.cartUrl) {
                <a class="nw-button" [href]="offer.cartUrl" target="_blank" rel="noopener">Jetzt kaufen<span class="sr-only"> – NEXT WIN Fußballjournal</span> <span aria-hidden="true">→</span></a>
              } @else {
                <a class="nw-button" [href]="offer.productUrl" target="_blank" rel="noopener">NEXT WIN entdecken <span aria-hidden="true">→</span></a>
              }
            } @else {
              <a class="nw-button" [href]="shopUrl" target="_blank" rel="noopener">NEXT WIN entdecken <span aria-hidden="true">→</span></a>
            }
            <p class="nw-facts">9 Wochen <span aria-hidden="true">|</span> 60 Sticker <span aria-hidden="true">|</span> Inklusive Armband</p>
          </div>
          @if (offer()?.cartUrl) {
            <a class="nw-more" [href]="offer()!.productUrl" target="_blank" rel="noopener">Mehr zum Journal im Shop</a>
          }
        </div>
      </div>
    </section>
  `,
  styles: `
    :host {
      --nw-navy: #0c2039;
      --nw-cream: #f8f6ed;
      --nw-green: #147451;
      --nw-orange: #a74c16;
      --nw-blue: #245eaa;
      --nw-hover: #173c60;
      display: block;
      border-bottom: 2px solid #16261b; /* the site's section rule, so the block sits in the page rhythm */
    }

    .nw {
      position: relative;
      overflow: hidden;
      background-color: var(--nw-cream);
      /* Fine paper grain, no gradient: a tiny noise tile at low opacity */
      background-image: url('/assets/next-win/paper.svg');
      color: var(--nw-navy);
      font-family: 'Inter', 'Open Sans', Arial, sans-serif;
    }

    .nw-pitch {
      display: none;
      position: absolute;
      bottom: -120px;
      right: -120px;
      width: 300px;
      aspect-ratio: 1;
      border: 2px solid rgb(12 32 57 / 0.07);
      border-radius: 50%;
      pointer-events: none;
    }

    .nw-inner {
      position: relative;
      box-sizing: content-box;
      max-width: 1120px;
      margin: 0 auto;
      padding: 32px 20px 36px;
      display: grid;
      grid-template-areas: 'head' 'media' 'body';
      gap: 20px;
    }

    .nw-head { grid-area: head; display: flex; flex-direction: column; gap: 18px; }
    .nw-media { grid-area: media; margin: 0; }
    .nw-body { grid-area: body; }

    .nw-logo { display: block; width: 150px; height: auto; }

    .nw-title {
      margin: 0;
      font-size: clamp(26px, 7.4vw, 32px);
      font-weight: 700;
      line-height: 1.12;
      letter-spacing: -0.015em;
      text-wrap: balance;
    }

    .nw-photo {
      display: block;
      width: 100%;
      height: auto;
      border-radius: 14px;
      box-shadow: 0 1px 2px rgb(12 32 57 / 0.08), 0 14px 32px -12px rgb(12 32 57 / 0.32);
    }

    .nw-lead { margin: 0 0 6px; font-size: 17px; font-weight: 700; line-height: 1.45; }
    .nw-text { margin: 0 0 8px; font-size: 16px; line-height: 1.55; text-wrap: pretty; }

    .nw-method {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 14px;
      margin: 16px 0 4px;
      font-size: 18px;
      font-weight: 700;
      letter-spacing: -0.01em;
    }
    .nw-discover { color: var(--nw-green); }
    .nw-understand { color: var(--nw-orange); }
    .nw-celebrate { color: var(--nw-blue); }

    .nw-claim { margin: 0; font-size: 16px; font-style: italic; line-height: 1.5; }

    .nw-action {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      gap: 12px;
      margin-top: 20px;
    }

    .nw-button {
      display: inline-flex;
      justify-content: center;
      align-items: center;
      gap: 8px;
      padding: 14px 26px;
      border-radius: 999px;
      background: var(--nw-navy);
      color: #fff;
      font-size: 16px;
      font-weight: 700;
      white-space: nowrap;
      text-decoration: none;
      transition: background-color 0.2s ease;
    }
    .nw-button:hover { background: var(--nw-hover); }
    .nw-button:focus-visible { outline: 3px solid var(--nw-blue); outline-offset: 3px; }
    .nw-button span { transition: translate 0.2s ease; }
    .nw-button:hover span { translate: 3px 0; }

    .nw-facts {
      margin: 0;
      font-size: 12px;
      font-weight: 700;
      letter-spacing: 0.05em;
      white-space: nowrap;
      text-transform: uppercase;
      text-align: center;
      color: rgb(12 32 57 / 0.72);
    }
    .nw-facts span { margin: 0 4px; color: rgb(12 32 57 / 0.35); }

    .nw-price { margin: 0; font-size: 22px; font-weight: 700; text-align: center; }
    .nw-soldout { display: block; font-size: 13px; color: var(--nw-orange); }
    .nw-more { display: block; margin-top: 12px; text-align: center; font-size: 15px; font-weight: 700; color: var(--nw-navy); text-underline-offset: 3px; }

    @media (max-width: 359px) {
      .nw-facts { white-space: normal; }
    }

    @media (min-width: 900px) {
      .nw-pitch { display: block; right: auto; left: -150px; bottom: -170px; width: 340px; }
      .nw-inner {
        max-width: 1200px;
        padding: 44px 32px;
        grid-template-columns: minmax(0, 1.12fr) minmax(0, 1fr);
        grid-template-areas: 'head media' 'body media';
        grid-template-rows: auto 1fr;
        column-gap: 56px;
        row-gap: 14px;
        align-items: center;
      }
      .nw-head { gap: 22px; align-self: end; }
      .nw-body { align-self: start; }
      .nw-logo { width: 176px; }
      .nw-title { font-size: clamp(32px, 3.2vw, 40px); }
      .nw-text { font-size: 16px; }
      .nw-method { margin-top: 12px; }
      .nw-action { flex-direction: row; align-items: center; gap: 20px; margin-top: 24px; }
      .nw-facts, .nw-price, .nw-more { text-align: left; }
      .nw-photo { rotate: 1.5deg; }
    }

    /* A slow, small drift of the journal; off for people who prefer less motion */
    @media (prefers-reduced-motion: no-preference) {
      .nw-photo { animation: nw-drift 7s ease-in-out infinite alternate; }
    }
    @keyframes nw-drift {
      from { translate: 0 0; }
      to { translate: 0 -8px; }
    }
  `
})
export class NextWinTeaserComponent {
  private readonly shopService = inject(ShopService);
  private readonly platformId = inject(PLATFORM_ID);

  protected readonly shopUrl = NEXT_WIN_SHOP_URL;

  // Loaded in the browser only, like the Spotify episodes; the prerendered page links to the product page
  private readonly products = rxResource({
    params: () => isPlatformBrowser(this.platformId) || undefined,
    stream: () => this.shopService.getProducts()
  });

  /** The journal in the shop's collection, found by its handle (or the only product there) */
  protected readonly offer = computed<Offer | null>(() => {
    const products = this.products.hasValue() ? this.products.value() : [];
    const journal = products.find(product => product.handle === NEXT_WIN_HANDLE) ?? (products.length === 1 ? products[0] : undefined);
    if (!journal) {
      return null;
    }
    const prices = journal.variants.map(variant => Number(variant.price.amount));
    const cheapest = journal.variants[prices.indexOf(Math.min(...prices))];
    const price = formatPrice(cheapest.price);
    if (!price) {
      return null;
    }
    const single = journal.variants.length === 1 ? journal.variants[0] : null;
    return {
      price: single || new Set(prices).size === 1 ? price : `ab ${price}`,
      available: journal.available,
      cartUrl: single?.available ? single.cartUrl : null,
      productUrl: journal.url
    };
  });
}
