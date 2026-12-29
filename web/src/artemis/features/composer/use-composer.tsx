import { useUndoable } from '@ismou-workspace/app-react';
import { MAX_ATTACHMENTS } from '@ismou-workspace/artemis-contracts';
import {
  fileContentUrl,
  type OfferedType,
  useAttachments,
  useCapabilities,
  useEntityAttachments,
} from '@ismou-workspace/artemis-contracts/client';
import {
  BarZone,
  Composer,
  Dictation,
  type Joined,
  Uploads,
  useFilePicker,
} from '@ismou-workspace/ui';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { OfflineAnswer } from '../../answer/offline-answer';
import { useArtemisMessages } from '../../translations';
import type { ThreadSession } from '../thread/use-thread-session';
import { type AttachableType, AttachMenu } from './attach-menu';
import { ComposerLauncher } from './composer-launcher';
import { EverythingSearch } from './everything-search';
import { ItemPicker } from './item-picker';
import { useComposerKeys } from './use-composer-keys';
import { useDictation } from './use-dictation';
import { useDraft } from './use-draft';

const phone = () => window.matchMedia?.('(max-width: 700px)').matches === true;

function watchOnline(changed: () => void) {
  window.addEventListener('online', changed);
  window.addEventListener('offline', changed);
  return () => {
    window.removeEventListener('online', changed);
    window.removeEventListener('offline', changed);
  };
}

export interface ComposerOptions {
  /** What the draft is kept under: one per conversation. */
  draftKey: string;
  session: ThreadSession;
  navigate: (url: string) => void;
  /** Developer mode's gauge, beside the composer. */
  beside?: React.ReactNode;
}

/**
 * Where the person writes or speaks to her, with what is joined: the bar's zone of her page, and
 * where files dropped on the page go. Asleep, it searches.
 */
export function useComposer({ draftKey, session, navigate, beside }: ComposerOptions) {
  const t = useArtemisMessages();
  const { done } = useUndoable();
  const capabilities = useCapabilities().data;
  const asleep = capabilities?.asleep;
  const [text, setText] = useDraft(draftKey);
  const attachments = useAttachments();
  const entities = useEntityAttachments();
  const [picking, setPicking] = useState<AttachableType>();
  const [searching, setSearching] = useState(false);
  const [question, setQuestion] = useState<string>();
  const online = useSyncExternalStore(watchOnline, () => navigator.onLine);
  const frame = useRef<HTMLDivElement>(null);
  const field = () => frame.current?.querySelector('textarea');
  const caret = useRef<number>(undefined);

  const addFiles = (files: readonly File[]) => {
    if (files.length === 0) return;
    // Offline, "+" is there but files can't go anywhere yet: the reason is said, not hidden.
    if (asleep) {
      done({ message: t.offlineFiles });
      return;
    }
    if (files.length > MAX_ATTACHMENTS - attachments.attachments.length) {
      done({ message: t.tooMany });
    }
    attachments.add(
      files.map((file) => ({
        name: file.name,
        contentType: file.type,
        size: file.size,
        body: file,
      })),
    );
  };
  const picker = useFilePicker({ onPick: (picked) => addFiles(picked.map(({ file }) => file)) });

  // A refused file says why and leaves.
  const refused = attachments.attachments.find(
    ({ status }) => status === 'tooLarge' || status === 'failed',
  );
  useEffect(() => {
    if (!refused) return;
    done({ message: (refused.status === 'tooLarge' ? t.tooLarge : t.uploadFailed)(refused.name) });
    attachments.remove(refused.key);
  }, [refused, done, t, attachments.remove]);

  const something = attachments.attachments.length + entities.entities.length > 0;

  const send = (written: string) => {
    if (asleep) {
      if (written.trim()) setQuestion(written.trim());
      setText('');
      return;
    }
    if (!attachments.ready || (!written.trim() && !something)) return;
    const said = {
      text: written.trim(),
      fileIds: attachments.fileIds,
      entities: entities.attached,
    };
    setText('');
    session.say(said).then(
      () => {
        attachments.clear();
        entities.clear();
      },
      () => {
        setText((typed) => [written, typed].filter((part) => part.trim() !== '').join('\n'));
        done({ message: t.notSent });
      },
    );
  };

  const dictation = useDictation(capabilities?.dictation, (words, andSend) => {
    const at = Math.min(caret.current ?? text.length, text.length);
    const before = text.slice(0, at);
    const gap = before !== '' && !/\s$/.test(before) && words !== '' ? ' ' : '';
    const next = `${before}${gap}${words}${text.slice(at)}`;
    if (andSend) send(next);
    else setText(next);
  });

  useComposerKeys({
    arrival: dictation.active ? '' : draftKey,
    field,
    onSearch: () => (asleep ? field()?.focus() : setSearching(true)),
    onEscape: dictation.active ? dictation.cancel : undefined,
  });

  const uploads: Joined[] = [
    ...entities.entities.map((entity) => ({
      id: entity.key,
      name: entity.title,
      detail: entity.typeName,
      media: { image: entity.iconUrl },
    })),
    ...attachments.attachments.map(({ key, name, contentType, file, status }) => ({
      id: key,
      name,
      busy: status === 'uploading',
      ...(file && contentType.startsWith('image/')
        ? { preview: fileContentUrl(file.id) }
        : { media: { icon: 'file' as const } }),
    })),
  ];
  const closed = attachments.attachments.some(({ file }) => file?.closed);

  const composer = dictation.active ? (
    <Dictation
      seconds={dictation.seconds}
      writing={dictation.writing}
      onCancel={dictation.cancel}
      onKeep={() => void dictation.finish(false)}
      onSend={() => void dictation.finish(true)}
    />
  ) : (
    <Composer
      value={text}
      onValueChange={setText}
      onSend={() => send(text)}
      app={
        <span className="flex items-center">
          <ComposerLauncher />
          <AttachMenu onFiles={addFiles} onPickFiles={picker.open} onPickType={setPicking} />
        </span>
      }
      placeholder={asleep ? t.placeholderAsleep : phone() ? t.placeholderPhone : t.placeholder}
      pending={!online || (!asleep && (!attachments.ready || session.pending))}
      {...(!asleep && {
        attached: something,
        ...(uploads.length > 0 && {
          attachments: (
            <>
              <Uploads
                uploads={uploads}
                onRemove={(id) => {
                  attachments.remove(id);
                  entities.remove(id);
                }}
              />
              {closed && <p className="px-2 text-grey text-small">{t.cantRead}</p>}
            </>
          ),
        }),
        ...(session.running && !text.trim() && !something && { onStop: session.stop }),
      })}
      {...(capabilities?.dictation && {
        onDictate: () => {
          caret.current = field()?.selectionStart;
          void dictation.start();
        },
      })}
    />
  );

  const bar = (
    <>
      {picker.input}
      <BarZone
        above={
          asleep && question ? (
            <div data-surface className="rounded-box bg-white p-4 shadow-float">
              <OfflineAnswer reason={asleep} query={question} onNavigate={navigate} />
            </div>
          ) : dictation.heard ? (
            <p className="rounded-box bg-white p-3 shadow-float">{dictation.heard}</p>
          ) : undefined
        }
      >
        <div ref={frame} className="flex items-end gap-2">
          <div className="min-w-0 flex-1">{composer}</div>
          {beside}
        </div>
      </BarZone>
      {picking && (
        <ItemPicker
          type={picking}
          max={entities.remaining}
          onClose={() => setPicking(undefined)}
          onPick={(picked) => entities.add(picked, offered(picking))}
        />
      )}
      {searching && <EverythingSearch onClose={() => setSearching(false)} onNavigate={navigate} />}
    </>
  );

  return { bar, addFiles, asleep: Boolean(asleep) };
}

const offered = ({ id, name, plural, appId, appName, iconUrl }: AttachableType): OfferedType => ({
  id,
  name,
  plural,
  provider: { name: appName || appId, iconUrl: iconUrl ?? '' },
});
