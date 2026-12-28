import { AppAccount, useLauncher } from '@ismou-workspace/app-react';
import { AppPage, Button, DocumentTitle, Words } from '@ismou-workspace/ui';
import { navigateToUrl } from '@ismou-workspace/web-kit';
import { ArrowLeftIcon } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate, useSearchParams } from 'react-router';
import { CORE_WEB_PATHS } from '../../../app.paths';
import { CoreBar } from '../../../core-bar';
import { useMessages } from '../../../translations';
import { parentPath } from '../renderer/settings-path';

/** The app a person came from to their settings: "Back to <App>". */
const FROM_PARAM = 'from';

/** `Esc` goes up a page, unless a dialog or a field has it. */
function useEscapeGoesUp() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, dialog, [role="menu"]')) return;
      const parent = parentPath(pathname);
      if (parent) void navigate(parent);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate, pathname]);
}

/** The frame of Settings' pages: their places at the top, the bar at the bottom. */
export function SettingsLayout() {
  const t = useMessages().frame;
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [search] = useSearchParams();
  const launcher = useLauncher();
  useEscapeGoesUp();
  // The activity log's own `from` is a day, which no app's id is.
  const param = search.get(FROM_PARAM);
  const given = param && !/^\d/.test(param) ? param : null;
  const [from, setFrom] = useState(given);
  if (given && given !== from) setFrom(given);
  const origin = launcher.data?.entries.find((entry) => entry.id === from);

  const places = [
    { id: 'account', label: t.account, href: CORE_WEB_PATHS.settings },
    { id: 'apps', label: t.apps, href: CORE_WEB_PATHS.settingsApps },
    { id: 'sources', label: t.sources, href: CORE_WEB_PATHS.settingsSources },
    { id: 'admin', label: t.admin, href: CORE_WEB_PATHS.admin },
  ];
  const current =
    places.slice(1).find(({ href }) => pathname === href || pathname.startsWith(`${href}/`))?.id ??
    'account';

  return (
    <DocumentTitle appName={t.settings}>
      <AppPage
        tint="none"
        words={
          <Words
            places={places}
            current={current}
            onSelect={(id) => {
              const place = places.find((one) => one.id === id);
              if (place) void navigate(place.href);
            }}
          />
        }
        tools={
          origin && (
            <Button variant="white" icon={ArrowLeftIcon} onClick={() => navigateToUrl(origin.url)}>
              {t.backTo(origin.name)}
            </Button>
          )
        }
        account={<AppAccount />}
        bar={<CoreBar />}
      >
        <Outlet />
      </AppPage>
    </DocumentTitle>
  );
}
