import { Button } from '@ismou-workspace/ui';
import { ArrowClockwiseIcon } from '@phosphor-icons/react';
import { useMessages } from '../../../translations';
import { useCheckForUpdates } from './use-check-for-updates';

/** Looks for updates to Ismou and to every installed app: the frame's action, on every page. */
export function CheckUpdatesButton() {
  const t = useMessages().admin.core;
  const check = useCheckForUpdates();
  return (
    <Button
      variant="outline"
      size="sm"
      className="w-full"
      loading={check.isPending}
      onClick={() => check.mutate()}
    >
      <ArrowClockwiseIcon />
      {t.check}
    </Button>
  );
}
