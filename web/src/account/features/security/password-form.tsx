import { PASSWORD_MIN_LENGTH, PasswordChangeSchema } from '@ismou-workspace/core-contracts';
import {
  Alert,
  AlertDescription,
  AlertTitle,
  Button,
  ErrorAlert,
  FormField,
  Input,
  SettingsSection,
  Stack,
} from '@ismou-workspace/ui';
import { type FieldErrors, parseForm } from '@ismou-workspace/web-kit';
import { CheckCircleIcon } from '@phosphor-icons/react';
import { type FormEvent, useState } from 'react';
import { useMessages } from '../../../translations';
import { useChangePassword } from './use-change-password';

type PasswordFieldErrors = Partial<
  Record<'currentPassword' | 'newPassword' | 'confirmation', string>
>;

/** Changes the password; every other browser signed in to the account is signed out. */
export function PasswordForm() {
  const messages = useMessages();
  const t = messages.account.security.password;
  const change = useChangePassword();
  const [fieldErrors, setFieldErrors] = useState<PasswordFieldErrors>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    const fieldMessages: FieldErrors<typeof PasswordChangeSchema> = {
      currentPassword: t.currentMissing,
      newPassword: messages.fields.errors.passwordLength(PASSWORD_MIN_LENGTH),
    };
    const result = parseForm(PasswordChangeSchema, values, fieldMessages);
    const errors: PasswordFieldErrors = result.success ? {} : { ...result.fieldErrors };
    if (values.confirmation !== values.newPassword) errors.confirmation = t.mismatch;
    setFieldErrors(errors);
    if (!result.success || errors.confirmation) return;
    change.mutate(result.data, { onSuccess: () => form.reset() });
  }

  return (
    <SettingsSection title={t.title} description={t.description}>
      <Stack asChild gap="md" className="max-w-sm">
        <form noValidate onSubmit={handleSubmit}>
          {change.isSuccess && (
            <Alert variant="success">
              <CheckCircleIcon />
              <AlertTitle>{t.changed}</AlertTitle>
              <AlertDescription>{t.changedDescription}</AlertDescription>
            </Alert>
          )}
          <ErrorAlert title={t.failed} error={change.error} />
          <FormField
            label={t.current}
            htmlFor="currentPassword"
            error={fieldErrors.currentPassword}
          >
            <Input name="currentPassword" type="password" autoComplete="current-password" />
          </FormField>
          <FormField
            label={t.new}
            htmlFor="newPassword"
            hint={messages.fields.passwordHint(PASSWORD_MIN_LENGTH)}
            error={fieldErrors.newPassword}
          >
            <Input name="newPassword" type="password" autoComplete="new-password" />
          </FormField>
          <FormField label={t.confirmation} htmlFor="confirmation" error={fieldErrors.confirmation}>
            <Input name="confirmation" type="password" autoComplete="new-password" />
          </FormField>
          <div>
            <Button type="submit" loading={change.isPending}>
              {t.submit}
            </Button>
          </div>
        </form>
      </Stack>
    </SettingsSection>
  );
}
