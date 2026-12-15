import { Component, DOCUMENT, DestroyRef, PLATFORM_ID, computed, effect, inject } from '@angular/core';
import { NgTemplateOutlet, isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { rxResource } from '@angular/core/rxjs-interop';
import { ContentService, DEFAULT_ABOUT_INTRO, DEFAULT_EPISODES, DEFAULT_HOME_HERO, DEFAULT_LIVE, DEFAULT_SHOP, DEFAULT_SOCIAL } from '../services/content.service';
import { SpotifyService } from '../services/spotify.service';
import { Episode } from '../models/spotify.models';
import { ImageSlotComponent } from '../shared/image-slot.component';
import { InstagramFeedComponent } from '../instagram/instagram-feed.component';
import { ShopSectionComponent } from '../shop/shop-section.component';
import { ShopService } from '../services/shop.service';
import { RevealDirective } from '../shared/reveal.directive';
import { FactBoardComponent } from './fact-board.component';
import { LINKS } from '../shared/links';
import { podcastStructuredData, setJsonLd } from '../shared/structured-data';

@Component({
  selector: 'app-home',
  imports: [RouterLink, NgTemplateOutlet, ImageSlotComponent, InstagramFeedComponent, ShopSectionComponent, RevealDirective, FactBoardComponent],
  templateUrl: './home.component.html'
})
export class HomeComponent {
  private readonly spotifyService = inject(SpotifyService);
  private readonly contentService = inject(ContentService);
  private readonly shopService = inject(ShopService);
  private readonly platformId = inject(PLATFORM_ID);

  // Switch off the live announcement banner / the pitch markings in the hero
  protected readonly showLive = true;
  protected readonly showPitch = true;

  protected readonly links = LINKS;

  protected readonly hero = rxResource({
    stream: () => this.contentService.getHomeHeroContent(),
    defaultValue: DEFAULT_HOME_HERO
  });

  protected readonly host = rxResource({
    stream: () => this.contentService.getAboutIntroContent(),
    defaultValue: DEFAULT_ABOUT_INTRO
  });

  protected readonly live = rxResource({
    stream: () => this.contentService.getLiveContent(),
    defaultValue: DEFAULT_LIVE
  });

  // Texts of the episode section from the CMS; the episodes themselves come from Spotify
  protected readonly episodeSection = rxResource({
    stream: () => this.contentService.getEpisodesContent(),
    defaultValue: DEFAULT_EPISODES
  });

  protected readonly social = rxResource({
    stream: () => this.contentService.getSocialContent(),
    defaultValue: DEFAULT_SOCIAL
  });

  // Merch section: switched on in the CMS, products from Shopify in the browser only (the
  // prerendered HTML shows the loading state); hidden if the shop is empty or unreachable
  protected readonly shopContent = rxResource({
    stream: () => this.shopService.getContent(),
    defaultValue: DEFAULT_SHOP
  });

  private readonly shopProducts = rxResource({
    params: () => (isPlatformBrowser(this.platformId) && this.shopContent.value().enabled) || undefined,
    stream: () => this.shopService.getProducts()
  });

  protected readonly products = computed(() => this.shopProducts.hasValue() ? this.shopProducts.value() : undefined);
  protected readonly showShop = computed(() => this.shopContent.value().enabled && this.products()?.length !== 0);

  // Rows of the episode list, also shown as placeholders while loading
  protected readonly episodeRows = [0, 1, 2, 3, 4, 5];

  // Episodes as of the last build: prerendering puts them into the HTML for search engines,
  // and the browser gets the same list for hydration
  private readonly episodeSnapshot = rxResource({
    stream: () => this.spotifyService.getEpisodeSnapshot(this.episodeRows.length)
  });

  // Current episodes from the Netlify function, in the browser only (it does not exist while prerendering)
  private readonly liveEpisodes = rxResource({
    params: () => isPlatformBrowser(this.platformId) || undefined,
    stream: () => this.spotifyService.getLatestEpisodes(this.episodeRows.length)
  });

  // Newest first, for the "Aktuelle Folge" card and the episode list: the live list, else the
  // snapshot; null if Spotify cannot be reached and there is no snapshot, undefined while loading
  protected readonly episodes = computed<Episode[] | null | undefined>(() => {
    const live = this.liveEpisodes.value();
    const snapshot = this.episodeSnapshot.value();
    if (live) {
      // Live episodes lack the page slug, which the build attached to the snapshot, and its
      // description from the feed (Spotify's runs paragraphs together)
      const built = new Map(snapshot?.map(episode => [episode.id, episode]));
      return live.map(episode => {
        const page = built.get(episode.id);
        return page?.slug ? { ...episode, slug: page.slug, description: page.description } : { ...episode, slug: episode.slug ?? null };
      });
    }
    if (snapshot) {
      return snapshot;
    }
    return this.liveEpisodes.hasValue() ? null : undefined;
  });

  protected readonly episodesLoading = computed(() => this.episodes() === undefined);

  constructor() {
    // Structured data for search engines, written into the prerendered HTML and kept current
    // in the browser; it describes this page only, so it goes when another page opens
    const document = inject(DOCUMENT);
    effect(() => setJsonLd(document, 'podcast-structured-data', podcastStructuredData({
      description: this.hero.value().subtitle,
      hostImage: this.host.value().portrait,
      episodes: this.episodes() ?? []
    })));
    inject(DestroyRef).onDestroy(() => setJsonLd(document, 'podcast-structured-data', null));
  }
}
