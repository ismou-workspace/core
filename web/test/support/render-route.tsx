import { setAppTransport } from '@ismou-workspace/app-client';
import { coreTransport } from '@ismou-workspace/app-react';
import { createQueryClient } from '@ismou-workspace/web-kit';
import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { appRoutes } from '../../src/app.router';

/** Renders the whole client at `path`, as the browser would after a full page load. */
export function renderRoute(path: string) {
  setAppTransport(coreTransport);
  const router = createMemoryRouter(appRoutes, { initialEntries: [path] });
  const queryClient = createQueryClient();
  queryClient.setQueryDefaults([], { retry: false });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}
