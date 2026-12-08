import { type SignInInput, SignInInputSchema } from '@ismou-workspace/core-contracts';
import { Button, ErrorAlert, FormField, Input, Stack } from '@ismou-workspace/ui';
import { type FieldErrors, parseForm } from '@ismou-workspace/web-kit';
import { type FormEvent, useState } from 'react';
import { useMessages } from '../../translations';

export interface SignInFormProps {
  /** Receives the validated credentials. */
  onSubmit: (input: SignInInput) => void;
  pending: boolean;
  error: Error | null;
}

export function SignInForm({ onSubmit, pending, error }: SignInFormProps) {
  const t = useMessages();
  const [fieldErrors, setFieldErrors] = useState<FieldErrors<typeof SignInInputSchema>>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const result = parseForm(SignInInputSchema, values, {
      email: t.fields.errors.email,
      password: t.fields.errors.password,
    });
    if (!result.success) {
      setFieldErrors(result.fieldErrors);
      return;
    }
    setFieldErrors({});
    onSubmit(result.data);
  }

  return (
    <Stack asChild gap="md">
      <form noValidate onSubmit={handleSubmit}>
        <ErrorAlert title={t.signIn.signIn.failed} error={error} />
        <FormField label={t.fields.email} htmlFor="email" error={fieldErrors.email}>
          <Input name="email" type="email" autoComplete="email" autoFocus size="lg" />
        </FormField>
        <FormField label={t.fields.password} htmlFor="password" error={fieldErrors.password}>
          <Input name="password" type="password" autoComplete="current-password" size="lg" />
        </FormField>
        <Button type="submit" size="lg" loading={pending}>
          {t.signIn.signIn.submit}
        </Button>
      </form>
    </Stack>
  );
}
