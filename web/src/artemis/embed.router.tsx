import type { RouteObject } from 'react-router';
import { ARTEMIS_WEB_PATHS } from './app.paths';
import { EmbedPage } from './pages/embed.page';
import { EmbedSignedInPage } from './pages/embed-signed-in.page';
import { ErrorPage } from './pages/error.page';

/** The embed's pages: Artemis's panel, and where its sign-in popup comes back. */
export const embedRoutes: RouteObject[] = [
  { path: ARTEMIS_WEB_PATHS.embed, Component: EmbedPage, ErrorBoundary: ErrorPage },
  { path: ARTEMIS_WEB_PATHS.embedSignedIn, Component: EmbedSignedInPage },
];
