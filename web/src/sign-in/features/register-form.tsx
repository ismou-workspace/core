import {
  PASSWORD_MIN_LENGTH,
  type RegistrationInput,
  RegistrationInputSchema,
} from '@ismou-workspace/core-contracts';
import { Button, ErrorAlert, FormField, Input, Stack } from '@ismou-workspace/ui';
import { type FieldErrors, parseForm } from '@ismou-workspace/web-kit';
import { type FormEvent, useState } from 'react';
import { useMessages } from '../../translations';

export interface RegisterFormProps {
  /** Receives the validated registration. */
  onSubmit: (input: RegistrationInput) => void;
  pending: boolean;
  error: Error | null;
  /** The button's label: "Create account" by default. */
  submitLabel?: string;
  /** The invitation the account is created with: its token goes along. */
  invitation?: { token: string; email: string | null };
}

export function RegisterForm({
  onSubmit,
  pending,
  error,
  submitLabel,
  invitation,
}: RegisterFormProps) {
  const t = useMessages();
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<typeof RegistrationInputSchema>>({});
  /** An invitation for one address: only that address may use it. */
  const invitedEmail = invitation?.email ?? undefined;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const result = parseForm(RegistrationInputSchema, values, {
      name: t.fields.errors.name,
      email: t.fields.errors.email,
      password: t.fields.errors.passwordLength(PASSWORD_MIN_LENGTH),
    });
    if (!result.success) {
      setFieldErrors(result.fieldErrors);
      return;
    }
    setFieldErrors({});
    onSubmit(invitation ? { ...result.data, invitation: invitation.token } : result.data);
  }

  return (
    <Stack asChild gap="md">
      <form noValidate onSubmit={handleSubmit}>
        <ErrorAlert title={t.signIn.register.failed} error={error} />
        <FormField label={t.fields.name} htmlFor="name" error={fieldErrors.name}>
          <Input name="name" autoComplete="name" autoFocus size="lg" />
        </FormField>
        <FormField
          label={t.fields.email}
          htmlFor="email"
          hint={invitedEmail && t.signIn.register.invitedEmail}
          error={fieldErrors.email}
        >
          <Input
            name="email"
            type="email"
            autoComplete="email"
            size="lg"
            defaultValue={invitedEmail}
            readOnly={invitedEmail !== undefined}
          />
        </FormField>
        <FormField
          label={t.fields.password}
          htmlFor="password"
          hint={t.fields.passwordHint(PASSWORD_MIN_LENGTH)}
          error={fieldErrors.password}
        >
          <Input name="password" type="password" autoComplete="new-password" size="lg" />
        </FormField>
        <Button type="submit" size="lg" loading={pending}>
          {submitLabel ?? t.signIn.register.submit}
        </Button>
      </form>
    </Stack>
  );
}
