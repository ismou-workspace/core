import type { IncomingMessage } from 'node:http';
import type { HttpBindings } from '@hono/node-server';
import { RESPONSE_ALREADY_SENT } from '@hono/node-server/utils/response';
import { CORE_PROTOCOL_PATHS, fillPath, RETURN_TO_PARAM } from '@ismou-workspace/contracts';
import {
  CORE_INTERACTION_PATHS,
  CORE_PAGE_PATHS,
  type ConsentDecisionResult,
  type ConsentRequest,
} from '@ismou-workspace/core-contracts';
import { type Context, Hono } from 'hono';
import { createMiddleware } from 'hono/factory';
import { HTTPException } from 'hono/http-exception';
import type Provider from 'oidc-provider';
import type { Interaction, InteractionResults } from 'oidc-provider';
import type { BrowserSessionService } from '../sessions/browser-session.service';
import type { CoreCookies } from '../sessions/core.cookies';
import type { InteractionService } from './interaction.service';

export interface OidcRoutesOptions {
  /** The core's origin: the only one allowed to post consent decisions. */
  coreUrl: string;
  provider: Provider;
  interactionService: InteractionService;
  browserSessions: BrowserSessionService;
  cookies: CoreCookies;
}

type OidcContext = Context<{ Bindings: HttpBindings }>;

/**
 * Presents a request to `oidc-provider` as made to the core's public address: it builds its
 * addresses (discovery, redirects) and decides on secure cookies from the request (`proxy`, see
 * `oidc.provider.ts`). Behind a TLS proxy the core sees plain http; an installed app reaches it on
 * the loopback interface: either way, the issuer's protocol and host are the public ones.
 */
function asPublicRequest(incoming: IncomingMessage, coreUrl: string): IncomingMessage {
  const { protocol, host } = new URL(coreUrl);
  incoming.headers['x-forwarded-proto'] = protocol.slice(0, -1);
  incoming.headers['x-forwarded-host'] = host;
  return incoming;
}

/**
 * Mounts `oidc-provider` (a Koa app working on Node's req/res) under the issuer path, and
 * resolves its interactions: the core browser session signs in, the consent page consents.
 */
export function createOidcRoutes({
  coreUrl,
  provider,
  interactionService,
  browserSessions,
  cookies,
}: OidcRoutesOptions) {
  const handleWithProvider = provider.callback();
  const mountPath = CORE_PROTOCOL_PATHS.oidcIssuer;

  function signedInAccountId(context: OidcContext): string | undefined {
    const token = cookies.session.read(context);
    return token ? browserSessions.findAccountId(token) : undefined;
  }

  const userAgentOf = (context: OidcContext) => context.req.header('user-agent') ?? '';

  /** The interaction of this browser (its interaction cookie), which must be the one named. */
  /**
   * The apps are one site with the core: only the exact origin tells a request of the core's
   * pages from one of an app's (the rule `createApiApp` applies under `/api`).
   */
  const own = new URL(coreUrl).origin;
  const ownOrigin = createMiddleware(async (context, next) => {
    const sent = context.req.header('origin');
    const unnamed = sent === undefined || sent === 'null';
    if (unnamed ? context.req.header('sec-fetch-site') !== 'same-origin' : sent !== own) {
      throw new HTTPException(403, { message: 'This request comes from elsewhere.' });
    }
    await next();
  });

  async function interactionOf(context: OidcContext): Promise<Interaction> {
    const { outgoing } = context.env;
    const incoming = asPublicRequest(context.env.incoming, coreUrl);
    const interaction = await provider.interactionDetails(incoming, outgoing).catch(() => {
      throw new HTTPException(404, { message: 'This sign-in expired: start again from the app.' });
    });
    if (interaction.uid !== context.req.param('uid')) {
      throw new HTTPException(404, { message: 'This sign-in expired: start again from the app.' });
    }
    return interaction;
  }

  function requireAccountId(context: OidcContext): string {
    const accountId = signedInAccountId(context);
    if (!accountId) throw new HTTPException(401, { message: 'Sign in required.' });
    return accountId;
  }

  /** Ends the interaction; the browser follows the returned URL back to the provider. */
  async function decide(context: OidcContext, result: InteractionResults) {
    const { outgoing } = context.env;
    const incoming = asPublicRequest(context.env.incoming, coreUrl);
    const redirectTo = await provider.interactionResult(incoming, outgoing, result, {
      mergeWithLastSubmission: false,
    });
    return context.json({ redirectTo } satisfies ConsentDecisionResult);
  }

  return (
    new Hono<{ Bindings: HttpBindings }>()
      .all(`${mountPath}/*`, (context) => {
        // Same contract as Express mounting: the provider derives its mount path from originalUrl.
        const request: IncomingMessage & { originalUrl?: string } = asPublicRequest(
          context.env.incoming,
          coreUrl,
        );
        request.originalUrl = request.url;
        request.url = request.url?.slice(mountPath.length) || '/';
        handleWithProvider(request, context.env.outgoing);
        return RESPONSE_ALREADY_SENT;
      })

      .get(CORE_INTERACTION_PATHS.interaction, async (context) => {
        const accountId = signedInAccountId(context);
        if (!accountId) {
          // Absolute, on the core's public address: the pages are the web client's, wherever the
          // request came in (a development proxy in front of the API, for one).
          const signInUrl = new URL(CORE_PAGE_PATHS.signIn, coreUrl);
          signInUrl.searchParams.set(RETURN_TO_PARAM, new URL(context.req.url).pathname);
          return context.redirect(signInUrl.href);
        }
        const interaction = await interactionOf(context);
        const outcome = await interactionService.resolve(
          interaction,
          accountId,
          userAgentOf(context),
        );
        if (outcome.kind === 'consent-required') {
          return context.redirect(
            new URL(fillPath(CORE_PAGE_PATHS.consent, { uid: interaction.uid }), coreUrl).href,
          );
        }
        const { outgoing } = context.env;
        const incoming = asPublicRequest(context.env.incoming, coreUrl);
        await provider.interactionFinished(incoming, outgoing, outcome.result, {
          mergeWithLastSubmission: false,
        });
        return RESPONSE_ALREADY_SENT;
      })

      .get(CORE_INTERACTION_PATHS.consentRequest, async (context) => {
        const accountId = requireAccountId(context);
        const interaction = await interactionOf(context);
        context.header('Cache-Control', 'no-store');
        return context.json(
          interactionService.consentRequest(
            interaction,
            accountId,
            userAgentOf(context),
          ) satisfies ConsentRequest,
        );
      })

      // Cookie-authenticated decisions: only the core's own pages may post them.
      .use(CORE_INTERACTION_PATHS.consent, ownOrigin)
      .use(CORE_INTERACTION_PATHS.denial, ownOrigin)
      .post(CORE_INTERACTION_PATHS.consent, async (context) => {
        const accountId = requireAccountId(context);
        const interaction = await interactionOf(context);
        return decide(
          context,
          await interactionService.allow(interaction, accountId, userAgentOf(context)),
        );
      })
      .post(CORE_INTERACTION_PATHS.denial, async (context) => {
        const accountId = requireAccountId(context);
        const interaction = await interactionOf(context);
        return decide(context, interactionService.deny(interaction, accountId));
      })
  );
}
