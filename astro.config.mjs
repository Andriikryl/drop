// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import glsl from 'vite-plugin-glsl';

// Production URL. Change it when a custom domain is connected:
// canonical links, Open Graph URLs and the sitemap are built from it.
const SITE = 'https://drop-teal-mu.vercel.app';

export default defineConfig({
  site: SITE,
  integrations: [
    sitemap({
      // /demos/* are playgrounds (noindex), keep them out of the sitemap.
      filter: (page) => !new URL(page).pathname.startsWith('/demos/'),
    }),
  ],
  security: {
    // Astro hashes its own scripts/styles and writes the CSP <meta> tag per page.
    csp: {
      directives: [
        "default-src 'self'",
        "img-src 'self' data: https://picsum.photos https://fastly.picsum.photos", // Curve Gallery loads its photos from Picsum
        "font-src 'self' data:", // fontsource inlines small fonts as data: URIs
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
      ],
      // tiles are sized with style="--c:2;--r:3" attributes, so inline style attributes are allowed
      styleDirective: {
        resources: ["'self'", { resource: "'unsafe-inline'", kind: 'attribute' }],
      },
    },
  },
  vite: {
    plugins: [glsl()],
  },
});
