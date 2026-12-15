import { Component, computed, input, signal } from '@angular/core';
import { ShopContent } from '../services/content.service';
import { ShopProduct, ShopVariant, formatPrice } from '../services/shop.service';
import { ImageSlotComponent } from '../shared/image-slot.component';

interface ProductCard {
  product: ShopProduct;
  number: string;
  // Selection, only for products with several variants
  options: ShopVariant[];
  // Its label, e.g. "Größe"
  optionName: string;
  // Variant bought by "Kaufen"; undefined when sold out
  selected: ShopVariant | undefined;
  price: string;
}

/**
 * Shop section of the start page: the products of the Shopify collection as
 * cards from a stadium programme. "Kaufen" is a plain link to Shopify's cart
 * permalink, so the browser only contacts Shopify once a visitor follows it.
 * The parent decides whether the section is shown at all (HomeComponent).
 */
@Component({
  selector: 'app-shop-section',
  imports: [ImageSlotComponent],
  host: { class: 'block' },
  template: `
    <div class="mx-auto box-content flex max-w-[1280px] flex-col gap-10 px-6 py-[clamp(56px,8vw,112px)]">
      <div class="flex flex-wrap items-end justify-between gap-6">
        <div class="flex flex-col gap-3">
          <div class="font-mono text-[13px] uppercase tracking-[.12em] text-moss">{{ content().eyebrow }}</div>
          <h2 class="m-0 font-display text-[clamp(48px,6vw,80px)] font-black uppercase leading-[.9]">{{ content().headline }}</h2>
        </div>
        <p class="m-0 max-w-[380px] text-[17px] leading-normal text-forest">{{ content().intro }}</p>
      </div>

      <div [attr.aria-busy]="loading()" [class]="single() ? 'max-w-[920px]' : 'grid gap-6 [grid-template-columns:repeat(auto-fill,minmax(min(100%,300px),1fr))]'">
        @if (loading()) {
          <div aria-hidden="true" class="flex flex-col overflow-hidden rounded-md border-2 border-ink bg-paper shadow-block md:flex-row">
            <div class="aspect-square bg-ink/10 motion-safe:animate-pulse md:w-1/2 md:border-r-2 md:border-ink"></div>
            <div class="flex flex-1 flex-col gap-4 p-6">
              <div class="h-4 w-24 rounded bg-ink/10 motion-safe:animate-pulse"></div>
              <div class="h-10 w-3/4 rounded bg-ink/10 motion-safe:animate-pulse"></div>
              <div class="h-10 w-1/2 rounded bg-ink/10 motion-safe:animate-pulse"></div>
              <div class="mt-auto h-12 w-40 rounded-full bg-ink/10"></div>
            </div>
          </div>
        } @else {
          @for (card of cards(); track card.product.handle) {
            <article class="flex min-w-0 flex-col overflow-hidden rounded-md border-2 border-ink bg-paper shadow-block" [class]="single() ? 'md:flex-row' : ''">
              <div class="relative aspect-square shrink-0 border-b-2 border-ink bg-chalk" [class]="single() ? 'md:w-1/2 md:border-b-0 md:border-r-2' : ''">
                @if (card.product.image; as image) {
                  <img
                    [src]="image.src"
                    [alt]="image.alt"
                    [attr.width]="image.width"
                    [attr.height]="image.height"
                    loading="lazy"
                    decoding="async"
                    class="absolute inset-0 h-full w-full object-contain" />
                } @else {
                  <app-image-slot [placeholder]="card.product.title" />
                }
                @if (!card.product.available) {
                  <span class="absolute left-4 top-4 rounded-full bg-signal px-3 py-1.5 font-mono text-[12px] font-medium uppercase tracking-[.1em] text-paper">Ausverkauft</span>
                }
              </div>

              <div class="flex min-w-0 flex-1 flex-col">
                <div class="flex items-center justify-between gap-3 border-b-2 border-ink px-5 py-3 font-mono text-[12px] uppercase tracking-[.1em]">
                  <span>Shop · Nr. {{ card.number }}</span>
                  <span class="font-medium">{{ card.price }}</span>
                </div>
                <div class="flex flex-1 flex-col gap-5 p-5 sm:p-6">
                  <h3 class="m-0 hyphens-auto font-display text-[clamp(30px,3.2vw,42px)] font-black uppercase leading-[.95]">{{ card.product.title }}</h3>

                  @if (card.options.length) {
                    <fieldset class="m-0 flex flex-col gap-2.5 border-0 p-0">
                      <legend class="mb-2.5 p-0 font-mono text-[12px] uppercase tracking-[.1em] text-forest">{{ card.optionName }} wählen</legend>
                      <div class="flex flex-wrap gap-2">
                        @for (variant of card.options; track variant.id) {
                          <label
                            class="relative flex min-h-[44px] min-w-[52px] items-center justify-center rounded border-2 px-3 font-display text-[22px] font-extrabold uppercase leading-none has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink"
                            [class]="variant.id === card.selected?.id ? 'border-ink bg-ink text-paper' : variant.available ? 'cursor-pointer border-ink bg-paper hover:bg-pitch' : 'cursor-not-allowed border-ink/30 text-ink/40 line-through'">
                            <input
                              type="radio"
                              class="sr-only"
                              [name]="'groesse-' + card.product.handle"
                              [value]="variant.id"
                              [checked]="variant.id === card.selected?.id"
                              [disabled]="!variant.available"
                              (change)="select(card.product.handle, variant.id)" />
                            {{ variant.title }}
                            @if (!variant.available) {
                              <span class="sr-only"> (ausverkauft)</span>
                            }
                          </label>
                        }
                      </div>
                    </fieldset>
                  }

                  <div class="mt-auto flex flex-wrap items-center gap-x-5 gap-y-3">
                    @if (card.selected?.available) {
                      <a
                        [href]="card.selected!.cartUrl"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="rounded-full bg-ink px-[26px] py-3.5 text-center font-semibold text-paper hover:bg-moss">
                        Kaufen<span class="sr-only"> – {{ card.product.title }}{{ card.selected!.title && card.options.length ? ', ' + card.optionName + ' ' + card.selected!.title : '' }}</span>
                      </a>
                    } @else {
                      <span class="rounded-full border-2 border-ink/30 px-[24px] py-3 font-semibold text-ink/50">Ausverkauft</span>
                    }
                    <a [href]="card.product.url" target="_blank" rel="noopener noreferrer" class="font-semibold underline decoration-2 underline-offset-4 hover:text-moss">
                      Details<span class="sr-only"> zu {{ card.product.title }}</span> im Shop
                    </a>
                  </div>
                </div>
              </div>
            </article>
          }
        }
      </div>

      <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
        <a [href]="content().shopUrl" target="_blank" rel="noopener noreferrer" class="rounded-full border-2 border-ink px-5 py-3 text-center font-semibold hover:bg-ink hover:text-paper">Zum Shop →</a>
        <p class="m-0 text-[14px] text-forest">Bestellung, Bezahlung und Versand laufen über Shopify.</p>
      </div>
    </div>
  `
})
export class ShopSectionComponent {
  readonly content = input.required<ShopContent>();
  // undefined while loading
  readonly products = input<ShopProduct[] | undefined>();

  // Variant picked per product (handle -> variant id); otherwise the first available one
  private readonly picked = signal<Record<string, string>>({});

  protected readonly loading = computed(() => this.products() === undefined);
  // A single product gets a wide card with the picture beside the text
  protected readonly single = computed(() => (this.products()?.length ?? 1) === 1);

  protected readonly cards = computed<ProductCard[]>(() =>
    (this.products() ?? []).map((product, index) => {
      const choice = this.picked()[product.handle];
      const selected = product.variants.find(variant => variant.id === choice && variant.available)
        ?? product.variants.find(variant => variant.available);
      const shown = selected ?? product.variants[0];
      return {
        product,
        number: String(index + 1).padStart(2, '0'),
        options: product.variants.length > 1 ? product.variants : [],
        optionName: product.optionName?.trim() || 'Ausführung',
        selected,
        price: shown ? formatPrice(shown.price) : ''
      };
    })
  );

  select(handle: string, variantId: string): void {
    this.picked.update(picked => ({ ...picked, [handle]: variantId }));
  }
}
