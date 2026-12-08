import { type AppManifest, AppManifestSchema, WebUrlSchema } from '@ismou-workspace/contracts';
import type {
  EnrollmentRequest,
  EnrollmentReview as Review,
} from '@ismou-workspace/core-contracts';
import {
  Button,
  ErrorAlert,
  FormField,
  Inline,
  Input,
  Sheet,
  SheetContent,
  SheetHeader,
  Stack,
  Textarea,
  TextLink,
  toast,
} from '@ismou-workspace/ui';
import { type FormEvent, useEffect, useState } from 'react';
import { useMessages } from '../../../translations';
import { useReviewEnrollment } from '../apps/use-enrolled-apps';
import { EnrollmentReview, ReviewLayout } from './enrollment-review';

/** The pasted text, as a manifest; `undefined` when it is not one. */
function parseManifest(text: string): AppManifest | undefined {
  try {
    const parsed = AppManifestSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/** How the administrator names the app: its address (the core reads its manifest) or its manifest. */
type Source = 'address' | 'manifest';

interface IdentifyStepProps {
  source: Source;
  onSourceChange: (source: Source) => void;
  /** The typed address and pasted text: kept by the sheet, so coming back from the review keeps them. */
  address: string;
  onAddressChange: (address: string) => void;
  text: string;
  onTextChange: (text: string) => void;
  review: ReturnType<typeof useReviewEnrollment>;
  onReview: (request: EnrollmentRequest) => void;
  onCancel: () => void;
}

/** Where the administrator gives the app's address, or pastes the manifest it shows. */
function IdentifyStep({
  source,
  onSourceChange,
  address,
  onAddressChange,
  text,
  onTextChange,
  review,
  onReview,
  onCancel,
}: IdentifyStepProps) {
  const messages = useMessages();
  const t = messages.admin.enrollment;
  const [invalid, setInvalid] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (source === 'address') {
      const url = WebUrlSchema.safeParse(address.trim());
      setInvalid(!url.success);
      if (url.success) onReview({ url: url.data });
      return;
    }
    const manifest = parseManifest(text);
    setInvalid(manifest === undefined);
    if (manifest) onReview({ manifest });
  }

  function switchTo(next: Source) {
    setInvalid(false);
    review.reset();
    onSourceChange(next);
  }

  const empty = (source === 'address' ? address : text).trim() === '';

  return (
    <form onSubmit={submit} className="contents">
      <ReviewLayout
        footer={
          <>
            <ErrorAlert title={t.reviewFailed} error={review.error} />
            <Inline justify="end" wrap>
              <Button type="button" variant="outline" onClick={onCancel}>
                {messages.common.cancel}
              </Button>
              <Button type="submit" loading={review.isPending} disabled={empty}>
                {t.review}
              </Button>
            </Inline>
          </>
        }
      >
        {source === 'address' ? (
          <Stack gap="sm">
            <FormField
              label={t.address}
              htmlFor="enroll-address"
              hint={t.addressHint}
              error={invalid ? t.invalidAddress : undefined}
            >
              <Input
                id="enroll-address"
                type="url"
                inputMode="url"
                spellCheck={false}
                placeholder="https://"
                value={address}
                aria-invalid={invalid || undefined}
                onChange={(event) => {
                  onAddressChange(event.target.value);
                  setInvalid(false);
                }}
              />
            </FormField>
            <TextLink asChild>
              <button type="button" onClick={() => switchTo('manifest')}>
                {t.pasteInstead}
              </button>
            </TextLink>
          </Stack>
        ) : (
          <Stack gap="sm">
            <FormField
              label={t.manifest}
              htmlFor="enroll-manifest"
              hint={t.manifestHint}
              error={invalid ? t.invalidManifest : undefined}
            >
              <Textarea
                id="enroll-manifest"
                code
                spellCheck={false}
                value={text}
                aria-invalid={invalid || undefined}
                onChange={(event) => {
                  onTextChange(event.target.value);
                  setInvalid(false);
                }}
              />
            </FormField>
            <TextLink asChild>
              <button type="button" onClick={() => switchTo('address')}>
                {t.addressInstead}
              </button>
            </TextLink>
          </Stack>
        )}
      </ReviewLayout>
    </form>
  );
}

export interface EnrollmentSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * The app to enroll, when known (an unenrolled app linking here, an app the marketplace runs):
   * the core reads its manifest at once.
   */
  appUrl?: string;
}

/**
 * Enrolls an app: the core reads its manifest at its address (or checks a pasted one against
 * the app), and the administrator reviews what it would do before accepting.
 */
export function EnrollmentSheet({ open, onOpenChange, appUrl }: EnrollmentSheetProps) {
  const t = useMessages().admin.enrollment;
  const [source, setSource] = useState<Source>('address');
  const [address, setAddress] = useState('');
  const [text, setText] = useState('');
  const [result, setResult] = useState<Review>();
  const review = useReviewEnrollment();
  const { mutate } = review;

  const reviewApp = (request: EnrollmentRequest) => mutate(request, { onSuccess: setResult });

  // Opened for a known app: its review comes at once.
  useEffect(() => {
    if (!open || !appUrl) return;
    setSource('address');
    setAddress(appUrl);
    mutate({ url: appUrl }, { onSuccess: setResult });
  }, [open, appUrl, mutate]);

  function changeOpen(next: boolean) {
    if (!next) {
      setSource('address');
      setAddress('');
      setText('');
      setResult(undefined);
      review.reset();
    }
    onOpenChange(next);
  }

  return (
    <Sheet open={open} onOpenChange={changeOpen}>
      <SheetContent size="lg">
        <SheetHeader title={t.title} description={result ? t.reviewDescription : t.description} />
        {result ? (
          <EnrollmentReview
            review={result}
            onBack={() => setResult(undefined)}
            onEnrolled={() => {
              toast.success(t.enrolled(result.manifest.name));
              changeOpen(false);
            }}
          />
        ) : (
          <IdentifyStep
            source={source}
            onSourceChange={setSource}
            address={address}
            onAddressChange={setAddress}
            text={text}
            onTextChange={setText}
            review={review}
            onReview={reviewApp}
            onCancel={() => changeOpen(false)}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}
