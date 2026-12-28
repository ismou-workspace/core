import { describe, expect, it } from 'vitest';
import { PasswordResetInputSchema, PasswordResetLookupSchema } from '../src/password-resets.ts';

describe('password reset', () => {
  const token = 'k1AbXvq2_3-ZpQ9rStUvWxYz';

  it('takes the link’s token and a password of ten characters', () => {
    expect(PasswordResetLookupSchema.safeParse({ token }).success).toBe(true);
    expect(PasswordResetLookupSchema.safeParse({ token: 'short' }).success).toBe(false);
    expect(PasswordResetInputSchema.safeParse({ token, password: 'correct horse' }).success).toBe(
      true,
    );
    expect(PasswordResetInputSchema.safeParse({ token, password: 'short' }).success).toBe(false);
  });
});
