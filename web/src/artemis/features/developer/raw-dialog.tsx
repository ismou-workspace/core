import { useRawMessage } from '@ismou-workspace/artemis-contracts/client';
import { Button, Dialog, Spinner } from '@ismou-workspace/ui';
import { useArtemisMessages } from '../../translations';
import { useCopy } from '../thread/use-copy';

export interface RawDialogProps {
  conversationId: string;
  messageId: string;
  onClose: () => void;
}

/** A person's message as the model is given it, tags and all. */
export function RawDialog({ conversationId, messageId, onClose }: RawDialogProps) {
  const t = useArtemisMessages();
  const copy = useCopy();
  const raw = useRawMessage(conversationId, messageId, true);
  return (
    <Dialog
      open
      wide
      onClose={onClose}
      title={t.rawMessage}
      actions={
        <>
          <Button onClick={onClose}>{t.close}</Button>
          {raw.data && (
            <Button variant="ink" onClick={() => copy(raw.data.content, t.copied)}>
              {t.copy}
            </Button>
          )}
        </>
      }
    >
      {raw.isError ? (
        <p>{t.rawFailed}</p>
      ) : raw.data ? (
        <pre className="max-h-96 overflow-auto whitespace-pre-wrap rounded-inner bg-mist p-3 text-small">
          {raw.data.content}
        </pre>
      ) : (
        <Spinner className="mx-auto my-6" />
      )}
    </Dialog>
  );
}
