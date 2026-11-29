import { inject } from '@vercel/analytics';

// Cookie-free page views. Production only, so local work never pollutes the stats.
// It is a bundled module on purpose: the CSP allows 'self' scripts, not inline ones.
if (import.meta.env.PROD) inject();
