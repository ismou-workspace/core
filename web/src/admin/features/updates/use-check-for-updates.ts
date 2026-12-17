import { toast } from '@ismou-workspace/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useMessages } from '../../../translations';
import { fetchCoreStatus } from '../../api/core-update.api';
import { fetchInstallations } from '../../api/marketplace.api';
import { CORE_STATUS_QUERY_KEY } from '../core-update/use-core-update';
import { INSTALLATIONS_QUERY_KEY } from '../marketplace/use-marketplace';

/**
 * Looks for updates now, to Ismou and to each installed app: their repositories are read again.
 * What it finds is shown where it is offered (the core's section, the apps' bar); a toast says
 * what was found, or that all is up to date.
 */
export function useCheckForUpdates() {
  const messages = useMessages();
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async () => {
      const [core, { installations }] = await Promise.all([
        fetchCoreStatus({ fresh: true }),
        fetchInstallations({ fresh: true }),
      ]);
      return { core, installations };
    },
    onSuccess: ({ core, installations }) => {
      queryClient.setQueryData(CORE_STATUS_QUERY_KEY, core);
      queryClient.setQueryData(INSTALLATIONS_QUERY_KEY, { installations });

      const coreVersion = core.release.status === 'available' ? core.release.version : undefined;
      const appUpdates = installations.filter(({ update }) => update !== null).length;
      if (!coreVersion && appUpdates === 0) {
        toast.success(messages.admin.core.checked);
        return;
      }
      // The core's update is named first; the apps' updates follow when there are some too.
      if (coreVersion) {
        toast.info(messages.admin.core.available(coreVersion), {
          description: appUpdates > 0 ? messages.admin.updates.available(appUpdates) : undefined,
        });
      } else {
        toast.info(messages.admin.updates.available(appUpdates));
      }
    },
    onError: (error) => {
      toast.error(messages.admin.core.checkFailed, { description: error.message });
    },
  });
}
