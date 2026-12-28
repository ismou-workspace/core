import { fileContentUrl } from '@ismou-workspace/artemis-contracts/client';
import { useSharedMessages } from '@ismou-workspace/translations/react';
import { buttonStyles, List, Row } from '@ismou-workspace/ui';
import { kindOf } from '@ismou-workspace/ui/brand/kind-icons';
import { ImageAnswer } from '@ismou-workspace/ui/rich';
import type { FileReference } from './answer-markdown';

/** The files an answer links to: its pictures in a frame, the others as rows with a download. */
export function FileRows({ files }: { files: readonly FileReference[] }) {
  const t = useSharedMessages().common;
  const pictures = files.filter(({ file }) => file.contentType.startsWith('image/'));
  const others = files.filter((each) => !pictures.includes(each));
  return (
    <div className="grid w-full max-w-115 grid-cols-1 gap-2">
      {pictures.length > 0 && (
        <ImageAnswer
          images={pictures.map(({ file, label }) => ({
            id: file.id,
            src: fileContentUrl(file.id),
            alt: label || file.name,
            contentType: file.contentType,
            download: fileContentUrl(file.id),
          }))}
        />
      )}
      {others.length > 0 && (
        <List>
          {others.map(({ file }) => (
            <Row
              key={file.id}
              media={{ kind: kindOf(file.contentType, file.name) }}
              title={file.name}
              onOpen={() => window.open(fileContentUrl(file.id), '_blank', 'noopener')}
              actions={
                <a
                  href={fileContentUrl(file.id)}
                  download={file.name}
                  className={buttonStyles({ variant: 'mist', size: 'small' })}
                >
                  {t.download}
                </a>
              }
            />
          ))}
        </List>
      )}
    </div>
  );
}
