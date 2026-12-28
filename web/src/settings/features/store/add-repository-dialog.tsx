import { useSharedMessages } from '@ismou-workspace/translations/react';
import { Button, Dialog, Field } from '@ismou-workspace/ui';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useMessages } from '../../../translations';
import { addRepository } from '../../api/admin.api';

export function AddRepositoryDialog({
  onClose,
  onAdded,
}: {
  onClose: () => void;
  onAdded: () => void;
}) {
  const t = useMessages().admin.store;
  const shared = useSharedMessages().common;
  const [url, setUrl] = useState('');
  const add = useMutation({
    mutationFn: () => addRepository({ url: url.trim() }),
    onSuccess: () => {
      onClose();
      onAdded();
    },
  });
  return (
    <Dialog
      open
      onClose={onClose}
      title={t.add}
      actions={
        <>
          <Button onClick={onClose}>{shared.cancel}</Button>
          <Button variant="ink" busy={add.isPending} onClick={() => add.mutate()}>
            {t.submit}
          </Button>
        </>
      }
    >
      <p>{t.addText}</p>
      <Field
        label={t.addressLabel}
        value={url}
        inputMode="url"
        error={add.error?.message}
        onChange={(event) => setUrl(event.target.value)}
        onKeyDown={(event) => event.key === 'Enter' && add.mutate()}
      />
    </Dialog>
  );
}
