import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ShopSectionComponent } from './shop-section.component';
import { DEFAULT_SHOP, ShopContent } from '../services/content.service';
import { ShopProduct, ShopVariant } from '../services/shop.service';

describe('ShopSectionComponent', () => {
  const content: ShopContent = { ...DEFAULT_SHOP, enabled: true, eyebrow: 'Neu im Shop', headline: 'Next Win', intro: 'Intro aus dem CMS', shopUrl: 'https://shop.example.de' };

  const variant = (id: string, title: string, available = true, amount = '29.0'): ShopVariant => ({
    id, title, available, price: { amount, currencyCode: 'EUR' }, cartUrl: `https://shop.example.de/cart/${id}:1`
  });
  const product = (handle: string, variants: ShopVariant[], overrides: Partial<ShopProduct> = {}): ShopProduct => ({
    handle,
    optionName: variants.length > 1 ? 'Größe' : '',
    title: `Produkt ${handle}`,
    url: `https://shop.example.de/products/${handle}`,
    image: { src: `/.netlify/functions/shopify?image=${handle}&v=1`, alt: `Foto ${handle}`, width: 800, height: 800 },
    available: variants.some(v => v.available),
    variants,
    ...overrides
  });
  const shirt = product('shirt', [variant('11', 'S', false), variant('12', 'M'), variant('13', 'L', true, '31.0')]);

  let fixture: ComponentFixture<ShopSectionComponent>;

  function render(products: ShopProduct[] | undefined): HTMLElement {
    fixture = TestBed.createComponent(ShopSectionComponent);
    fixture.componentRef.setInput('content', content);
    fixture.componentRef.setInput('products', products);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const text = (element: Element | null | undefined) => element?.textContent?.replace(/\s+/g, ' ').trim();
  const buyLink = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLAnchorElement>('a')).find(link => text(link)?.startsWith('Kaufen'));
  const sizes = (root: HTMLElement) => Array.from(root.querySelectorAll<HTMLInputElement>('input[type="radio"]'));

  it('should show the texts from the CMS and link to the shop', () => {
    const root = render([shirt]);
    expect(text(root.querySelector('h2'))).toBe('Next Win');
    expect(text(root.querySelector('p'))).toBe('Intro aus dem CMS');
    const shopLink = Array.from(root.querySelectorAll('a')).find(link => text(link) === 'Zum Shop →')!;
    expect(shopLink.getAttribute('href')).toBe('https://shop.example.de');
    expect(shopLink.getAttribute('target')).toBe('_blank');
  });

  it('should show a loading state without products', () => {
    const root = render(undefined);
    expect(root.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(root.querySelector('article')).toBeNull();
    expect(buyLink(root)).toBeUndefined();
  });

  it('should show each product with picture, number and price of the first available size', () => {
    const root = render([shirt]);
    const card = root.querySelector('article')!;
    expect(text(card.querySelector('h3'))).toBe('Produkt shirt');
    expect(card.querySelector('img')!.getAttribute('src')).toBe('/.netlify/functions/shopify?image=shirt&v=1');
    expect(card.querySelector('img')!.getAttribute('alt')).toBe('Foto shirt');
    expect(text(card)).toContain('Shop · Nr. 01');
    expect(text(card)?.replace(/\s/g, ' ')).toContain('29,00 €');
    expect(buyLink(root)!.getAttribute('href')).toBe('https://shop.example.de/cart/12:1');
  });

  it('should buy the picked size with a plain link to the Shopify cart in a new tab', () => {
    const root = render([shirt]);
    const inputs = sizes(root);
    expect(inputs.map(input => input.disabled)).toEqual([true, false, false]);
    expect(inputs.map(input => input.checked)).toEqual([false, true, false]);

    inputs[2].click();
    fixture.detectChanges();

    const link = buyLink(root)!;
    expect(link.getAttribute('href')).toBe('https://shop.example.de/cart/13:1');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(text(link)).toBe('Kaufen – Produkt shirt, Größe L');
    expect(text(root.querySelector('article'))?.replace(/\s/g, ' ')).toContain('31,00 €');
  });

  it('should not offer a selection for a product without options, like the journal', () => {
    const root = render([product('next-win', [variant('7', '')])]);
    expect(sizes(root)).toEqual([]);
    expect(root.querySelector('fieldset')).toBeNull();
    expect(text(buyLink(root))).toBe('Kaufen – Produkt next-win');
  });

  it('should name the selection after the option in Shopify', () => {
    const root = render([product('journal', [variant('31', 'Kinder'), variant('32', 'Jugend')], { optionName: 'Ausgabe' })]);
    expect(text(root.querySelector('legend'))).toBe('Ausgabe wählen');
    expect(text(buyLink(root))).toBe('Kaufen – Produkt journal, Ausgabe Kinder');
  });

  it('should show the whole product photo, e.g. a book cover in portrait format', () => {
    const root = render([shirt]);
    expect(root.querySelector('article img')!.classList).toContain('object-contain');
  });

  it('should mark sold-out products and offer no purchase', () => {
    const root = render([product('muetze', [variant('9', 'S', false), variant('10', 'M', false)])]);
    expect(buyLink(root)).toBeUndefined();
    expect(text(root.querySelector('article'))).toContain('Ausverkauft');
    expect(sizes(root).every(input => input.disabled && !input.checked)).toBeTrue();
  });

  it('should show a placeholder if a product has no picture', () => {
    const root = render([product('ohne-bild', [variant('5', '')], { image: null })]);
    expect(root.querySelector('article img')).toBeNull();
    expect(root.querySelector('app-image-slot')).not.toBeNull();
  });

  it('should lay out one product wide and several in a grid', () => {
    let root = render([shirt]);
    expect(root.querySelector('article')!.classList).toContain('md:flex-row');

    fixture.destroy();
    root = render([shirt, product('schal', [variant('7', '')]), product('muetze', [variant('8', '')])]);
    expect(root.querySelectorAll('article').length).toBe(3);
    expect(root.querySelector('article')!.classList).not.toContain('md:flex-row');
    expect(text(root.querySelectorAll('article')[2])).toContain('Nr. 03');
  });

  it('should keep the size choice per product', () => {
    const root = render([shirt, product('hoodie', [variant('21', 'M'), variant('22', 'L')])]);
    sizes(root)[2].click();
    fixture.detectChanges();
    const links = Array.from(root.querySelectorAll<HTMLAnchorElement>('a')).filter(link => text(link)?.startsWith('Kaufen'));
    expect(links.map(link => link.getAttribute('href'))).toEqual(['https://shop.example.de/cart/13:1', 'https://shop.example.de/cart/21:1']);
  });
});
