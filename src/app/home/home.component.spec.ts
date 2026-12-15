import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Observable, Subject, of } from 'rxjs';
import { HomeComponent } from './home.component';
import { ContentService, DEFAULT_ABOUT_INTRO, DEFAULT_EPISODES, DEFAULT_LIVE, DEFAULT_SHOP, DEFAULT_SOCIAL, ShopContent } from '../services/content.service';
import { ShopProduct, ShopService } from '../services/shop.service';
import { SpotifyService } from '../services/spotify.service';
import { InstagramFeedService, InstagramPost } from '../services/instagram-feed.service';
import { Episode } from '../models/spotify.models';

describe('HomeComponent', () => {
  const episodeNumber = (n: number): Episode => ({
    id: 'e' + n,
    title: n === 1 ? 'Die Zukunft des Amateurfußballs' : `Folge ${n}`,
    code: n === 1 ? 'S4 · 9' : null,
    description: `Beschreibung ${n}`,
    date: `${22 - n}.09.2026`,
    releaseDate: `2026-09-${22 - n}`,
    duration: '45:00',
    durationMs: 2_700_000,
    spotifyUrl: 'https://open.spotify.com/episode/e' + n,
    imageUrl: '/.netlify/functions/spotify?image=e' + n,
    audioPreviewUrl: null
  });
  const episode = episodeNumber(1);
  const latestSix = [1, 2, 3, 4, 5, 6].map(episodeNumber);

  const instagramPost = (id: string, caption = ''): InstagramPost => ({
    id,
    permalink: `https://www.instagram.com/p/${id}/`,
    caption,
    mediaType: 'IMAGE',
    timestamp: '2026-09-20T18:00:00+0000',
    image: `/.netlify/functions/instagram?image=${id}`
  });

  const shopOn: ShopContent = { ...DEFAULT_SHOP, enabled: true, headline: 'Next Win aus dem CMS', shopUrl: 'https://shop.example.de' };
  const shopProduct: ShopProduct = {
    handle: 'next-win',
    title: 'NEXT WIN – Das Fußballjournal',
    url: 'https://shop.example.de/products/next-win',
    image: null,
    available: true,
    variants: [{ id: '1', title: '', price: { amount: '29.0', currencyCode: 'EUR' }, available: true, cartUrl: 'https://shop.example.de/cart/1:1' }]
  };
  let getProducts: jasmine.Spy;

  // settle: wait for all resources; not possible while an episode request is deliberately left pending
  async function render(
    latestEpisodes: Observable<Episode[] | null>,
    settle = true,
    instagramPosts: Observable<InstagramPost[]> = of([]),
    episodeSnapshot: Observable<Episode[] | null> = of(null),
    shop: { content?: ShopContent; products?: Observable<ShopProduct[]> } = {}
  ): Promise<HTMLElement> {
    getProducts = jasmine.createSpy('getProducts').and.returnValue(shop.products ?? of([]));
    TestBed.configureTestingModule({
      imports: [HomeComponent],
      providers: [
        provideRouter([]),
        { provide: SpotifyService, useValue: { getLatestEpisodes: () => latestEpisodes, getEpisodeSnapshot: () => episodeSnapshot } },
        { provide: InstagramFeedService, useValue: { getLatestPosts: () => instagramPosts } },
        { provide: ShopService, useValue: { getContent: () => of(shop.content ?? DEFAULT_SHOP), getProducts } },
        {
          provide: ContentService,
          useValue: {
            getHomeHeroContent: () => of({ titleLines: ['Erste Zeile', 'Zweite Zeile'], subtitle: 'Unterzeile aus dem CMS' }),
            getAboutIntroContent: () => of({ ...DEFAULT_ABOUT_INTRO, headline: 'Gastgeber aus dem CMS', body: 'Text aus dem CMS' }),
            getLiveContent: () => of(DEFAULT_LIVE),
            getEpisodesContent: () => of(DEFAULT_EPISODES),
            getSocialContent: () => of(DEFAULT_SOCIAL)
          }
        }
      ]
    });
    const fixture = TestBed.createComponent(HomeComponent);
    fixture.detectChanges();
    if (settle) {
      await fixture.whenStable();
    }
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const text = (root: HTMLElement, selector: string) => root.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim();
  const episodeCard = (root: HTMLElement) => root.querySelector<HTMLAnchorElement>('#top a[aria-busy]')!;

  it('should show the hero and host texts from the CMS', async () => {
    const root = await render(of(latestSix));

    expect(root.querySelector('#top h1')!.innerHTML).toContain('<br>');
    expect(text(root, '#top h1')).toBe('Schnittstellenpass – der Fußball-Podcast Erste Zeile Zweite Zeile');
    expect(text(root, '#top p')).toBe('Unterzeile aus dem CMS');
    expect(text(root, '#ueber h2')).toBe('Gastgeber aus dem CMS');
    expect(text(root, '#ueber p')).toBe('Text aus dem CMS');
  });

  it('should show the latest episode from Spotify', async () => {
    const root = await render(of(latestSix));
    const card = episodeCard(root);

    expect(card.getAttribute('href')).toBe('https://open.spotify.com/episode/e1');
    expect(card.textContent).toContain('Die Zukunft des Amateurfußballs');
    expect(card.textContent).toContain('45:00');
    expect(card.textContent).toContain('Folge vom 21.09.2026');
    expect(card.querySelector('img')!.getAttribute('src')).toBe('/.netlify/functions/spotify?image=e1');
  });

  it('should show a loading state until Spotify has answered', async () => {
    const root = await render(new Subject<Episode[] | null>(), false);
    const card = episodeCard(root);

    expect(card.getAttribute('aria-busy')).toBe('true');
    expect(card.textContent).toContain('Wird geladen');
    expect(card.querySelector('img')).toBeNull();
  });

  it('should fall back to the podcast cover and show link if Spotify is unavailable', async () => {
    const root = await render(of(null));
    const card = episodeCard(root);

    expect(card.getAttribute('href')).toBe('https://open.spotify.com/show/4gpxvhJ8WyrGAnba5A6LQc');
    expect(card.textContent).toContain('Alle Folgen auf Spotify');
    expect(card.querySelector('img')!.getAttribute('src')).toBe('assets/cover.jpg');
  });

  it('should list the latest episodes, each linking to the episode', async () => {
    const root = await render(of(latestSix));
    const rows = root.querySelectorAll<HTMLAnchorElement>('#folgen a[href*="open.spotify.com/episode/"]');

    expect(text(root, '#folgen h2')).toBe('Neueste Folgen');
    expect(Array.from(rows).map(row => row.getAttribute('href'))).toEqual(latestSix.map(item => item.spotifyUrl));
    expect(rows[0].getAttribute('target')).toBe('_blank');
    expect(rows[0].textContent).toContain('Die Zukunft des Amateurfußballs');
    expect(rows[0].textContent).toContain('S4 · 9');
    expect(rows[0].textContent).toContain('21.09.2026');
    expect(rows[0].textContent).toContain('Beschreibung 1');
    expect(root.querySelector('#folgen [aria-busy] a[href*="open.spotify.com/show"]')).toBeNull();
  });

  // Episodes as of the last build, older than the live list
  const snapshotTwo = [7, 8].map(episodeNumber);
  const rowLinks = (root: HTMLElement) =>
    Array.from(root.querySelectorAll<HTMLAnchorElement>('#folgen a[href*="open.spotify.com/episode/"]')).map(row => row.getAttribute('href'));

  it('should show the episodes from the build until Spotify has answered', async () => {
    const root = await render(new Subject<Episode[] | null>(), false, of([]), of(snapshotTwo));

    expect(rowLinks(root)).toEqual(snapshotTwo.map(item => item.spotifyUrl));
    expect(root.querySelector('#folgen [aria-busy]')!.getAttribute('aria-busy')).toBe('false');
    expect(episodeCard(root).getAttribute('href')).toBe(snapshotTwo[0].spotifyUrl);
  });

  it('should replace the episodes from the build with the current ones', async () => {
    const root = await render(of(latestSix), true, of([]), of(snapshotTwo));

    expect(rowLinks(root)).toEqual(latestSix.map(item => item.spotifyUrl));
  });

  it('should keep the episodes from the build if Spotify is unavailable', async () => {
    const root = await render(of(null), true, of([]), of(snapshotTwo));

    expect(rowLinks(root)).toEqual(snapshotTwo.map(item => item.spotifyUrl));
    expect(root.querySelector('#folgen [aria-busy] a[href*="open.spotify.com/show"]')).toBeNull();
  });

  it('should describe the podcast and its episodes as structured data while the page is open', async () => {
    const root = await render(of(latestSix));
    const script = document.getElementById('podcast-structured-data')!;
    const nodes = JSON.parse(script.textContent!)['@graph'] as { '@type': string, url?: string }[];

    expect(root).toBeTruthy();
    expect(script.getAttribute('type')).toBe('application/ld+json');
    expect(nodes.filter(node => node['@type'] === 'PodcastEpisode').map(node => node.url)).toEqual(latestSix.map(item => item.spotifyUrl));

    TestBed.resetTestingModule();
    expect(document.getElementById('podcast-structured-data')).toBeNull();
  });

  it('should link episodes with a page to it, with a play button to Spotify, and the others to Spotify', async () => {
    const withPage = [{ ...episodeNumber(7), slug: 'folge-7' }, episodeNumber(8)];
    const root = await render(new Subject<Episode[] | null>(), false, of([]), of(withPage));
    const links = Array.from(root.querySelectorAll('#folgen [aria-busy] a')).map(link => [link.getAttribute('href'), link.getAttribute('target')]);

    expect(links).toEqual([['/folgen/folge-7', null], [withPage[0].spotifyUrl, '_blank'], [withPage[1].spotifyUrl, '_blank']]);
    expect(root.querySelector(`#folgen a[href="${withPage[0].spotifyUrl}"] .sr-only`)!.textContent!.trim()).toBe(`Auf Spotify anhören: ${withPage[0].title}`);
    expect(root.querySelector('#folgen a[href="/folgen"]')).not.toBeNull();
  });

  it('should keep the page links of the build when the current episodes arrive', async () => {
    const root = await render(of(latestSix), true, of([]), of([{ ...episodeNumber(1), slug: 'folge-1' }]));

    expect(root.querySelector('#folgen [aria-busy] a')!.getAttribute('href')).toBe('/folgen/folge-1');
  });

  it('should keep the description from the feed when the current episodes arrive', async () => {
    const root = await render(of(latestSix), true, of([]), of([{ ...episodeNumber(1), slug: 'folge-1', description: 'Absatz eins. Absatz zwei.' }]));
    const rows = Array.from(root.querySelectorAll('#folgen [aria-busy] > *')).map(row => row.textContent!);

    expect(rows[0]).toContain('Absatz eins. Absatz zwei.');
    // Episodes without a page keep Spotify's description
    expect(rows[1]).toContain(latestSix[1].description);
  });

  it('should show placeholder rows while the episodes are loading', async () => {
    const root = await render(new Subject<Episode[] | null>(), false);

    expect(root.querySelector('#folgen [aria-busy]')!.getAttribute('aria-busy')).toBe('true');
    expect(root.querySelectorAll('#folgen [aria-busy] > div[aria-hidden="true"]').length).toBe(6);
    expect(root.querySelector('#folgen [aria-busy] a')).toBeNull();
  });

  it('should link to the show if the episodes cannot be loaded', async () => {
    const root = await render(of(null));
    const rows = root.querySelectorAll<HTMLAnchorElement>('#folgen [aria-busy] a');

    expect(rows.length).toBe(1);
    expect(rows[0].getAttribute('href')).toBe('https://open.spotify.com/show/4gpxvhJ8WyrGAnba5A6LQc');
    expect(rows[0].textContent).toContain('Alle Folgen auf Spotify');
  });

  it('should show the Instagram section with the texts from the CMS', async () => {
    const root = await render(of(latestSix), true, of([instagramPost('1', 'Neue Folge ist online')]));

    expect(text(root, '#social app-instagram-feed h2')).toBe(DEFAULT_SOCIAL.headline);
    expect(root.querySelector('#social a[href="https://www.instagram.com/p/1/"]')).not.toBeNull();
  });

  it('should link "Alle Folgen anhören" to Spotify like the other listen buttons', async () => {
    const root = await render(of(latestSix));
    const allEpisodes = Array.from(root.querySelectorAll<HTMLAnchorElement>('#folgen a')).find(link => link.textContent?.includes('Alle Folgen anhören'))!;

    expect(allEpisodes.getAttribute('href')).toBe('https://open.spotify.com/show/4gpxvhJ8WyrGAnba5A6LQc');
  });

  describe('shop section', () => {
    const sectionIds = (root: HTMLElement) => Array.from(root.querySelectorAll('main > section[id]')).map(section => section.id);

    it('should stay hidden and not ask Shopify while it is switched off in the CMS', async () => {
      const root = await render(of(latestSix));
      expect(root.querySelector('#shop')).toBeNull();
      expect(getProducts).not.toHaveBeenCalled();
    });

    it('should show the products between host and Instagram when switched on', async () => {
      const root = await render(of(latestSix), true, of([]), of(null), { content: shopOn, products: of([shopProduct]) });
      expect(sectionIds(root)).toEqual(['top', 'live', 'folgen', 'ueber', 'shop', 'social']);
      expect(text(root, '#shop h2')).toBe('Next Win aus dem CMS');
      expect(text(root, '#shop h3')).toBe('NEXT WIN – Das Fußballjournal');
    });

    it('should show a loading state until the products have arrived', async () => {
      const root = await render(of(latestSix), false, of([]), of(null), { content: shopOn, products: new Subject<ShopProduct[]>() });
      expect(root.querySelector('#shop [aria-busy="true"]')).not.toBeNull();
    });

    it('should hide the section if the shop is empty or cannot be loaded', async () => {
      const root = await render(of(latestSix), true, of([]), of(null), { content: shopOn, products: of([]) });
      expect(root.querySelector('#shop')).toBeNull();
    });
  });
});
