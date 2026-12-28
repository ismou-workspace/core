import { SECURITY_EVENT_TOKEN_TYPE, type SecurityEvent } from '@ismou-workspace/contracts';
import type { TokenSigner } from '../oidc/token-signer.service';
import type { AppGateway } from './app.gateway';

/** A Security Event Token is pushed at once: a late retry signs a new one. */
const SECURITY_EVENT_TTL_MS = 5 * 60 * 1000;

export interface SecurityEventServiceOptions {
  signer: Pick<TokenSigner, 'sign'>;
  appGateway: Pick<AppGateway, 'pushSecurityEvent'>;
}

/** Where an event goes: an app, by its id (the token's audience) and its address. */
export interface SecurityEventRecipient {
  id: string;
  url: string;
}

/** Tells apps what happened to the platform (RFC 8417 tokens, pushed per RFC 8935). */
export function createSecurityEventService({ signer, appGateway }: SecurityEventServiceOptions) {
  return {
    /** Throws unless the app accepted the event. */
    async deliver(recipient: SecurityEventRecipient, event: SecurityEvent, subject: string) {
      const token = await signer.sign(
        SECURITY_EVENT_TOKEN_TYPE,
        recipient.id,
        { sub: subject, events: { [event]: {} } },
        SECURITY_EVENT_TTL_MS,
      );
      await appGateway.pushSecurityEvent(recipient.url, token);
    },
  };
}

export type SecurityEventService = ReturnType<typeof createSecurityEventService>;
