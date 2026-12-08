import type { EnrollmentReview as Review } from '@ismou-workspace/core-contracts';
import {
  Badge,
  Button,
  Code,
  DescriptionItem,
  DescriptionList,
  EntityHeader,
  ErrorAlert,
  Inline,
  SectionLabel,
  SheetBody,
  SheetFooter,
  Stack,
  Text,
} from '@ismou-workspace/ui';
import type { ReactNode } from 'react';
import { appAddress } from '../../../shared/apps/app-address';
import { useMessages } from '../../../translations';
import {
  AssistantOffer,
  EntityTypeList,
  HandlerList,
  KindList,
  PermissionList,
  ProvidedTypeList,
} from '../apps/app-capabilities';
import { EnrolledAppIcon } from '../apps/enrolled-app-icon';
import { useEnrollApp } from '../apps/use-enrolled-apps';
import { EnrollmentWarnings } from './enrollment-warnings';

export interface ReviewLayoutProps {
  children: ReactNode;
  /** Pinned at the bottom of the sheet. */
  footer: ReactNode;
}

/** The sheet's body scrolls; its footer (the decision) stays in view. */
export function ReviewLayout({ children, footer }: ReviewLayoutProps) {
  return (
    <>
      <SheetBody>{children}</SheetBody>
      <SheetFooter>{footer}</SheetFooter>
    </>
  );
}

export interface EnrollmentReviewProps {
  review: Review;
  /** Back to the pasted manifest. */
  onBack: () => void;
  /** The app is enrolled. */
  onEnrolled: () => void;
}

/** What the pasted manifest declares, checked by the core, for an administrator to accept. */
export function EnrollmentReview({ review, onBack, onEnrolled }: EnrollmentReviewProps) {
  const messages = useMessages();
  const t = messages.admin.enrollment;
  const enroll = useEnrollApp();
  const { manifest, warnings } = review;
  const host = appAddress(manifest.url);

  return (
    <ReviewLayout
      footer={
        <>
          <Text muted>{t.handOff(host)}</Text>
          <ErrorAlert title={t.failed} error={enroll.error} />
          <Inline justify="end" wrap>
            <Button variant="outline" onClick={onBack}>
              {messages.common.back}
            </Button>
            <Button
              loading={enroll.isPending}
              onClick={() => enroll.mutate({ manifest }, { onSuccess: onEnrolled })}
            >
              {t.enroll(manifest.name)}
            </Button>
          </Inline>
        </>
      }
    >
      <EntityHeader
        size="md"
        media={<EnrolledAppIcon appUrl={manifest.url} name={manifest.name} size="lg" />}
        title={manifest.name}
      >
        <Text muted className="break-all">
          {manifest.url}
        </Text>
        {manifest.listed === false && (
          <Badge variant="subtle">{messages.admin.capabilities.unlisted}</Badge>
        )}
      </EntityHeader>
      {manifest.description && <Text>{manifest.description}</Text>}
      {manifest.assistant && <AssistantOffer assistant={manifest.assistant} />}
      <Stack asChild gap="sm">
        <section aria-labelledby="enroll-checks">
          <SectionLabel asChild>
            <h3 id="enroll-checks">{t.checks}</h3>
          </SectionLabel>
          <EnrollmentWarnings warnings={warnings} />
        </section>
      </Stack>
      <PermissionList
        id="enroll-permissions"
        title={t.permissions}
        permissions={manifest.permissions}
        types={manifest.types}
      />
      {manifest.types.length > 0 && (
        <EntityTypeList id="enroll-types" title={t.types} types={manifest.types} />
      )}
      {Object.keys(manifest.provides).length > 0 && (
        <ProvidedTypeList
          id="enroll-provides"
          title={t.provides}
          provides={manifest.provides}
          types={manifest.types}
        />
      )}
      {manifest.kinds && Object.keys(manifest.kinds).length > 0 && (
        <KindList
          id="enroll-kinds"
          title={t.kinds}
          app={manifest}
          kinds={manifest.kinds}
          types={manifest.types}
        />
      )}
      {manifest.handles && Object.keys(manifest.handles).length > 0 && (
        <HandlerList
          id="enroll-handles"
          title={t.handles}
          app={manifest}
          handles={manifest.handles}
          kinds={manifest.kinds ?? {}}
          types={manifest.types}
        />
      )}
      <DescriptionList>
        <DescriptionItem label={t.identifier}>
          <Code>{manifest.id}</Code>
        </DescriptionItem>
      </DescriptionList>
    </ReviewLayout>
  );
}
