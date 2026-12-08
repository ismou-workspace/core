import { Button, PageHeader, Stack } from '@ismou-workspace/ui';
import { PlusIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useHasPermission } from '../../shared/session/use-current-account';
import { useMessages } from '../../translations';
import { AppUpdateDialog } from '../features/apps/app-update-dialog';
import { EnrollmentSheet } from '../features/enrollment/enrollment-sheet';
import { AddRepositoryDialog } from '../features/marketplace/add-repository-dialog';
import { AppAddressingSettings } from '../features/marketplace/app-addressing-settings';
import { AutomaticUpdateSettings } from '../features/marketplace/automatic-update-settings';
import { MarketplaceList } from '../features/marketplace/marketplace-list';
import { useInstallations } from '../features/marketplace/use-marketplace';
import { useUpdateReview } from '../features/marketplace/use-update-review';
import { RestrictedNotice } from '../features/restricted-notice';

/**
 * The marketplace: the apps of the repositories administrators trust, which Ismou downloads,
 * runs and enrolls in a click. An app updated here that asks for more opens its review once its
 * new version runs.
 */
export function MarketplacePage() {
  const t = useMessages().admin.marketplace;
  const canRead = useHasPermission('admin:apps:read');
  const canWrite = useHasPermission('admin:apps:write');
  const [adding, setAdding] = useState(false);
  /** The URL of the installed app being enrolled again (it was revoked). */
  const [enrolling, setEnrolling] = useState<string>();
  const installations = useInstallations();
  const review = useUpdateReview({
    enabled: canWrite,
    installations: installations.data?.installations,
  });

  return (
    <Stack gap="xl">
      <PageHeader
        title={t.title}
        description={t.description}
        actions={
          canWrite && (
            <Button onClick={() => setAdding(true)}>
              <PlusIcon />
              {t.addRepository.title}
            </Button>
          )
        }
      />
      {canRead ? (
        <>
          <MarketplaceList
            canWrite={canWrite}
            onEnroll={(installation) => setEnrolling(installation.url)}
            onUpdated={review.awaitUpdate}
          />
          <AutomaticUpdateSettings canWrite={canWrite} />
          <AppAddressingSettings canWrite={canWrite} />
        </>
      ) : (
        <RestrictedNotice description={t.restricted} />
      )}
      {canWrite && (
        <>
          <AddRepositoryDialog open={adding} onOpenChange={setAdding} />
          <EnrollmentSheet
            open={enrolling !== undefined}
            onOpenChange={(open) => {
              if (!open) setEnrolling(undefined);
            }}
            appUrl={enrolling}
          />
          {review.reviewing && (
            <AppUpdateDialog
              key={review.reviewing.id}
              app={review.reviewing}
              open
              onOpenChange={(open) => {
                if (!open && review.reviewing) review.reviewed(review.reviewing.id);
              }}
            />
          )}
        </>
      )}
    </Stack>
  );
}
