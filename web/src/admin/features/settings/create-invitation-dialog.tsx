import {
  type CreatedInvitation,
  INVITATION_LIFETIMES_DAYS,
  InvitationInputSchema,
} from '@ismou-workspace/core-contracts';
import {
  Alert,
  AlertDescription,
  Button,
  CopyableCodeBlock,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ErrorAlert,
  FormField,
  Input,
  SegmentedControl,
  Stack,
} from '@ismou-workspace/ui';
import { type FormEvent, useId, useState } from 'react';
import { useMessages } from '../../../translations';
import { useCreateInvitation } from './use-sign-up';

type Lifetime = (typeof INVITATION_LIFETIMES_DAYS)[number];
/** The segmented control's values are text. */
type LifetimeValue = `${Lifetime}`;

export interface CreateInvitationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Creates a sign-up invitation, maybe for one address, valid a day, a week or a month; then
 * shows its link, this once: only its hash is kept.
 */
export function CreateInvitationDialog({ open, onOpenChange }: CreateInvitationDialogProps) {
  const messages = useMessages();
  const t = messages.admin.settings.invitations.create;
  const create = useCreateInvitation();
  const [lifetime, setLifetime] = useState<Lifetime>(7);
  const [emailError, setEmailError] = useState<string>();
  const [created, setCreated] = useState<CreatedInvitation>();
  const emailId = useId();
  const lifetimeId = useId();

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      create.reset();
      setCreated(undefined);
      setEmailError(undefined);
      setLifetime(7);
    }
    onOpenChange(nextOpen);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget).get('email') ?? '').trim();
    const input = InvitationInputSchema.safeParse({
      email: email === '' ? undefined : email,
      expiresInDays: lifetime,
    });
    if (!input.success) {
      setEmailError(messages.fields.errors.email);
      return;
    }
    setEmailError(undefined);
    create.mutate(input.data, { onSuccess: setCreated });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        {created ? (
          <>
            <DialogHeader>
              <DialogTitle>{t.createdTitle}</DialogTitle>
              <DialogDescription>
                {created.invitation.email
                  ? t.createdFor(created.invitation.email)
                  : t.createdForAnyone}
              </DialogDescription>
            </DialogHeader>
            <Stack gap="md">
              <CopyableCodeBlock value={created.url} />
              <Alert variant="warning">
                <AlertDescription>{t.shownOnce}</AlertDescription>
              </Alert>
            </Stack>
            <DialogFooter>
              <DialogClose asChild>
                <Button>{t.done}</Button>
              </DialogClose>
            </DialogFooter>
          </>
        ) : (
          <Stack asChild gap="lg">
            <form noValidate onSubmit={handleSubmit}>
              <DialogHeader>
                <DialogTitle>{t.title}</DialogTitle>
                <DialogDescription>{t.description}</DialogDescription>
              </DialogHeader>
              <FormField label={t.email} htmlFor={emailId} hint={t.emailHint} error={emailError}>
                <Input id={emailId} name="email" type="email" autoComplete="off" autoFocus />
              </FormField>
              <FormField label={t.lifetime} htmlFor={lifetimeId}>
                <SegmentedControl<LifetimeValue>
                  id={lifetimeId}
                  label={t.lifetime}
                  value={`${lifetime}`}
                  onValueChange={(days) => setLifetime(Number(days) as Lifetime)}
                  options={INVITATION_LIFETIMES_DAYS.map((days) => ({
                    value: `${days}` as const,
                    label: t.days(days),
                  }))}
                  className="w-fit"
                />
              </FormField>
              <ErrorAlert title={t.failed} error={create.error} />
              <DialogFooter>
                <DialogClose asChild>
                  <Button variant="outline">{messages.common.cancel}</Button>
                </DialogClose>
                <Button type="submit" loading={create.isPending}>
                  {t.submit}
                </Button>
              </DialogFooter>
            </form>
          </Stack>
        )}
      </DialogContent>
    </Dialog>
  );
}
