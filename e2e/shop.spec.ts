import { SHOP_PRODUCTS, enableShop, expect, failFunction, test } from './fixtures';

// Merch section: products from the Shopify function (test data), "Kaufen" is a plain link to Shopify.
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
      await expect(shop.getByRole('heading', { level: 3 })).toHaveText(SHOP_PRODUCTS.map(product => product.title));
      // Pictures load lazily, through the function
      const picture = shop.getByRole('img', { name: 'Testshirt von vorne' });
      await picture.scrollIntoViewIfNeeded();
      await expect(picture).toHaveJSProperty('complete', true);
      expect(await picture.evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
      await expect(shop.getByRole('link', { name: /^Zum Shop/ })).toHaveAttribute('href', 'https://shop.example.de');
    });

    test('kauft die gewählte Größe über den Warenkorb-Link von Shopify', async ({ page }) => {
      await page.goto('/');
      const shirt = page.locator('#shop article').first();
      const sizes = shirt.getByRole('group', { name: 'Größe wählen' });
      await expect(sizes.getByRole('radio', { name: /S/ })).toBeDisabled();
      await expect(sizes.getByRole('radio', { name: 'M' })).toBeChecked();

      const buy = shirt.getByRole('link', { name: /^Kaufen/ });
      await expect(buy).toHaveAttribute('href', 'https://shop.example.de/cart/102:1');
      await expect(buy).toHaveAttribute('target', '_blank');

      // Keyboard: arrow keys move between the sizes like any radio group
      await sizes.getByRole('radio', { name: 'M' }).focus();
      await page.keyboard.press('ArrowRight');
      await expect(sizes.getByRole('radio', { name: 'XXL' })).toBeChecked();
      await expect(buy).toHaveAttribute('href', 'https://shop.example.de/cart/103:1');
      await expect(buy).toHaveAccessibleName('Kaufen – Testshirt Schnittstelle, Größe XXL (öffnet in neuem Tab)');
      await expect(shirt).toContainText('32,00');

      // The scarf has no sizes
      const scarf = page.locator('#shop article').nth(1);
      await expect(scarf.getByRole('radio')).toHaveCount(0);
      await expect(scarf.getByRole('link', { name: /^Kaufen/ })).toHaveAttribute('href', 'https://shop.example.de/cart/201:1');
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
