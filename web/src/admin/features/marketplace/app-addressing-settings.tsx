import type { AppAddressingMode } from '@ismou-workspace/core-contracts';
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ErrorAlert,
  FormField,
  SegmentedControl,
  SettingsSection,
  Text,
  toast,
} from '@ismou-workspace/ui';
import { useId, useState } from 'react';
import { useMessages } from '../../../translations';
import { useAppAddressing, useSetAppAddressing } from './use-marketplace';

/**
 * Where the apps Ismou runs live: under a path of its address, or each on a subdomain of it.
 * Switching asks first: every app restarts at its new address, and subdomains need DNS and a
 * certificate the core checks before anything moves.
 */
export function AppAddressingSettings({ canWrite }: { canWrite: boolean }) {
  const messages = useMessages();
  const t = messages.admin.marketplace.addressing;
  const addressing = useAppAddressing();
  const setAddressing = useSetAppAddressing();
  const [switching, setSwitching] = useState<AppAddressingMode>();
  const id = useId();

  if (!addressing.data) {
    return addressing.isError ? <ErrorAlert title={t.loadFailed} error={addressing.error} /> : null;
  }
  const { mode, examples } = addressing.data;
  const example = (option: AppAddressingMode) =>
    (option === 'subdomain' ? examples.subdomain : examples.path) ?? '';

  function handleOpenChange(open: boolean) {
    if (!open) {
      setSwitching(undefined);
      setAddressing.reset();
    }
  }

  return (
    <SettingsSection title={t.title} description={t.description}>
      {canWrite && examples.subdomain ? (
        <FormField label={t.label} htmlFor={id} hint={t.example(example(mode))}>
          <SegmentedControl<AppAddressingMode>
            id={id}
            label={t.label}
            value={mode}
            onValueChange={(next) => {
              if (next !== mode) setSwitching(next);
            }}
            options={[
              { value: 'path', label: t.modes.path },
              { value: 'subdomain', label: t.modes.subdomain },
            ]}
            className="w-fit"
          />
        </FormField>
      ) : (
        <Text muted>{t.current(t.modes[mode], example(mode))}</Text>
      )}
      <Dialog open={switching !== undefined} onOpenChange={handleOpenChange}>
        {switching && (
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t.confirm.title(t.modes[switching])}</DialogTitle>
              <DialogDescription>
                {switching === 'subdomain'
                  ? t.confirm.toSubdomains(example('subdomain'))
                  : t.confirm.toPaths(example('path'))}
              </DialogDescription>
            </DialogHeader>
            <Text muted>{t.confirm.restart}</Text>
            <ErrorAlert title={t.failed} error={setAddressing.error} />
            <DialogFooter>
              <DialogClose asChild>
                <Button variant="outline">{messages.common.cancel}</Button>
              </DialogClose>
              <Button
                loading={setAddressing.isPending}
                onClick={() =>
                  setAddressing.mutate(switching, {
                    onSuccess: () => {
                      handleOpenChange(false);
                      toast.success(t.switched);
                    },
                  })
                }
              >
                {t.confirm.action}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>
    </SettingsSection>
  );
}
