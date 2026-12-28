import './styles.css';
import { setAppTransport } from '@ismou-workspace/app-client';
import { coreTransport } from '@ismou-workspace/app-react';
import { createQueryClient } from '@ismou-workspace/web-kit';
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { barRoutes } from './bar.router';

/* The bar apps frame. */

setAppTransport(coreTransport);
const queryClient = createQueryClient();
const router = createBrowserRouter(barRoutes);
const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Missing #root element.');

// Over the app framing it: only the bar is drawn.
document.documentElement.style.background = 'transparent';
document.body.style.background = 'transparent';

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
