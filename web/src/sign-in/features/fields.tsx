import { PASSWORD_MIN_LENGTH } from '@ismou-workspace/core-contracts';
import { Field, type FieldProps } from '@ismou-workspace/ui';
import { type KeyboardEvent, useState } from 'react';
import { z } from 'zod';
import { useMessages } from '../../translations';

/** A password with its eye (from `Field`), saying when Caps Lock is on. */
export function PasswordField(props: Omit<FieldProps, 'type'>) {
  const t = useMessages().signIn;
  const [caps, setCaps] = useState(false);
  const watch = (event: KeyboardEvent) => setCaps(event.getModifierState('CapsLock'));
  return (
    <Field
      {...props}
      type="password"
      {...(caps && { help: t.capsLock })}
      onKeyDown={watch}
      onKeyUp={watch}
      onBlur={() => setCaps(false)}
    />
  );
}

/** What is wrong with what was typed, `undefined` when nothing is. */
export function useCheck() {
  const t = useMessages().signIn.errors;
  return {
    email: (value: string) => {
      if (!value.trim()) return t.emailMissing;
      return z.email().safeParse(value.trim()).success ? undefined : t.emailInvalid;
    },
    name: (value: string) => (value.trim() ? undefined : t.nameMissing),
    password: (value: string) => (value ? undefined : t.passwordMissing),
    newPassword: (value: string) => {
      if (!value) return t.passwordMissing;
      return value.length < PASSWORD_MIN_LENGTH ? t.passwordShort : undefined;
    },
  };
}
