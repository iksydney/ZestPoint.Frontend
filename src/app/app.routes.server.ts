import { RenderMode, ServerRoute } from '@angular/ssr';
import { ALL_SEO_PAGES } from './public/seo/seo-pages';

/**
 * How the build treats each route. The public pages (every record in public/seo/seo-pages.ts) are prerendered to real HTML at build time, so a
 * crawler or a link preview that does not run scripts sees the content. Every other route (the signed-in application, the platform console, the sign-in
 * screens, the links a customer or a supplier opens with a key) is client-rendered exactly as before: the host serves index.csr.html for them (vercel.json).
 */
export const serverRoutes: ServerRoute[] = [
  ...ALL_SEO_PAGES.map((p): ServerRoute => ({ path: p.path === '/' ? '' : p.path.slice(1), renderMode: RenderMode.Prerender })),
  { path: '**', renderMode: RenderMode.Client }
];
