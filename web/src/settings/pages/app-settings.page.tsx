import { useParams, useSearchParams } from 'react-router';
import { SettingsPageView } from '../features/renderer/settings-page';

/** An app's settings for the account, under Apps or Sources. */
export function AppSettingsPage() {
  const { appId = '', page } = useParams();
  const [search] = useSearchParams();
  return (
    <SettingsPageView
      key={`${appId}/${page ?? ''}`}
      appId={appId}
      scope="account"
      {...(page && { page })}
      of={search.get('of') ?? undefined}
    />
  );
}
