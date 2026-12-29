import type { ConversationSummary, SearchKind } from '@ismou-workspace/artemis-contracts';
import { useConversations, useSearch } from '@ismou-workspace/artemis-contracts/client';
import { useLocale } from '@ismou-workspace/translations/react';
import {
  Artemis,
  Button,
  Dialog,
  Dot,
  Field,
  IconButton,
  Menu,
  type MenuItem,
  Spinner,
} from '@ismou-workspace/ui';
import { ChatCircleIcon, DotsThreeIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { ARTEMIS_PATHS, conversationPath, MESSAGE_PARAM } from '../../app.paths';
import { useArtemisMessages } from '../../translations';
import { dayLabel, dayOf } from '../thread/days';
import { Highlight } from './highlight';

export interface ConversationsDialogProps {
  current: string | undefined;
  onClose: () => void;
  onGo: (path: string) => void;
  onRename: (conversation: ConversationSummary) => void;
  onDelete: (conversation: ConversationSummary) => void;
}

const pathOf = (id: string, main: boolean, message?: string) =>
  `${main ? ARTEMIS_PATHS.main : conversationPath(id)}${
    message ? `?${MESSAGE_PARAM}=${encodeURIComponent(message)}` : ''
  }`;

interface ItemProps {
  face: React.ReactNode;
  title: React.ReactNode;
  detail: React.ReactNode;
  current?: boolean;
  unread?: string | undefined;
  onOpen: () => void;
  actions?: React.ReactNode;
}

function Item({ face, title, detail, current, unread, onOpen, actions }: ItemProps) {
  return (
    <li
      className={`relative flex min-h-14 items-center gap-3 rounded-inner p-2 ${current ? 'bg-mist' : ''}`}
    >
      {face}
      <button
        type="button"
        aria-current={current || undefined}
        onClick={onOpen}
        className="flex min-h-11 min-w-0 flex-1 flex-col justify-center text-left after:absolute after:inset-0"
      >
        <b className="block w-full truncate font-medium">{title}</b>
        <small className="block w-full truncate text-grey text-small">{detail}</small>
      </button>
      {unread && <Dot tint="pink" size={8} label={unread} />}
      {actions && <span className="relative z-local-1">{actions}</span>}
    </li>
  );
}

/** The conversations, and the search of what was said in them. */
export function ConversationsDialog({
  current,
  onClose,
  onGo,
  onRename,
  onDelete,
}: ConversationsDialogProps) {
  const t = useArtemisMessages();
  const locale = useLocale();
  const list = useConversations().data ?? [];
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<SearchKind>();
  const searching = query.trim() !== '';
  const search = useSearch(query, kind, searching);
  const main = list.find(({ isMain }) => isMain);
  const ordered = [...list].sort((a, b) => Number(b.isMain) - Number(a.isMain));
  const icon = (
    <span className="grid size-11 shrink-0 place-items-center">
      <ChatCircleIcon aria-hidden className="size-5" />
    </span>
  );
  const face = (isMain: boolean) => (isMain ? <Artemis size={44} follows={false} /> : icon);

  const titleOf = (title: string | null, isMain: boolean) =>
    isMain ? t.mainConversation : (title ?? t.new);

  const item = (conversation: ConversationSummary) => {
    const title = titleOf(conversation.title, conversation.isMain);
    const actions: MenuItem[] = [
      { id: 'rename', label: t.rename, onSelect: () => onRename(conversation) },
      { id: 'delete', label: t.deleteItem, danger: true, onSelect: () => onDelete(conversation) },
    ];
    return (
      <Item
        key={conversation.id}
        face={face(conversation.isMain)}
        title={<Highlight text={title} query={query.trim()} />}
        detail={
          conversation.running
            ? t.answering
            : conversation.unread
              ? t.newAnswerDot
              : dayLabel(dayOf(conversation.updatedAt), t, locale)
        }
        current={conversation.id === current}
        unread={conversation.unread ? t.newAnswerDot : undefined}
        onOpen={() => onGo(pathOf(conversation.id, conversation.isMain))}
        {...(!conversation.isMain && {
          actions: (
            <Menu
              items={actions}
              align="end"
              trigger={
                <IconButton icon={DotsThreeIcon} label={t.actionsFor(title)} weight="bold" />
              }
            />
          ),
        })}
      />
    );
  };

  const groups = search.results.data?.groups ?? [];
  const total = (wanted: SearchKind) => groups.find((group) => group.kind === wanted)?.total ?? 0;
  const chips: { id: SearchKind | undefined; label: string; count: number }[] = [
    { id: undefined, label: t.all, count: total('conversations') + total('messages') },
    { id: 'conversations', label: t.conversationsKind, count: total('conversations') },
    { id: 'messages', label: t.messagesKind, count: total('messages') },
  ];
  const found = groups.flatMap((group) => {
    if (kind && group.kind !== kind) return [];
    if (group.kind === 'conversations') return group.items.map(item);
    return group.items.map((message) => {
      const isMain = message.conversation.id === main?.id;
      return (
        <Item
          key={message.id}
          face={face(isMain)}
          title={titleOf(message.conversation.title, isMain)}
          detail={<Highlight text={message.excerpt} query={query.trim()} />}
          onOpen={() => onGo(pathOf(message.conversation.id, isMain, message.id))}
        />
      );
    });
  });

  return (
    <Dialog
      open
      onClose={onClose}
      title={t.conversations}
      actions={
        <>
          <Button onClick={onClose}>{t.close}</Button>
          <Button variant="ink" onClick={() => onGo(ARTEMIS_PATHS.newConversation)}>
            {t.new}
          </Button>
        </>
      }
    >
      <Field
        label={t.search}
        hideLabel
        placeholder={t.search}
        search
        type="search"
        autoComplete="off"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onClear={() => setQuery('')}
      />
      {searching ? (
        <>
          <div className="flex gap-2">
            {chips.map(({ id, label, count }) => (
              <Button
                key={label}
                variant={kind === id ? 'ink' : 'mist'}
                aria-pressed={kind === id}
                disabled={count === 0 && id !== undefined}
                onClick={() => setKind(id)}
              >
                {`${label} ${count}`}
              </Button>
            ))}
          </div>
          {search.results.isError ? (
            <p className="py-6 text-center text-grey">{`${t.searchFailed} · ${t.searchFailedText}`}</p>
          ) : search.loading ? (
            <Spinner className="mx-auto my-6" label={t.searching} />
          ) : found.length === 0 ? (
            <p className="py-6 text-center text-grey">
              {`${t.noResultsFor(search.settled)} · ${t.noResultsText}`}
            </p>
          ) : (
            <ul className="grid max-h-80 gap-1 overflow-y-auto">{found}</ul>
          )}
        </>
      ) : (
        <>
          <ul className="grid max-h-80 gap-1 overflow-y-auto">{ordered.map(item)}</ul>
          {list.every(({ isMain }) => isMain) && <p className="text-grey">{t.noneStarted}</p>}
        </>
      )}
    </Dialog>
  );
}
