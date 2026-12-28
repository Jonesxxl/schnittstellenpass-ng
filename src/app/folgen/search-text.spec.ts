import { searchTitle, withoutGreeting } from './search-text';

describe('searchTitle', () => {
  // Real titles of the podcast in their different spellings
  const guestFirst: [string, string][] = [
    ['Der lange Weg nach Hause - mit Danny Latza', 'Danny Latza: Der lange Weg nach Hause'],
    ['Die Wölfe von Morgen mit Johannes Meyer', 'Johannes Meyer: Die Wölfe von Morgen'],
    ['Von unzähmbaren Löwen und Prinzipien- mit Jose Alex Ikeng', 'Jose Alex Ikeng: Von unzähmbaren Löwen und Prinzipien'],
    ['American Pie oder mit dem Mofa in die Staaten - mit Tim Kübel', 'Tim Kübel: American Pie oder mit dem Mofa in die Staaten'],
    ['Reise an die Basis - Mit Tim Frohwein & Dr. Fabio Wagner', 'Tim Frohwein & Dr. Fabio Wagner: Reise an die Basis'],
    ['Woran hat’s gelegen? - Mit Fabio Dell\'Era', 'Fabio Dell\'Era: Woran hat’s gelegen?'],
    ['FUßBALL OHNE FANS IST NICHTS! - mit Fabi Kapfer (bigFM Fabi)', 'Fabi Kapfer (bigFM Fabi): FUßBALL OHNE FANS IST NICHTS!'],
    ['Die Kabine war unser Social-Media - mit Sebastian "Kiwi" Müller', 'Sebastian "Kiwi" Müller: Die Kabine war unser Social-Media'],
    ['Das kalte Feuer - Wie Transfers wirklich entstehen mit Kerem Sahin, Director of Player Recruitment', 'Kerem Sahin: Das kalte Feuer - Wie Transfers wirklich entstehen'],
    ['Zwischen Bundesliga, Haft und einem neuen Leben – Mustafa Kucukovic', 'Mustafa Kucukovic: Zwischen Bundesliga, Haft und einem neuen Leben'],
    ['Wie kommt man eigentlich zum FC Bayern? – Florian "Flo" Hartmann über seinen ungewöhnlichen Weg', 'Florian "Flo" Hartmann über seinen ungewöhnlichen Weg: Wie kommt man eigentlich zum FC Bayern?']
  ];
  for (const [title, expected] of guestFirst) {
    it(`should put the guest first: ${title}`, () => expect(searchTitle(title)).toBe(expected));
  }

  for (const title of [
    'Die wunderbaren Abenteuer des Harry Boateng Nickels',
    'Die Championsmacher: Talentförderung an der Gesamtschule Berger Feld',
    'Schnittstellenpass - Zwischen Profi und Amateur (Trailer)',
    'Wem gehört eigentlich der Fußball? - mit dem STR Podcast und Dr. Fabio Wagner',
    'Fußball mit Herz'
  ]) {
    it(`should keep a title without a clear guest: ${title}`, () => expect(searchTitle(title)).toBe(title));
  }
});

describe('withoutGreeting', () => {
  const REST = 'In dieser Folge hatte ich das große Vergnügen, mit Edgar Beck zu sprechen.';

  for (const greeting of [
    'Herzlich willkommen zur neuesten Folge des Schnittstellenpass!',
    'Herzlich willkommen zur neuesten Folge des Schnittstellenpass (Saison 4, Folge 12)!',
    'Herzlich willkommen zur 1. Folge der 2. Staffel (Saison 2) des Schnittstellenpass - zwischen Profi und Amateur',
    'Herzlich willkommen zur (Sonderfolge) der 3. Staffel (Saison 3) des Schnittstellenpass - zwischen Profi und Amateur.',
    'Herzlich willkommen zum Staffelfinale und der 10. Folge des Schnittstellenpass - zwischen Profi und Amateur',
    'Ein herzliches Willkommen zur 3. Staffel Schnittstellenpass - zwischen Profi und Amateur.',
    'Herzlich Willkommen zur ersten Folge des Schnittstellenpass!! Dem Podcast zwischen Profi und Amateur'
  ]) {
    it(`should cut "${greeting}"`, () => expect(withoutGreeting(`${greeting} ${REST}`)).toBe(REST));
  }

  for (const text of [
    REST,
    'Herzlich willkommen zur neuesten Folge des Schnittstellenpass!',
    'Herzlich willkommen zur neuesten Folge des Schnittstellenpass, in der ich mit Edgar Beck über Talente spreche.'
  ]) {
    it(`should keep "${text}"`, () => expect(withoutGreeting(text)).toBe(text));
  }
});
