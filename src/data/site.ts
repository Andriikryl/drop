import { about } from './about';

/** Site-wide SEO defaults. */
export const site = {
  name: 'drop',
  author: about.name,
  title: `${about.name} — Front-end developer`,
  description:
    'Portfolio of Andrii Kryliuk, front-end developer from Odessa, Ukraine: interactive web experiments, WebGL demos and production Vue/Nuxt work.',
  locale: 'en_US',
  ogImage: '/og/default.png',
  ogImageAlt: `${about.name} — Front-end developer. Portfolio and web experiments.`,
  themeColor: '#ffffff',
};

/** Profiles used for structured data (sameAs). */
export const profiles = about.contacts
  .filter((c) => c.href.startsWith('https://'))
  .map((c) => c.href);

/** schema.org Person, reused on the home and About pages. */
export const personLd = (siteUrl: string) => ({
  '@type': 'Person',
  '@id': `${siteUrl}/#person`,
  name: about.name,
  jobTitle: about.title,
  url: `${siteUrl}/`,
  email: about.contacts.find((c) => c.href.startsWith('mailto:'))?.href.replace('mailto:', ''),
  address: { '@type': 'PostalAddress', addressLocality: 'Odessa', addressCountry: 'UA' },
  sameAs: profiles,
  knowsAbout: about.skills.flatMap((s) => s.items.split(',').map((x) => x.trim())),
  alumniOf: { '@type': 'CollegeOrUniversity', name: 'Odessa I.I. Mechnikov National University' },
  worksFor: { '@type': 'Organization', name: 'ASRP', url: 'https://asrp.tech' },
});

/** Cuts text to a search-snippet length at a word boundary. */
export function snippet(text: string, max = 155) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  return cut.slice(0, cut.lastIndexOf(' ')).replace(/[,.;:\s]+$/, '') + '…';
}
