import './styles.css';
import { createQueryClient } from '@ismou-workspace/web-kit';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { embedRoutes } from './artemis/embed.router';
import { EmbedGate } from './artemis/features/embed/embed-gate';
import { CoreLocale } from './shared/session/core-locale-route';

/*
 * Artemis's panel as other apps frame it: a bundle of its own, which routes nothing else, so a
 * framed page never reaches Account or Admin.
 */

const queryClient = createQueryClient();
const router = createBrowserRouter(embedRoutes);
// Framed, only what the embed draws shows: the app around it is seen through.
document.documentElement.dataset.frame = 'transparent';
const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Missing #root element.');

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <CoreLocale>
        <EmbedGate>
          <RouterProvider router={router} />
        </EmbedGate>
      </CoreLocale>
    </QueryClientProvider>
  </StrictMode>,
);
