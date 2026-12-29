import { exportUrl } from '@ismou-workspace/artemis-contracts/client';
import { fillPath } from '@ismou-workspace/contracts';
import { CORE_PAGE_PATHS } from '@ismou-workspace/core-contracts';
import type { MenuItem } from '@ismou-workspace/ui';
import { ARTEMIS_PATHS } from '../../app.paths';
import type { ArtemisMessages } from '../../translations';

const SETTINGS = fillPath(CORE_PAGE_PATHS.settingsApp, { appId: 'artemis' });
const SKILLS = fillPath(CORE_PAGE_PATHS.settingsAppPage, { appId: 'artemis', page: 'skills' });

export interface NameMenuOptions {
  t: ArtemisMessages;
  main: boolean;
  /** None for a conversation not started yet. */
  conversationId: string | undefined;
  go: (path: string) => void;
  onConversations: () => void;
  onRename: () => void;
  onDelete: () => void;
  onDeleteAll: () => void;
}

/** What her name's menu offers, on the main conversation and on a side one. */
export function nameMenu(options: NameMenuOptions): MenuItem[] {
  const { t, main, conversationId, go } = options;
  const download = conversationId
    ? [
        {
          id: 'download',
          label: t.download,
          onSelect: () => window.location.assign(exportUrl(conversationId)),
        },
      ]
    : [];
  const fresh = { id: 'new', label: t.new, onSelect: () => go(ARTEMIS_PATHS.newConversation) };
  if (main) {
    // A new conversation is in the Conversations dialog, not here.
    return [
      { id: 'conversations', label: t.conversations, onSelect: options.onConversations },
      { id: 'memory', label: t.memory, onSelect: () => go(SETTINGS) },
      { id: 'skills', label: t.skills, onSelect: () => go(SKILLS) },
      { id: 'settings', label: t.settings, onSelect: () => go(SETTINGS) },
      'line',
      ...download,
      { id: 'delete-all', label: t.deleteAllItem, danger: true, onSelect: options.onDeleteAll },
    ];
  }
  return [
    fresh,
    { id: 'back', label: t.back, onSelect: () => go(ARTEMIS_PATHS.main) },
    ...(conversationId
      ? [
          { id: 'rename', label: t.rename, onSelect: options.onRename },
          ...download,
          { id: 'delete', label: t.deleteItem, danger: true, onSelect: options.onDelete },
        ]
      : []),
  ];
}
