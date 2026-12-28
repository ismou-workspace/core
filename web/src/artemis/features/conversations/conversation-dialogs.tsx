import { useUndoable } from '@ismou-workspace/app-react';
import type { ConversationSummary } from '@ismou-workspace/artemis-contracts';
import {
  useDeleteAllConversations,
  useDeleteConversation,
  useUpdateConversation,
} from '@ismou-workspace/artemis-contracts/client';
import { Button, Dialog, Field } from '@ismou-workspace/ui';
import { useState } from 'react';
import { useArtemisMessages } from '../../translations';

const MAX_TITLE = 200;

export function RenameDialog({
  conversation,
  onClose,
}: {
  conversation: Pick<ConversationSummary, 'id' | 'title'>;
  onClose: () => void;
}) {
  const t = useArtemisMessages();
  const { done } = useUndoable();
  const update = useUpdateConversation();
  const [title, setTitle] = useState(conversation.title ?? '');
  const named = title.trim();
  const tooLong = named.length > MAX_TITLE;

  const rename = () => {
    if (!named || tooLong) return;
    const set = (value: string) =>
      update.mutateAsync({ conversationId: conversation.id, update: { title: value } });
    const before = conversation.title;
    set(named).then(
      () =>
        done({
          message: t.renamed,
          ...(before && { undo: () => set(before) }),
        }),
      () => done({ message: t.actionFailed }),
    );
    onClose();
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={t.rename}
      actions={
        <>
          <Button onClick={onClose}>{t.cancel}</Button>
          <Button variant="ink" disabled={!named || tooLong} onClick={rename}>
            {t.save}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          rename();
        }}
      >
        <Field
          label={t.titleLabel}
          value={title}
          autoFocus
          onChange={(event) => setTitle(event.target.value)}
          {...(tooLong && { error: t.tooLong })}
        />
      </form>
    </Dialog>
  );
}

function ConfirmDialog({
  title,
  text,
  action,
  onClose,
  onConfirm,
}: {
  title: string;
  text: string;
  action: string;
  onClose: () => void;
  onConfirm: () => void;
}) {
  const t = useArtemisMessages();
  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      actions={
        <>
          <Button onClick={onClose}>{t.cancel}</Button>
          <Button
            variant="ink"
            onClick={() => {
              onConfirm();
              onClose();
            }}
          >
            {action}
          </Button>
        </>
      }
    >
      <p>{text}</p>
    </Dialog>
  );
}

export function DeleteDialog({
  conversation,
  onClose,
  onDeleted,
}: {
  conversation: Pick<ConversationSummary, 'id' | 'title'>;
  onClose: () => void;
  onDeleted: (id: string) => void;
}) {
  const t = useArtemisMessages();
  const { done } = useUndoable();
  const remove = useDeleteConversation();
  return (
    <ConfirmDialog
      title={t.deleteTitle(conversation.title ?? t.new)}
      text={t.deleteText}
      action={t.deleteItem}
      onClose={onClose}
      onConfirm={() =>
        void remove.mutateAsync(conversation.id).then(
          () => {
            done({ message: t.deleted });
            onDeleted(conversation.id);
          },
          () => done({ message: t.actionFailed }),
        )
      }
    />
  );
}

export function DeleteAllDialog({
  others,
  onClose,
  onDeleted,
}: {
  /** How many conversations besides the main one. */
  others: number;
  onClose: () => void;
  onDeleted: () => void;
}) {
  const t = useArtemisMessages();
  const { done } = useUndoable();
  const remove = useDeleteAllConversations();
  return (
    <ConfirmDialog
      title={t.deleteAllTitle}
      text={t.deleteAllText(others)}
      action={t.deleteAll}
      onClose={onClose}
      onConfirm={() =>
        void remove.mutateAsync().then(
          () => {
            done({ message: t.allDeleted });
            onDeleted();
          },
          () => done({ message: t.actionFailed }),
        )
      }
    />
  );
}
