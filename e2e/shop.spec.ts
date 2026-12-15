import { SHOP_PRODUCTS, enableShop, expect, failFunction, test } from './fixtures';

// Shop section: products from the Shopify function (test data), "Kaufen" is a plain link to Shopify.
// The fixture fails every test that makes the browser contact another host, Shopify included.
test.describe('Shop', () => {
  test('ist ausgeschaltet, solange der Bereich im CMS nicht an ist', async ({ page }) => {
    const shopRequests: string[] = [];
    page.on('request', request => request.url().includes('functions/shopify') && shopRequests.push(request.url()));
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(page.locator('#shop')).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Shop' })).toHaveCount(0);
    expect(shopRequests).toEqual([]);
  });

  test.describe('eingeschaltet', () => {
    test.beforeEach(async ({ page }) => enableShop(page));

    test('zeigt die Produkte zwischen Gastgeber und Instagram', async ({ page }) => {
      await page.goto('/');
      const ids = await page.locator('main > section[id]').evaluateAll(sections => sections.map(section => section.id));
      expect(ids).toEqual(['top', 'live', 'folgen', 'ueber', 'shop', 'social']);

      const shop = page.locator('#shop');
      await expect(shop.getByRole('heading', { level: 2 })).toHaveText('Next Win');
      await expect(shop.getByRole('heading', { level: 3 })).toHaveText(SHOP_PRODUCTS.map(product => product.title));
      // Pictures load lazily, through the function
      const picture = shop.getByRole('img', { name: 'Cover des Fußballjournals NEXT WIN' });
      await picture.scrollIntoViewIfNeeded();
      await expect(picture).toHaveJSProperty('complete', true);
      expect(await picture.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      await expect(shop.getByRole('link', { name: /^Zum Shop/ })).toHaveAttribute('href', 'https://shop.example.de');
    });

    test('kauft über den Warenkorb-Link von Shopify, bei mehreren Ausführungen die gewählte', async ({ page }) => {
      await page.goto('/');
      // The journal has no options: straight to the cart
      const journal = page.locator('#shop article').first();
      await expect(journal.getByRole('radio')).toHaveCount(0);
      const buyJournal = journal.getByRole('link', { name: /^Kaufen/ });
      await expect(buyJournal).toHaveAttribute('href', 'https://shop.example.de/cart/201:1');
      await expect(buyJournal).toHaveAttribute('target', '_blank');
      await expect(buyJournal).toHaveAccessibleName('Kaufen – NEXT WIN – Das Fußballjournal (öffnet in neuem Tab)');
      await expect(journal).toContainText('24,90');

      const product = page.locator('#shop article').nth(1);
      const editions = product.getByRole('group', { name: 'Ausgabe wählen' });
      await expect(editions.getByRole('radio', { name: /Klein/ })).toBeDisabled();
      await expect(editions.getByRole('radio', { name: 'Mittel' })).toBeChecked();
      const buy = product.getByRole('link', { name: /^Kaufen/ });
      await expect(buy).toHaveAttribute('href', 'https://shop.example.de/cart/102:1');

      // Keyboard: arrow keys move between the options like any radio group
      await editions.getByRole('radio', { name: 'Mittel' }).focus();
      await page.keyboard.press('ArrowRight');
      await expect(editions.getByRole('radio', { name: 'Groß' })).toBeChecked();
      await expect(buy).toHaveAttribute('href', 'https://shop.example.de/cart/103:1');
      await expect(buy).toHaveAccessibleName('Kaufen – Testprodukt mit Auswahl, Ausgabe Groß (öffnet in neuem Tab)');
      await expect(product).toContainText('22,00');
    });

    test('springt aus der Navigation zum Shop', async ({ page }) => {
      await page.goto('/impressum');
      await page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Shop', exact: true }).click();
      await expect(page).toHaveURL(/\/#shop$/);
      await expect(page.locator('#shop')).toBeInViewport();
    });

    test('passt bei allen Breiten ohne seitliches Scrollen in den Bildschirm', async ({ page }) => {
      for (const width of [360, 390, 820, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto('/#shop');
        await expect(page.locator('#shop article')).toHaveCount(SHOP_PRODUCTS.length);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `horizontal overflow at ${width}px`).toBeLessThanOrEqual(0);
      }
    });

    test.describe('wenn Shopify nicht erreichbar ist', () => {
      test.use({ allowErrors: /^502 .*functions\/shopify|Failed to fetch shop products/ });

      test('blendet Bereich und Navigationseintrag aus', async ({ page }) => {
        await failFunction(page, 'shopify');
        await page.goto('/');
        await expect(page.locator('#social')).toBeVisible();
        await page.waitForLoadState('networkidle');
        await expect(page.locator('#shop')).toHaveCount(0);
        await expect(page.getByRole('navigation', { name: 'Hauptnavigation' }).getByRole('link', { name: 'Shop' })).toHaveCount(0);
      });
    });

    test('blendet den Bereich aus, wenn der Shop leer ist', async ({ page }) => {
      await page.route('**/.netlify/functions/shopify', route => route.fulfill({ json: { products: [] } }));
      await page.goto('/');
      await page.waitForLoadState('networkidle');
      await expect(page.locator('#shop')).toHaveCount(0);
    });
  });
});
