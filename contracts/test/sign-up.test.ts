import { describe, expect, it } from 'vitest';
import { RegistrationInputSchema } from '../src/core-api.ts';
import { InvitationInputSchema, RegistrationPolicySchema } from '../src/sign-up.ts';

describe('InvitationInputSchema', () => {
  it('lasts a week unless told otherwise, and only 1, 7 or 30 days', () => {
    expect(InvitationInputSchema.parse({})).toEqual({ expiresInDays: 7 });
    expect(InvitationInputSchema.parse({ expiresInDays: 30 }).expiresInDays).toBe(30);
    expect(InvitationInputSchema.safeParse({ expiresInDays: 365 }).success).toBe(false);
  });

  it('keeps the address it is for as sign-up reads it', () => {
    expect(InvitationInputSchema.parse({ email: ' Ada@Example.com ' }).email).toBe(
      'ada@example.com',
    );
    expect(InvitationInputSchema.safeParse({ email: 'not an address' }).success).toBe(false);
  });
});

describe('RegistrationInputSchema', () => {
  const input = { email: 'ada@example.com', name: 'Ada', password: 'correct horse battery' };

  it('takes an invitation token, never anything else in its place', () => {
    expect(RegistrationInputSchema.parse(input).invitation).toBeUndefined();
    const token = 'k1AbXvq2_3-ZpQ9rStUvWxYz';
    expect(RegistrationInputSchema.parse({ ...input, invitation: token }).invitation).toBe(token);
    expect(RegistrationInputSchema.safeParse({ ...input, invitation: 'short' }).success).toBe(
      false,
    );
    expect(
      RegistrationInputSchema.safeParse({ ...input, invitation: '../../../../etc/passwd!' })
        .success,
    ).toBe(false);
  });
});

describe('RegistrationPolicySchema', () => {
  it('tells a refused invitation apart from none', () => {
    const policy = { mode: 'invitation', invitation: null, invitationRefused: true };
    expect(RegistrationPolicySchema.parse(policy)).toEqual(policy);
    expect(
      RegistrationPolicySchema.safeParse({ mode: 'invitation', invitation: null }).success,
    ).toBe(false);
  });

  it('carries whom an invitation is for and from', () => {
    const invitation = { email: null, name: 'Grace', invitedBy: 'Ada' };
    const policy = { mode: 'invitation', invitation, invitationRefused: false };
    expect(RegistrationPolicySchema.parse(policy)).toEqual(policy);
  });
});
