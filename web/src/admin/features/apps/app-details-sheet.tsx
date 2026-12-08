import type { EnrolledApp } from '@ismou-workspace/core-contracts';
import {
  Badge,
  Code,
  DescriptionItem,
  DescriptionList,
  EntityHeader,
  Sheet,
  SheetBody,
  SheetContent,
  SheetHeader,
  Text,
} from '@ismou-workspace/ui';
import { useMessages } from '../../../translations';
import {
  AssistantBadge,
  AssistantOffer,
  EntityTypeList,
  HandlerList,
  KindList,
  PermissionList,
  ProvidedTypeList,
} from './app-capabilities';
import { EnrolledAppIcon } from './enrolled-app-icon';

export interface AppDetailsSheetProps {
  app: EnrolledApp;
  /** It is the assistant every app shows. */
  assistantInUse: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * Everything an enrolled app may do: its permissions, its entity types, what it provides, the
 * kinds of entities it supports and what it handles for other apps.
 */
export function AppDetailsSheet({ app, assistantInUse, open, onOpenChange }: AppDetailsSheetProps) {
  const messages = useMessages();
  const t = messages.admin.apps.details;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent size="lg">
        <SheetHeader title={t.title} description={t.description(app.name)} />
        <SheetBody>
          <EntityHeader
            size="md"
            media={<EnrolledAppIcon appUrl={app.url} name={app.name} size="lg" />}
            title={app.name}
          >
            <Text muted className="break-all">
              {app.url}
            </Text>
            {!app.listed && <Badge variant="subtle">{messages.admin.capabilities.unlisted}</Badge>}
            {app.assistant && <AssistantBadge inUse={assistantInUse} />}
          </EntityHeader>
          {app.description && <Text>{app.description}</Text>}
          {app.assistant && <AssistantOffer assistant={app.assistant} />}
          <PermissionList
            id={`app-${app.id}-permissions`}
            title={t.permissions}
            permissions={app.permissions}
            types={app.types}
          />
          {app.types.length > 0 && (
            <EntityTypeList id={`app-${app.id}-types`} title={t.types} types={app.types} />
          )}
          {Object.keys(app.provides).length > 0 && (
            <ProvidedTypeList
              id={`app-${app.id}-provides`}
              title={t.provides}
              provides={app.provides}
              types={app.types}
            />
          )}
          {Object.keys(app.kinds).length > 0 && (
            <KindList
              id={`app-${app.id}-kinds`}
              title={t.kinds}
              app={app}
              kinds={app.kinds}
              types={app.types}
            />
          )}
          {Object.keys(app.handles).length > 0 && (
            <HandlerList
              id={`app-${app.id}-handles`}
              title={t.handles}
              app={app}
              handles={app.handles}
              kinds={app.kinds}
              types={app.types}
            />
          )}
          <DescriptionList>
            <DescriptionItem label={t.identifier}>
              <Code>{app.id}</Code>
            </DescriptionItem>
          </DescriptionList>
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}
