import { MainAction } from '@ismou-workspace/ui';
import { PlugsConnectedIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useMessages } from '../../../translations';
import { EnrollmentSheet } from './enrollment-sheet';

/**
 * The Admin interface's main action, at the head of the sidebar on every page: enrolls an app
 * from its address.
 */
export function EnrollAppAction() {
  const t = useMessages().admin;
  const [open, setOpen] = useState(false);
  return (
    <>
      <MainAction
        label={t.enrollment.title}
        icon={<PlugsConnectedIcon />}
        onClick={() => setOpen(true)}
      />
      <EnrollmentSheet open={open} onOpenChange={setOpen} />
    </>
  );
}
