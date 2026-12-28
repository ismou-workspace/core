import { Avatar, Button, Surface } from '@ismou-workspace/ui';
import { CameraIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useCurrentAccount } from '../../../shared/session/use-current-account';
import { useMessages } from '../../../translations';
import { PhotoDialog } from './photo-dialog';

/** Who is signed in, and their photo to change. */
export function ProfileHead() {
  const t = useMessages().account;
  const { account } = useCurrentAccount();
  const [changing, setChanging] = useState(false);
  const { avatar } = account;
  return (
    <Surface>
      <div className="flex flex-wrap items-center gap-4">
        <Avatar
          name={account.name}
          {...(avatar.kind === 'file' ? { photo: avatar.url } : { seed: avatar.seed })}
          size={96}
        />
        <div className="min-w-0 flex-1">
          <h2 className="wrap-anywhere text-title">{account.name}</h2>
          <p className="wrap-anywhere text-grey">{account.email}</p>
        </div>
        <Button variant="white" icon={CameraIcon} onClick={() => setChanging(true)}>
          {t.changePhoto}
        </Button>
      </div>
      <PhotoDialog open={changing} onClose={() => setChanging(false)} />
    </Surface>
  );
}
