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
  vite: {
    plugins: [glsl()],
  },
});
