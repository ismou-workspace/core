import { Button, Inline, SettingsSection } from '@ismou-workspace/ui';
import { PlusIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useMessages } from '../../../translations';
import { CreateInvitationDialog } from './create-invitation-dialog';
import { InvitationList } from './invitation-list';

/** One-time sign-up links, which work while sign-up is closed too. */
export function InvitationSettings({ canWrite }: { canWrite: boolean }) {
  const t = useMessages().admin.general.invitations;
  const [creating, setCreating] = useState(false);

  return (
    <SettingsSection title={t.title} description={t.description}>
      {canWrite && (
        <Inline>
          <Button variant="outline" onClick={() => setCreating(true)}>
            <PlusIcon />
            {t.createButton}
          </Button>
        </Inline>
      )}
      <InvitationList canRevoke={canWrite} />
      {canWrite && <CreateInvitationDialog open={creating} onOpenChange={setCreating} />}
    </SettingsSection>
  );
}
