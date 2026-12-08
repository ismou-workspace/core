import {
  type NativeClientManifest,
  NativeClientManifestSchema,
} from '@ismou-workspace/core-contracts';
import {
  AppLogo,
  Button,
  Code,
  DescriptionItem,
  DescriptionList,
  EntityHeader,
  ErrorAlert,
  FormField,
  Inline,
  Sheet,
  SheetContent,
  SheetHeader,
  Text,
  Textarea,
  toast,
} from '@ismou-workspace/ui';
import { type FormEvent, useState } from 'react';
import { useMessages } from '../../../translations';
import { PermissionList } from '../apps/app-capabilities';
import { ReviewLayout } from '../enrollment/enrollment-review';
import { useDeclaredTypes, useEnrollNativeClient } from './use-native-clients';

/** The pasted text, as a native client manifest; `undefined` when it is not one. */
function parseManifest(text: string): NativeClientManifest | undefined {
  try {
    const parsed = NativeClientManifestSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

interface ReviewStepProps {
  manifest: NativeClientManifest;
  onBack: () => void;
  onEnrolled: () => void;
}

/** What the native client may ask for, for the administrator to accept. */
function ReviewStep({ manifest, onBack, onEnrolled }: ReviewStepProps) {
  const messages = useMessages();
  const t = messages.admin.nativeClients.enrollment;
  const enroll = useEnrollNativeClient();
  const types = useDeclaredTypes();

  return (
    <ReviewLayout
      footer={
        <>
          <Text muted>{t.handOff}</Text>
          <ErrorAlert title={messages.admin.enrollment.failed} error={enroll.error} />
          <Inline justify="end" wrap>
            <Button variant="outline" onClick={onBack}>
              {messages.common.back}
            </Button>
            <Button
              loading={enroll.isPending}
              onClick={() => enroll.mutate(manifest, { onSuccess: onEnrolled })}
            >
              {messages.admin.enrollment.enroll(manifest.name)}
            </Button>
          </Inline>
        </>
      }
    >
      <EntityHeader
        size="md"
        media={<AppLogo name={manifest.name} size="lg" />}
        title={manifest.name}
      >
        <Text muted>{messages.signIn.consent.native}</Text>
      </EntityHeader>
      {manifest.description && <Text>{manifest.description}</Text>}
      <PermissionList
        id="enroll-native-permissions"
        title={messages.admin.enrollment.permissions}
        permissions={manifest.permissions}
        types={types}
      />
      <DescriptionList>
        <DescriptionItem label={messages.admin.enrollment.identifier}>
          <Code>{manifest.id}</Code>
        </DescriptionItem>
        <DescriptionItem label={t.redirects}>
          {manifest.redirectUris.map((uri) => (
            <Code key={uri}>{uri}</Code>
          ))}
        </DescriptionItem>
      </DescriptionList>
    </ReviewLayout>
  );
}

export interface NativeClientEnrollmentSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Enrolls a native client from its pasted manifest. It has no address: the core can check
 * nothing against it, and what the administrator accepts is in force until enrolled again.
 */
export function NativeClientEnrollmentSheet({
  open,
  onOpenChange,
}: NativeClientEnrollmentSheetProps) {
  const messages = useMessages();
  const t = messages.admin.nativeClients.enrollment;
  const [text, setText] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [manifest, setManifest] = useState<NativeClientManifest>();

  function changeOpen(next: boolean) {
    if (!next) {
      setText('');
      setInvalid(false);
      setManifest(undefined);
    }
    onOpenChange(next);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const parsed = parseManifest(text);
    setInvalid(parsed === undefined);
    setManifest(parsed);
  }

  return (
    <Sheet open={open} onOpenChange={changeOpen}>
      <SheetContent size="lg">
        <SheetHeader title={t.title} description={t.description} />
        {manifest ? (
          <ReviewStep
            manifest={manifest}
            onBack={() => setManifest(undefined)}
            onEnrolled={() => {
              toast.success(messages.admin.enrollment.enrolled(manifest.name));
              changeOpen(false);
            }}
          />
        ) : (
          <form onSubmit={submit} className="contents">
            <ReviewLayout
              footer={
                <Inline justify="end" wrap>
                  <Button type="button" variant="outline" onClick={() => changeOpen(false)}>
                    {messages.common.cancel}
                  </Button>
                  <Button type="submit" disabled={text.trim() === ''}>
                    {messages.admin.enrollment.review}
                  </Button>
                </Inline>
              }
            >
              <FormField
                label={messages.admin.enrollment.manifest}
                htmlFor="enroll-native-manifest"
                hint={t.manifestHint}
                error={invalid ? t.invalidManifest : undefined}
              >
                <Textarea
                  id="enroll-native-manifest"
                  code
                  spellCheck={false}
                  value={text}
                  aria-invalid={invalid || undefined}
                  onChange={(event) => {
                    setText(event.target.value);
                    setInvalid(false);
                  }}
                />
              </FormField>
            </ReviewLayout>
          </form>
        )}
      </SheetContent>
    </Sheet>
  );
}
