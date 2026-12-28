import {
  CORE_API_PATHS,
  DIRECTORY_SUGGESTIONS,
  type DirectoryAccountList,
  DirectoryQuerySchema,
} from '@ismou-workspace/contracts';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import type { AccountService } from '../accounts/account.service';
import type { EntityShareRepository } from '../entities/entity-share.repository';
import type { RequireAccount } from '../sessions/require-account.middleware';

/** Up to this many accounts, everyone knows everyone: the latest are suggested too. */
const SMALL_INSTANCE_ACCOUNTS = 20;

export interface DirectoryRoutesOptions {
  accountService: AccountService;
  shares: Pick<EntityShareRepository, 'listPartners'>;
  requireAccount: RequireAccount;
}

/** Other accounts, identity only: apps' servers read it to share resources between accounts. */
export function createDirectoryRoutes({
  accountService,
  shares,
  requireAccount,
}: DirectoryRoutesOptions) {
  /**
   * Whom the account shares with most lately; on a household's instance, the latest accounts
   * complete them.
   */
  function suggestionsFor(accountId: string) {
    const partners = shares.listPartners(accountId);
    const found = new Map(
      accountService.findInDirectory(partners).map((account) => [account.id, account]),
    );
    const suggested = partners.flatMap((id) => found.get(id) ?? []);
    if (suggested.length < DIRECTORY_SUGGESTIONS) {
      const taken = new Set([accountId, ...suggested.map(({ id }) => id)]);
      suggested.push(
        ...accountService
          .latestInSmallDirectory(SMALL_INSTANCE_ACCOUNTS)
          .filter(({ id }) => !taken.has(id)),
      );
    }
    return suggested.slice(0, DIRECTORY_SUGGESTIONS);
  }

  return new Hono()
    .get(
      CORE_API_PATHS.directory,
      requireAccount('directory:read'),
      validate('query', DirectoryQuerySchema),
      (context) => {
        context.header('Cache-Control', 'no-store');
        const query = context.req.valid('query');
        const accounts =
          'search' in query
            ? accountService.searchDirectory(query.search)
            : accountService.findInDirectory(query.ids);
        return context.json({ accounts } satisfies DirectoryAccountList);
      },
    )
    .get(CORE_API_PATHS.directorySuggestions, requireAccount('directory:read'), (context) => {
      context.header('Cache-Control', 'no-store');
      const accounts = suggestionsFor(context.get('current').account.id);
      return context.json({ accounts } satisfies DirectoryAccountList);
    });
}
