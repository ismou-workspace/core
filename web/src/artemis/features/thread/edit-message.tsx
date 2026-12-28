import { EditMessage } from '@ismou-workspace/ui';
import { useRef } from 'react';
import { useArtemisMessages } from '../../translations';

export interface MessageEditorProps {
  initial: string;
  /** Messages follow this one: they stay in the other version. */
  followed: boolean;
  onSend: (text: string) => void;
  /** With what was typed, when it differs from the message. */
  onCancel: (draft: string | undefined) => void;
  original: string;
}

/** A message being edited in its place. Enter sends, except where one writes by touch. */
export function MessageEditor({
  initial,
  original,
  followed,
  onSend,
  onCancel,
}: MessageEditorProps) {
  const t = useArtemisMessages();
  const draft = useRef(initial);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: keys of the field inside.
    <div
      className="flex w-full flex-col gap-1.5"
      onChange={(event) => {
        const field: EventTarget = event.target;
        if (field instanceof HTMLTextAreaElement) draft.current = field.value;
      }}
      onKeyDown={(event) => {
        const touch = window.matchMedia?.('(pointer: coarse)').matches;
        if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || touch)
          return;
        const field = event.target;
        if (!(field instanceof HTMLTextAreaElement)) return;
        event.preventDefault();
        field.form?.requestSubmit();
      }}
    >
      <EditMessage
        initial={initial}
        onSend={(value) => onSend(value.trim())}
        onCancel={() => onCancel(draft.current === original ? undefined : draft.current)}
      />
      {followed && <p className="self-end text-grey text-small">{t.editKeeps}</p>}
    </div>
  );
}
