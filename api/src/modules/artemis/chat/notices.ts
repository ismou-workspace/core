import type { Locale } from '@ismou-workspace/contracts';
import type { ConversationRepository } from '../conversations/conversation.repository';
import { wordsOf } from '../conversations/conversation-export';
import type { MessageRepository } from '../conversations/message.repository';
import type { ArtemisPlatform } from '../platform';
import type { TurnIdentity } from './turn-registry';

/* The two things Artemis tells an account when no page of theirs is following. */

/** The most of an answer a notification quotes. */
const EXCERPT_LENGTH = 120;

const TITLES: Record<Locale, { replied: string; needsAnswer: string }> = {
  en: { replied: 'Artemis replied', needsAnswer: 'Artemis needs your answer' },
  fr: { replied: 'Artemis a répondu', needsAnswer: 'Artemis attend votre réponse' },
};

export interface NoticesOptions {
  conversations: Pick<ConversationRepository, 'find'>;
  messages: Pick<MessageRepository, 'listByConversation'>;
  notifications: ArtemisPlatform['notifications'];
}

export function createNotices({ conversations, messages, notifications }: NoticesOptions) {
  /** Posted under the conversation's id: a newer one replaces it. */
  function post(
    { accountId, conversationId }: TurnIdentity,
    kind: keyof (typeof TITLES)['en'],
    body: string,
  ) {
    const record = conversations.find(conversationId);
    if (!record) return;
    const written = body.replace(/\s+/g, ' ').trim().slice(0, EXCERPT_LENGTH);
    const messages = {
      en: { title: TITLES.en[kind], body: written },
      fr: { title: TITLES.fr[kind], body: written },
    };
    notifications.post({
      accountId,
      level: kind === 'needsAnswer' ? 'important' : 'normal',
      messages,
      path: record.isMain ? '/' : `/conversations/${conversationId}`,
      tag: conversationId,
    });
  }

  return {
    replied(identity: TurnIdentity): void {
      const answer = messages
        .listByConversation(identity.conversationId)
        .find(({ id }) => id === identity.messageId);
      post(identity, 'replied', answer ? wordsOf(answer) : '');
    },

    /** An approval left open: what it is about. */
    needsAnswer: (identity: TurnIdentity, about: string): void =>
      post(identity, 'needsAnswer', about),
  };
}

export type Notices = ReturnType<typeof createNotices>;
