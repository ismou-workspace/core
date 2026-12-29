import type { AppRepository } from '@ismou-workspace/core-contracts';
import { AppIcon, PageState, SignIn, Tick } from '@ismou-workspace/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { CORE_WEB_PATHS } from '../../app.paths';
import { useMessages } from '../../translations';
import { fetchInstallations, fetchRepositories, installApp } from '../api/setup.api';
import { SetupGate } from '../features/setup-gate';
import { SilentPage } from '../features/silent-page';
import { useLeave } from '../features/use-leave';

/** Not ticked: the bridges to outside services, and Office. */
const UNTICKED = new Set(['google', 'dav', 'office']);

type Offered = AppRepository & { listing: { status: 'available' } };

const offered = (repository: AppRepository): repository is Offered =>
  repository.builtIn &&
  repository.listing.status === 'available' &&
  repository.listing.compatibility === 'compatible';

/** Setup, step 3: Ismou's apps. Each is asked for, and the launcher fills as they start. */
export function SetupAppsPage() {
  return (
    <SetupGate>
      <AppsStep />
    </SetupGate>
  );
}

function AppsStep() {
  const repositories = useQuery({
    queryKey: ['setup', 'repositories'],
    queryFn: ({ signal }) => fetchRepositories(signal),
  });
  const installations = useQuery({
    queryKey: ['setup', 'installations'],
    queryFn: ({ signal }) => fetchInstallations(signal),
  });

  if (repositories.isPending || installations.isPending) return <PageState state="loading" />;
  if (repositories.isError || installations.isError) {
    return (
      <SilentPage
        onRetry={() => {
          void repositories.refetch();
          void installations.refetch();
        }}
      />
    );
  }
  const installed = new Set(installations.data.installations.map(({ appId }) => appId));
  const apps = repositories.data.repositories
    .filter(offered)
    .filter(({ listing }) => !installed.has(listing.package.id));
  return <AppChoices apps={apps} />;
}

function AppChoices({ apps }: { apps: Offered[] }) {
  const t = useMessages().signIn.setup.apps;
  const leave = useLeave();
  const [ticked, setTicked] = useState(
    () => new Set(apps.map(({ listing }) => listing.package.id).filter((id) => !UNTICKED.has(id))),
  );

  return (
    <SignIn
      title={t.title}
      sentence={t.sentence}
      action={t.action}
      step={3}
      onSubmit={() => {
        // Not waited for: a failure shows on the Apps card.
        for (const app of apps) {
          if (ticked.has(app.listing.package.id)) installApp(app.id).catch(() => {});
        }
        leave(CORE_WEB_PATHS.home, { kind: 'serverReady' });
      }}
    >
      <ul className="flex flex-wrap gap-x-4 gap-y-2">
        {apps.map(({ id, listing }) => (
          <li key={id}>
            {/* biome-ignore lint/a11y/noLabelWithoutControl: `Tick` holds the input. */}
            <label className="relative grid justify-items-center gap-2 rounded-box bg-white px-2 pt-4 pb-3 shadow-rest">
              <span className="absolute top-2 right-2">
                <Tick
                  checked={ticked.has(listing.package.id)}
                  onChange={(event) => {
                    const next = new Set(ticked);
                    if (event.target.checked) next.add(listing.package.id);
                    else next.delete(listing.package.id);
                    setTicked(next);
                  }}
                />
              </span>
              {listing.iconUrl && <AppIcon src={listing.iconUrl} size={56} />}
              <span className="text-center">{listing.package.name}</span>
            </label>
          </li>
        ))}
      </ul>
    </SignIn>
  );
}
