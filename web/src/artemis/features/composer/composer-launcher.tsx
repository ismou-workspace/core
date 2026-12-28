import { isCurrentAppEntry, launchEntry, useLauncher } from '@ismou-workspace/app-react';
import { Launcher } from '@ismou-workspace/ui';
import { useNavigate } from 'react-router';

/** The apps, at the left of the composer, as in the bar. */
export function ComposerLauncher() {
  const navigate = useNavigate();
  const launcher = useLauncher();
  const entries = launcher.data?.entries ?? [];
  const entry = entries.find((candidate) => isCurrentAppEntry(candidate));
  const current = { id: 'artemis', name: entry?.name ?? 'Artemis', src: entry?.iconUrl ?? '' };
  const apps = entries.map(({ id, name, url, iconUrl }) => ({
    id,
    name,
    href: url,
    src: iconUrl,
  }));
  if (!entry) return null;
  return (
    <Launcher
      current={current}
      apps={apps}
      onSelect={({ id }) => {
        const chosen = entries.find((candidate) => candidate.id === id);
        if (chosen) launchEntry(chosen, (path) => void navigate(path));
      }}
    />
  );
}
