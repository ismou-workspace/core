import { isCurrentAppEntry, launchEntry, useLauncher } from '@ismou-workspace/app-react';
import { Launcher } from '@ismou-workspace/ui';
import { useNavigate } from 'react-router';

/** The apps, at the left of the composer, as in the bar. Artemis is no "current" app: it says "Apps". */
export function ComposerLauncher() {
  const navigate = useNavigate();
  const launcher = useLauncher();
  const entries = launcher.data?.entries ?? [];
  const apps = entries.map(({ id, name, url, iconUrl, more }) => ({
    id,
    name,
    href: url,
    src: iconUrl,
    ...(more && { more }),
  }));
  if (!entries.some((candidate) => isCurrentAppEntry(candidate))) return null;
  return (
    <Launcher
      apps={apps}
      {...(launcher.data?.version && { version: launcher.data.version })}
      onSelect={({ id }) => {
        const chosen = entries.find((candidate) => candidate.id === id);
        if (chosen) launchEntry(chosen, (path) => void navigate(path));
      }}
    />
  );
}
