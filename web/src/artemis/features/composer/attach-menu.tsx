import type { AttachableTypes } from '@ismou-workspace/artemis-contracts';
import { useAttachableTypes } from '@ismou-workspace/artemis-contracts/client';
import { IconButton, Menu, type MenuItem } from '@ismou-workspace/ui';
import { CameraIcon, ImageIcon, PlusIcon } from '@phosphor-icons/react';
import { useRef } from 'react';
import { useArtemisMessages } from '../../translations';

export type AttachableType = AttachableTypes['types'][number];

/** The order of the shapes in the menu; the others follow, under their own heading. */
const SHAPES = ['event', 'person', 'note', 'message', 'file'];

const touch = () => window.matchMedia?.('(pointer: coarse)').matches === true;

export interface AttachMenuProps {
  onFiles: (files: File[]) => void;
  onPickFiles: () => void;
  onPickType: (type: AttachableType) => void;
}

/** The composer's `+`: a photo, files, then what the apps hold. */
export function AttachMenu({ onFiles, onPickFiles, onPickType }: AttachMenuProps) {
  const t = useArtemisMessages();
  const camera = useRef<HTMLInputElement>(null);
  const types = useAttachableTypes().data ?? [];
  const item = (type: AttachableType): MenuItem => ({
    id: type.id,
    label: type.plural,
    ...(type.iconUrl && { media: { image: type.iconUrl } }),
    onSelect: () => onPickType(type),
  });
  const known = SHAPES.flatMap((shape) => types.filter((type) => type.shape === shape));
  const others = types.filter((type) => !SHAPES.includes(type.shape));
  const items: MenuItem[] = [
    ...(touch()
      ? [
          {
            id: 'photo',
            label: t.takePhoto,
            icon: CameraIcon,
            onSelect: () => camera.current?.click(),
          },
        ]
      : []),
    {
      id: 'files',
      label: t.photosFiles,
      hint: t.photosFilesHint,
      icon: ImageIcon,
      onSelect: onPickFiles,
    },
    ...(known.length > 0 ? ['line' as const, ...known.map(item)] : []),
    ...(others.length > 0 ? [{ heading: t.otherApps }, ...others.map(item)] : []),
  ];
  return (
    <>
      <input
        ref={camera}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(event) => {
          onFiles([...(event.target.files ?? [])]);
          event.target.value = '';
        }}
      />
      <Menu
        items={items}
        align="start"
        trigger={<IconButton icon={PlusIcon} label={t.attach} weight="bold" />}
      />
    </>
  );
}
