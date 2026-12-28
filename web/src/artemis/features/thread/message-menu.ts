import type { MenuItem } from '@ismou-workspace/ui';
import {
  ArrowsClockwiseIcon,
  CodeIcon,
  CopyIcon,
  CopySimpleIcon,
  ListIcon,
  PencilSimpleIcon,
} from '@phosphor-icons/react';
import type { ArtemisMessages } from '../../translations';

export interface PersonMenuOptions {
  t: ArtemisMessages;
  onCopy: () => void;
  /** Absent on a message still queued. */
  onEdit?: (() => void) | undefined;
  /** She is answering: nothing is edited meanwhile. */
  busy: boolean;
  /** Developer mode. */
  onRaw?: (() => void) | undefined;
}

export function personMenu({ t, onCopy, onEdit, busy, onRaw }: PersonMenuOptions): MenuItem[] {
  return [
    { id: 'copy', label: t.copy, icon: CopyIcon, onSelect: onCopy },
    ...(onEdit
      ? [
          {
            id: 'edit',
            label: t.edit,
            icon: PencilSimpleIcon,
            ...(busy ? { disabled: t.editLater } : { onSelect: onEdit }),
          },
        ]
      : []),
    ...(onRaw ? [{ id: 'raw', label: t.rawMessage, icon: CodeIcon, onSelect: onRaw }] : []),
  ];
}

export interface AnswerMenuOptions {
  t: ArtemisMessages;
  onCopy: () => void;
  /** An answer of several bubbles. */
  onCopyFull?: (() => void) | undefined;
  onRegenerate?: (() => void) | undefined;
  onSteps: () => void;
  onRaw?: (() => void) | undefined;
}

export function answerMenu(options: AnswerMenuOptions): MenuItem[] {
  const { t, onCopy, onCopyFull, onRegenerate, onSteps, onRaw } = options;
  return [
    { id: 'copy', label: t.copy, icon: CopyIcon, onSelect: onCopy },
    ...(onCopyFull
      ? [{ id: 'copy-full', label: t.copyFull, icon: CopySimpleIcon, onSelect: onCopyFull }]
      : []),
    ...(onRegenerate
      ? [
          {
            id: 'regenerate',
            label: t.regenerate,
            icon: ArrowsClockwiseIcon,
            onSelect: onRegenerate,
          },
        ]
      : []),
    { id: 'steps', label: t.seeSteps, icon: ListIcon, onSelect: onSteps },
    ...(onRaw ? [{ id: 'raw', label: t.rawMessage, icon: CodeIcon, onSelect: onRaw }] : []),
  ];
}
