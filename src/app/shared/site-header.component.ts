import { Component, DOCUMENT, ElementRef, inject } from '@angular/core';
import { ViewportScroller } from '@angular/common';
import { RouterLink } from '@angular/router';
import { LINKS } from './links';

@Component({
  selector: 'app-site-header',
  imports: [RouterLink],
  // Sticky on the host: a sticky <header> inside an equally tall host would scroll away with it
  host: { class: 'sticky top-0 z-20 block' },
  template: `
    <a href="#inhalt" (click)="skipToMain($event)" class="sr-only rounded-full bg-ink px-5 py-3 font-semibold text-paper focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-30 sm:focus:left-6">Zum Inhalt springen</a>
    <header class="border-b-2 border-ink bg-paper">
      <!-- Phones: logo and button in one row, the navigation below; one row from md -->
      <div class="mx-auto box-content flex max-w-[1280px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 sm:px-6 md:py-3">
        <a routerLink="/" fragment="top" class="flex items-center">
          <img src="assets/brand/logo-black.webp" alt="Schnittstellenpass" width="1200" height="656" class="block h-8 w-auto md:h-10" />
        </a>
        <nav aria-label="Hauptnavigation" class="order-last flex w-full items-baseline justify-between font-mono text-[12px] uppercase tracking-[.08em] sm:justify-start sm:gap-6 sm:text-[13px] md:order-none md:w-auto">
          @for (item of navItems; track item.fragment) {
            @if (item.fragment === 'next-win') {
              <!-- NEXT WIN in its own brand colours and type, like its logo; the nav aligns its text on the others' baseline -->
              <a routerLink="/" [fragment]="item.fragment" aria-label="NEXT WIN" class="-my-1 rounded-md border border-[#0C2039]/15 bg-white px-2.5 py-1.5 font-['Inter',sans-serif] leading-none font-bold tracking-[.02em] text-[#0C2039] shadow-[0_1px_2px_rgb(12_32_57/0.08)] hover:border-[#0C2039]/40"
                >NEXT&nbsp;<span class="text-[#147451]">W</span><span class="text-[#A74C16]">I</span><span class="text-[#245EAA]">N</span></a
              >
            } @else {
              <a routerLink="/" [fragment]="item.fragment" class="py-1.5 hover:text-moss md:py-0">{{ item.label }}</a>
            }
          }
        </nav>
        <a [href]="links.spotify" target="_blank" rel="noopener noreferrer" class="rounded-full bg-ink px-4 py-2 text-[13px] font-semibold text-paper hover:bg-moss md:px-[18px] md:py-2.5 md:text-[14px]">Jetzt reinhören</a>
      </div>
    </header>
  `
})
export class SiteHeaderComponent {
  protected readonly links = LINKS;
  protected readonly navItems = [
    { fragment: 'live', label: 'Live' },
    { fragment: 'folgen', label: 'Folgen' },
    { fragment: 'ueber', label: 'Über' },
    { fragment: 'social', label: 'Social' },
    { fragment: 'next-win', label: 'NEXT WIN' }
  ];

  private readonly document = inject(DOCUMENT);

  constructor() {
    // The router's anchor scrolling ignores CSS scroll-margin; keep section
    // headings clear of the sticky header, which wraps on narrow screens
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    inject(ViewportScroller).setOffset(() => [0, host.offsetHeight]);
  }

  // Moves keyboard focus past the header; a plain #inhalt link would resolve
  // against <base href="/"> and leave the current page
  protected skipToMain(event: Event): void {
    event.preventDefault();
    const main = this.document.querySelector('main');
    if (!main) {
      return;
    }
    main.setAttribute('tabindex', '-1');
    main.classList.add('outline-none');
    main.focus();
  }
}
