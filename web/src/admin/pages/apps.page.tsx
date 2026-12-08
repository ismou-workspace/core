import { ENROLL_PARAM } from '@ismou-workspace/contracts';
import { Button, Inline, PageHeader, SectionLabel, Stack, Text } from '@ismou-workspace/ui';
import { useTranslator } from '@ismou-workspace/web-kit';
import { DeviceMobileIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useHasPermission } from '../../shared/session/use-current-account';
import { useMessages } from '../../translations';
import { AppList } from '../features/apps/app-list';
import { AppUpdateDialog } from '../features/apps/app-update-dialog';
import { CoreUpdateSection } from '../features/core-update/core-update-section';
import { useCoreUpdate } from '../features/core-update/use-core-update';
import { EnrollmentSheet } from '../features/enrollment/enrollment-sheet';
import { AppUpdatesBar } from '../features/marketplace/app-updates-bar';
import { isSettling, useInstallations } from '../features/marketplace/use-marketplace';
import { useUpdateReview } from '../features/marketplace/use-update-review';
import { NativeClientEnrollmentSheet } from '../features/native-clients/native-client-enrollment-sheet';
import { NativeClientList } from '../features/native-clients/native-client-list';
import { RestrictedNotice } from '../features/restricted-notice';
import { ListSearchBox } from '../features/search/list-search-box';

/**
 * Ismou and its apps. Ismou's version comes first, with its update; then the apps' updates, from
 * one on, in a bar updating them all; then the enrolled apps. An administrator enrolls one from
 * its address (the interface's main action, `EnrollAppAction`), or comes from the app itself: an
 * unenrolled app links here with its URL (`ENROLL_PARAM`), and its review opens at once. The core
 * and the apps are never updated at the same time.
 */
export function AppsPage() {
  const translator = useTranslator();
  const t = useMessages().admin;
  const canRead = useHasPermission('admin:apps:read');
  const canEnroll = useHasPermission('admin:apps:write');
  const [searchParams, setSearchParams] = useSearchParams();
  const appUrl = searchParams.get(ENROLL_PARAM) ?? undefined;
  const [enrollingNative, setEnrollingNative] = useState(false);
  const core = useCoreUpdate({ enabled: canRead });
  const installations = useInstallations();
  const installed = installations.data?.installations ?? [];
  const review = useUpdateReview({ enabled: canEnroll, installations: installed });
  const appsBusy = installed.some(isSettling);

  function changeEnrolling(open: boolean) {
    if (!open && appUrl) {
      setSearchParams(
        (params) => {
          params.delete(ENROLL_PARAM);
          return params;
        },
        { replace: true },
      );
    }
  }

  return (
    <Stack gap="xl">
      <PageHeader
        title={translator.entity('app', 2)}
        description={t.apps.description}
        actions={canRead && <ListSearchBox label={t.search.apps} />}
      />
      {canRead ? (
        <>
          <CoreUpdateSection canWrite={canEnroll} appsBusy={appsBusy} core={core} />
          <AppUpdatesBar
            installations={installed}
            canWrite={canEnroll}
            coreUpdating={core.updating}
            onUpdated={review.awaitUpdate}
          />
          <AppList
            installations={installed}
            coreUpdating={core.updating}
            onUpdated={review.awaitUpdate}
          />
        </>
      ) : (
        <RestrictedNotice description={t.apps.restricted} />
      )}
      {canRead && (
        <Stack asChild gap="sm">
          <section aria-labelledby="native-clients">
            <Inline justify="between" wrap>
              <SectionLabel asChild>
                <h2 id="native-clients">{t.nativeClients.title}</h2>
              </SectionLabel>
              {canEnroll && (
                <Button variant="outline" size="sm" onClick={() => setEnrollingNative(true)}>
                  <DeviceMobileIcon />
                  {t.nativeClients.enrollment.title}
                </Button>
              )}
            </Inline>
            <Text muted>{t.nativeClients.description}</Text>
            <NativeClientList canRevoke={canEnroll} />
          </section>
        </Stack>
      )}
      {canEnroll && (
        <>
          <EnrollmentSheet
            open={appUrl !== undefined}
            onOpenChange={changeEnrolling}
            appUrl={appUrl}
          />
          <NativeClientEnrollmentSheet open={enrollingNative} onOpenChange={setEnrollingNative} />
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
