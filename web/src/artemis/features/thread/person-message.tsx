import { useUndoable } from '@ismou-workspace/app-react';
import type { ArtemisUIMessage, MessageEntity } from '@ismou-workspace/artemis-contracts';
import {
  attachedEntitiesOf,
  attachedFilesOf,
  fileIdOf,
  textOf,
} from '@ismou-workspace/artemis-contracts/client';
import { BranchPager, Bubble, List, Reaction, Row } from '@ismou-workspace/ui';
import { memo } from 'react';
import { FileRows } from '../../answer/file-rows';
import { useArtemisMessages } from '../../translations';
import { MessageEditor } from './edit-message';
import type { MessageActions } from './message-actions';
import { personMenu } from './message-menu';
import { useCopy } from './use-copy';
import { MESSAGE_ID_ATTRIBUTE } from './use-message-focus';

export interface PersonMessageProps {
  message: ArtemisUIMessage;
  /** The emoji her answer reacted with. */
  reaction: string | undefined;
  busy: boolean;
  asleep: boolean;
  /** Nothing follows it. */
  last: boolean;
  focused: boolean;
  /** What the message holds while it is edited. */
  draft: string | undefined;
  actions: MessageActions;
}

function Entities({ entities }: { entities: readonly MessageEntity[] }) {
  return (
    <div className="w-full max-w-115 self-end">
      <List>
        {entities.map((entity) => (
          <Row
            key={`${entity.providerId}:${entity.id}`}
            title={entity.title}
            detail={entity.providerName}
          />
        ))}
      </List>
    </div>
  );
}

/** What the person sent: what they attached, then what they wrote, and its versions. */
export const PersonMessage = memo(function PersonMessage({
  message,
  reaction,
  busy,
  asleep,
  last,
  focused,
  draft,
  actions,
}: PersonMessageProps) {
  const t = useArtemisMessages();
  const copy = useCopy();
  const { done } = useUndoable();
  const setEditing = (value: string | undefined) => actions.setEditing(message.id, value);
  const text = textOf(message.parts);
  const files = attachedFilesOf(message.parts).flatMap((file) => {
    const id = fileIdOf(file.url);
    return id
      ? [
          {
            file: {
              id,
              name: file.filename ?? '',
              contentType: file.mediaType,
              size: 0,
              origin: 'person' as const,
            },
            label: '',
          },
        ]
      : [];
  });
  const entities = attachedEntitiesOf(message.parts);
  const versions = message.metadata?.versionIds ?? [];
  // Still being sent: nothing to do with it yet.
  const sent = !message.id.startsWith('sent-');

  const cancel = (discarded: string | undefined) => {
    setEditing(undefined);
    if (discarded !== undefined) {
      done({ message: t.editDiscarded, undo: async () => setEditing(discarded) });
    }
  };

  return (
    <div
      data-voice="me"
      {...{ [MESSAGE_ID_ATTRIBUTE]: message.id }}
      className={`flex flex-col gap-1.5 ${focused ? 'rounded-control bg-mist' : ''}`}
    >
      {files.length > 0 && (
        <div className="self-end">
          <FileRows files={files} />
        </div>
      )}
      {entities.length > 0 && <Entities entities={entities} />}
      {draft !== undefined ? (
        <MessageEditor
          initial={draft}
          original={text}
          followed={!last}
          onCancel={cancel}
          onSend={(value) => {
            setEditing(undefined);
            void actions.edit(message, value).then((accepted) => {
              if (!accepted) setEditing(value);
            });
          }}
        />
      ) : (
        (text !== '' || reaction !== undefined) && (
          <Bubble
            from="me"
            {...(sent && {
              actions: personMenu({
                t,
                busy,
                onCopy: () => copy(text, t.copied),
                onEdit: asleep ? undefined : () => setEditing(text),
                onRaw: actions.seeRaw && (() => actions.seeRaw?.(message.id)),
              }),
            })}
            {...(reaction !== undefined && {
              reaction: <Reaction sign={reaction} label={t.reaction} />,
            })}
          >
            {text}
          </Bubble>
        )
      )}
      {versions.length > 1 && (
        <fieldset disabled={busy} aria-label={t.version} className="self-end">
          <BranchPager
            index={versions.indexOf(message.id)}
            count={versions.length}
            onSelect={(index) => {
              const id = versions[index];
              if (id) actions.showVersion(id);
            }}
          />
        </fieldset>
      )}
    </div>
  );
});
