import { ENROLL_PARAM } from '@ismou-workspace/contracts';
import { Button, Fab, Inline, PageHeader, SectionLabel, Stack, Text } from '@ismou-workspace/ui';
import { useTranslator } from '@ismou-workspace/web-kit';
import { DeviceMobileIcon, PlugsConnectedIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { useHasPermission } from '../../shared/session/use-current-account';
import { useMessages } from '../../translations';
import { AppList } from '../features/apps/app-list';
import { EnrollmentSheet } from '../features/enrollment/enrollment-sheet';
import { NativeClientEnrollmentSheet } from '../features/native-clients/native-client-enrollment-sheet';
import { NativeClientList } from '../features/native-clients/native-client-list';
import { RestrictedNotice } from '../features/restricted-notice';
import { ListSearchBox } from '../features/search/list-search-box';

/**
 * The enrolled apps. An administrator enrolls one from its address (the floating button), or
 * comes from the app itself: an unenrolled app links here with its URL (`ENROLL_PARAM`), and its
 * review opens at once.
 */
export function AppsPage() {
  const translator = useTranslator();
  const t = useMessages().admin;
  const canRead = useHasPermission('admin:apps:read');
  const canEnroll = useHasPermission('admin:apps:write');
  const [searchParams, setSearchParams] = useSearchParams();
  const appUrl = searchParams.get(ENROLL_PARAM) ?? undefined;
  const [enrolling, setEnrolling] = useState(false);
  const [enrollingNative, setEnrollingNative] = useState(false);

  function changeEnrolling(open: boolean) {
    setEnrolling(open);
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
      {canRead ? <AppList /> : <RestrictedNotice description={t.apps.restricted} />}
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
          <Fab
            label={t.enrollment.title}
            icon={<PlugsConnectedIcon />}
            extended
            onClick={() => setEnrolling(true)}
          />
          <EnrollmentSheet
            open={enrolling || appUrl !== undefined}
            onOpenChange={changeEnrolling}
            appUrl={appUrl}
          />
          <NativeClientEnrollmentSheet open={enrollingNative} onOpenChange={setEnrollingNative} />
        </>
      )}
    </Stack>
  );
}
