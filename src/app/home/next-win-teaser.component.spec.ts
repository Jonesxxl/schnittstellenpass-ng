import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, Subject, of } from 'rxjs';
import { NEXT_WIN_SHOP_URL, NextWinTeaserComponent } from './next-win-teaser.component';
import { ShopProduct, ShopService, ShopVariant } from '../services/shop.service';

describe('NextWinTeaserComponent', () => {
  const handle = NEXT_WIN_SHOP_URL.split('/products/')[1];
  const variant = (id: string, amount = '24.9', available = true): ShopVariant => ({
    id, title: '', price: { amount, currencyCode: 'EUR' }, available, cartUrl: `https://shop.example.de/cart/${id}:1`
  });
  const journal = (variants: ShopVariant[], overrides: Partial<ShopProduct> = {}): ShopProduct => ({
    handle,
    title: 'NEXT WIN',
    url: `https://shop.example.de/products/${handle}`,
    image: null,
    available: variants.some(v => v.available),
    variants,
    ...overrides
  });

  let fixture: ComponentFixture<NextWinTeaserComponent>;

  function render(products: Observable<ShopProduct[]>): HTMLElement {
    TestBed.configureTestingModule({
      imports: [NextWinTeaserComponent],
      providers: [{ provide: ShopService, useValue: { getProducts: () => products } }]
    });
    fixture = TestBed.createComponent(NextWinTeaserComponent);
    fixture.detectChanges();
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const text = (element: Element | null | undefined) => element?.textContent?.replace(/\s+/g, ' ').trim();
  const links = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLAnchorElement>('a'));
  const link = (root: HTMLElement, label: string) => links(root).find(a => text(a)?.startsWith(label));

  it('should link to the product page while the shop is loading', () => {
    const root = render(new Subject<ShopProduct[]>());
    expect(link(root, 'NEXT WIN entdecken')!.getAttribute('href')).toBe(NEXT_WIN_SHOP_URL);
    expect(root.querySelector('.nw-price')).toBeNull();
  });

  it('should show the price and buy straight from the Shopify cart in a new tab', () => {
    const root = render(of([journal([variant('201')])]));
    expect(text(root.querySelector('.nw-price'))?.replace(/\s/g, ' ')).toBe('24,90 €');
    const buy = link(root, 'Jetzt kaufen')!;
    expect(buy.getAttribute('href')).toBe('https://shop.example.de/cart/201:1');
    expect(buy.getAttribute('target')).toBe('_blank');
    expect(text(buy)).toContain('NEXT WIN Fußballjournal');
    expect(link(root, 'Mehr zum Journal')!.getAttribute('href')).toBe(`https://shop.example.de/products/${handle}`);
    expect(link(root, 'NEXT WIN entdecken')).toBeUndefined();
  });

  it('should find the journal by its handle among other products', () => {
    const other = journal([variant('999', '5.0')], { handle: 'aufkleber', url: 'https://shop.example.de/products/aufkleber' });
    const root = render(of([other, journal([variant('201')])]));
    expect(link(root, 'Jetzt kaufen')!.getAttribute('href')).toBe('https://shop.example.de/cart/201:1');
  });

  it('should send buyers to the product page if a variant must be chosen there', () => {
    const root = render(of([journal([variant('1', '24.9'), variant('2', '29.9')])]));
    expect(text(root.querySelector('.nw-price'))?.replace(/\s/g, ' ')).toBe('ab 24,90 €');
    expect(link(root, 'Jetzt kaufen')).toBeUndefined();
    expect(link(root, 'NEXT WIN entdecken')!.getAttribute('href')).toBe(`https://shop.example.de/products/${handle}`);
  });

  it('should say when the journal is sold out and offer no purchase', () => {
    const root = render(of([journal([variant('201', '24.9', false)])]));
    expect(text(root.querySelector('.nw-price'))).toContain('Gerade ausverkauft');
    expect(link(root, 'Jetzt kaufen')).toBeUndefined();
    expect(link(root, 'NEXT WIN entdecken')).toBeDefined();
  });

  it('should keep the plain link if the shop is empty or cannot be reached', () => {
    const root = render(of([]));
    expect(link(root, 'NEXT WIN entdecken')!.getAttribute('href')).toBe(NEXT_WIN_SHOP_URL);
    expect(root.querySelector('.nw-price')).toBeNull();
  });
});
