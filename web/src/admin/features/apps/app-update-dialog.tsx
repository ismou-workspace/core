import type { ProvidedType, SupportedKind } from '@ismou-workspace/contracts';
import type { AppCapabilities, EnrolledApp } from '@ismou-workspace/core-contracts';
import {
  Button,
  DescriptionItem,
  DescriptionList,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ErrorAlert,
  Stack,
} from '@ismou-workspace/ui';
import { useMessages } from '../../../translations';
import {
  AssistantOffer,
  EntityTypeList,
  HandlerList,
  KindList,
  PermissionList,
  ProvidedTypeList,
} from './app-capabilities';
import { useDecideAppUpdate } from './use-enrolled-apps';

/**
 * What an update adds: permissions, new or newer entity types, provided operations, kinds of
 * entities supported (or given a template), kinds of entities handled, the assistant's page
 * offered (or another one).
 */
function addedCapabilities(current: AppCapabilities, update: AppCapabilities) {
  const permissions = update.permissions.filter(
    (permission) => !current.permissions.includes(permission),
  );
  const types = update.types.filter((type) => {
    const known = current.types.find(({ id }) => id === type.id);
    return !known || known.version < type.version;
  });
  const provides: Record<string, ProvidedType> = {};
  for (const [typeId, { operations }] of Object.entries(update.provides)) {
    const known = current.provides[typeId]?.operations ?? [];
    const added = operations.filter((operation) => !known.includes(operation));
    if (added.length > 0) provides[typeId] = { operations: added };
  }
  // New kinds, and kinds given a template they had not.
  const kinds: Record<string, SupportedKind[]> = {};
  for (const [typeId, supported] of Object.entries(update.kinds)) {
    const added = supported.filter(({ kind, template }) => {
      const known = current.kinds[typeId]?.find((candidate) => candidate.kind === kind);
      return !known || (template !== undefined && known.template === undefined);
    });
    if (added.length > 0) kinds[typeId] = added;
  }
  const handles: Record<string, Record<string, string[]>> = {};
  for (const [typeId, actions] of Object.entries(update.handles)) {
    for (const [action, handled] of Object.entries(actions)) {
      const known = current.handles[typeId]?.[action] ?? [];
      const added = handled.filter((kind) => !known.includes(kind));
      if (added.length > 0) handles[typeId] = { ...handles[typeId], [action]: added };
    }
  }
  const assistant =
    update.assistant && update.assistant.embed !== current.assistant?.embed
      ? update.assistant
      : null;
  return { permissions, types, provides, kinds, handles, assistant };
}

export interface AppUpdateDialogProps {
  /** An app with a pending update. */
  app: EnrolledApp & { pendingUpdate: NonNullable<EnrolledApp['pendingUpdate']> };
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * What an app's update adds to what it may do, for an administrator to approve or decline. Once
 * approved, people allow the new permissions the next time they sign in.
 */
export function AppUpdateDialog({ app, open, onOpenChange }: AppUpdateDialogProps) {
  const t = useMessages().admin.apps.update;
  const decide = useDecideAppUpdate();
  const { pendingUpdate: update } = app;
  const added = addedCapabilities(app, update);

  function settle(approve: boolean) {
    decide.mutate({ appId: app.id, approve }, { onSuccess: () => onOpenChange(false) });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        decide.reset();
        onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t.title(app.name)}</DialogTitle>
          <DialogDescription>{t.description}</DialogDescription>
        </DialogHeader>
        <Stack gap="lg">
          {update.url !== app.url && (
            <DescriptionList>
              <DescriptionItem label={t.address}>{t.moved(app.url, update.url)}</DescriptionItem>
            </DescriptionList>
          )}
          {added.assistant && <AssistantOffer assistant={added.assistant} />}
          {added.permissions.length > 0 && (
            <PermissionList
              id="update-permissions"
              title={t.permissions}
              permissions={added.permissions}
              types={update.types}
            />
          )}
          {added.types.length > 0 && (
            <EntityTypeList id="update-types" title={t.types} types={added.types} />
          )}
          {Object.keys(added.provides).length > 0 && (
            <ProvidedTypeList
              id="update-provides"
              title={t.provides}
              provides={added.provides}
              types={update.types}
            />
          )}
          {Object.keys(added.kinds).length > 0 && (
            <KindList
              id="update-kinds"
              title={t.kinds}
              app={update}
              kinds={added.kinds}
              types={update.types}
            />
          )}
          {Object.keys(added.handles).length > 0 && (
            <HandlerList
              id="update-handles"
              title={t.handles}
              app={update}
              handles={added.handles}
              kinds={update.kinds}
              types={update.types}
            />
          )}
        </Stack>
        <ErrorAlert title={t.failed} error={decide.error} />
        <DialogFooter>
          <Button variant="outline" disabled={decide.isPending} onClick={() => settle(false)}>
            {t.decline}
          </Button>
          <Button loading={decide.isPending} onClick={() => settle(true)}>
            {t.approve}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
