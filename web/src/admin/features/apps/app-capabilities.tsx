import {
  type AppAssistant,
  actionLabel,
  appEndpoint,
  type EntityTypeDefinition,
  entityTypeMessages,
  type ProvidedType,
  type SupportedKind,
} from '@ismou-workspace/contracts';
import type { AppCapabilities } from '@ismou-workspace/core-contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import {
  Badge,
  BadgeList,
  Checklist,
  ChecklistItem,
  Code,
  DescriptionItem,
  DescriptionList,
  IconImage,
  Inline,
  SectionLabel,
  Stack,
  Text,
} from '@ismou-workspace/ui';
import { DatabaseIcon } from '@phosphor-icons/react';
import type { ReactNode } from 'react';
import {
  findTypeMessages,
  type ReadablePermission,
  usePermissionGroups,
  usePermissionText,
} from '../../../shared/permissions/use-permission-groups';
import { useMessages } from '../../../translations';

interface CapabilitySectionProps {
  /** The section's heading, and its id. */
  title: string;
  id: string;
  children: ReactNode;
}

function CapabilitySection({ title, id, children }: CapabilitySectionProps) {
  return (
    <Stack asChild gap="md">
      <section aria-labelledby={id}>
        <SectionLabel asChild>
          <h3 id={id}>{title}</h3>
        </SectionLabel>
        {children}
      </section>
    </Stack>
  );
}

interface CapabilityGroupProps {
  heading: string;
  items: { key: string; title: string; description?: string }[];
}

function CapabilityGroup({ heading, items }: CapabilityGroupProps) {
  return (
    <Stack gap="sm">
      <Text strong asChild>
        <h4>{heading}</h4>
      </Text>
      <Checklist>
        {items.map(({ key, title, description }) => (
          <ChecklistItem key={key} title={title} description={description} />
        ))}
      </Checklist>
    </Stack>
  );
}

export interface PermissionListProps {
  title: string;
  id: string;
  permissions: readonly ReadablePermission[];
  /** The types the type permissions belong to: their labels. */
  types: readonly EntityTypeDefinition[];
}

/** Permissions grouped by core namespace or by entity type: what the app may do. */
export function PermissionList({ title, id, permissions, types }: PermissionListProps) {
  const groups = usePermissionGroups(permissions, types);

  return (
    <CapabilitySection title={title} id={id}>
      {groups.map((group) => (
        <CapabilityGroup
          key={group.id}
          heading={group.heading}
          items={group.permissions.map(({ permission, label, description }) => ({
            key: permission,
            title: label,
            description,
          }))}
        />
      ))}
    </CapabilitySection>
  );
}

export interface EntityTypeListProps {
  title: string;
  id: string;
  types: readonly EntityTypeDefinition[];
}

/** The entity types an app declares: each one's name, id and version. */
export function EntityTypeList({ title, id, types }: EntityTypeListProps) {
  const t = useMessages().admin.capabilities;
  const locale = useLocale();

  return (
    <CapabilitySection title={title} id={id}>
      <DescriptionList>
        {types.map((type) => (
          <DescriptionItem key={type.id} label={entityTypeMessages(type, locale).name}>
            <Inline gap="sm" wrap>
              <Code>{type.id}</Code>
              <Text muted asChild>
                <span>{t.version(type.version)}</span>
              </Text>
            </Inline>
          </DescriptionItem>
        ))}
      </DescriptionList>
    </CapabilitySection>
  );
}

export interface ProvidedTypeListProps {
  title: string;
  id: string;
  provides: Readonly<Record<string, ProvidedType>>;
  /** The types provided: their names and the labels of their operations. */
  types: readonly EntityTypeDefinition[];
}

/** What an app provides to the platform: by type, the operations it implements. */
export function ProvidedTypeList({ title, id, provides, types }: ProvidedTypeListProps) {
  const locale = useLocale();

  return (
    <CapabilitySection title={title} id={id}>
      {Object.entries(provides).map(([typeId, { operations }]) => {
        const messages = findTypeMessages(types, typeId, locale);
        const english = findTypeMessages(types, typeId, 'en');
        return (
          <CapabilityGroup
            key={typeId}
            heading={messages?.plural ?? typeId}
            items={operations.map((operation) => ({
              key: operation,
              title: messages?.operations[operation] ?? english?.operations[operation] ?? operation,
            }))}
          />
        );
      })}
    </CapabilitySection>
  );
}

/** By type: the kinds an app supports, their icons and templates. */
export type SupportedKinds = Readonly<Record<string, readonly SupportedKind[]>>;

/** By type, then by action: the kinds an app handles the action for. */
export type HandledActions = Readonly<Record<string, Readonly<Record<string, readonly string[]>>>>;

/** A kind's name, in the language spoken, else in English, else as the type calls it. */
function useKindName(types: readonly EntityTypeDefinition[]) {
  const locale = useLocale();
  return (typeId: string, kind: string) =>
    findTypeMessages(types, typeId, locale)?.kinds[kind] ??
    findTypeMessages(types, typeId, 'en')?.kinds[kind] ??
    kind;
}

interface KindBadgeProps {
  name: string;
  /** Absolute URL of its icon, if known. */
  iconUrl: string | undefined;
  /** Whether new entities of the kind start from the app's template. */
  template?: boolean;
}

function KindBadge({ name, iconUrl, template = false }: KindBadgeProps) {
  const t = useMessages().admin.capabilities;
  return (
    <Badge variant="tag-outline">
      {iconUrl && <IconImage src={iconUrl} />}
      {name}
      {template && (
        <>
          {/* Read as "Document template", the badge's gap set aside. */}{' '}
          <span className="text-muted-foreground">{t.template}</span>
        </>
      )}
    </Badge>
  );
}

export interface KindListProps {
  title: string;
  id: string;
  /** The app: its address before the icons. */
  app: { url: string };
  kinds: SupportedKinds;
  /** The types of the kinds: their names. */
  types: readonly EntityTypeDefinition[];
}

/** The kinds of entities an app supports: by type, each with its icon, and whether it has a template. */
export function KindList({ title, id, app, kinds, types }: KindListProps) {
  const locale = useLocale();
  const kindName = useKindName(types);

  return (
    <CapabilitySection title={title} id={id}>
      {Object.entries(kinds).map(([typeId, supported]) => (
        <Stack key={typeId} gap="sm">
          <Text strong asChild>
            <h4>{findTypeMessages(types, typeId, locale)?.plural ?? typeId}</h4>
          </Text>
          <BadgeList>
            {supported.map(({ kind, icon, template }) => (
              <KindBadge
                key={kind}
                name={kindName(typeId, kind)}
                iconUrl={appEndpoint(app.url, icon)}
                template={template !== undefined}
              />
            ))}
          </BadgeList>
        </Stack>
      ))}
    </CapabilitySection>
  );
}

export interface HandlerListProps {
  title: string;
  id: string;
  /** The handling app: its name goes into the actions' labels, its address before the icons. */
  app: { name: string; url: string };
  handles: HandledActions;
  /** The kinds the app supports: the icons of those it handles. */
  kinds: SupportedKinds;
  /** The types handled: their names, actions and kinds. */
  types: readonly EntityTypeDefinition[];
}

/** What an app handles for other apps: by type, each action and the kinds it takes, with icons. */
export function HandlerList({ title, id, app, handles, kinds, types }: HandlerListProps) {
  const locale = useLocale();
  const kindName = useKindName(types);

  return (
    <CapabilitySection title={title} id={id}>
      {Object.entries(handles).map(([typeId, actions]) => {
        const messages = findTypeMessages(types, typeId, locale);
        const english = findTypeMessages(types, typeId, 'en');
        const iconOf = (kind: string) => {
          const icon = kinds[typeId]?.find((supported) => supported.kind === kind)?.icon;
          return icon && appEndpoint(app.url, icon);
        };
        // An action not translated in the language spoken reads in English.
        const label = (action: string) =>
          messages && english
            ? actionLabel(action in messages.actions ? messages : english, action, app.name)
            : action;
        return (
          <Stack key={typeId} gap="sm">
            <Text strong asChild>
              <h4>{messages?.plural ?? typeId}</h4>
            </Text>
            <DescriptionList>
              {Object.entries(actions).map(([action, handled]) => (
                <DescriptionItem key={action} label={label(action)}>
                  <BadgeList>
                    {handled.map((kind) => (
                      <KindBadge key={kind} name={kindName(typeId, kind)} iconUrl={iconOf(kind)} />
                    ))}
                  </BadgeList>
                </DescriptionItem>
              ))}
            </DescriptionList>
          </Stack>
        );
      })}
    </CapabilitySection>
  );
}

export interface AppCapabilityBadgesProps {
  app: AppCapabilities;
  /** More of the app's tags, after its capabilities. */
  children?: ReactNode;
}

/**
 * What an app may do, in quiet chips, so a row stays one line however much it asks: how many
 * permissions, then how many types it provides (outlined with a database), each naming them on
 * hover, then the row's other tags. Its details list them in full.
 */
export function AppCapabilityBadges({ app, children }: AppCapabilityBadgesProps) {
  const t = useMessages().admin;
  const locale = useLocale();
  const permissionText = usePermissionText(app.types);
  const provided = Object.keys(app.provides);
  const list = new Intl.ListFormat(locale);

  return (
    <BadgeList>
      {app.permissions.length === 0 && provided.length === 0 && (
        <Badge variant="subtle">{t.permissions.none}</Badge>
      )}
      {app.permissions.length > 0 && (
        <Badge
          variant="tag"
          title={list.format(app.permissions.map((permission) => permissionText(permission).label))}
        >
          {t.capabilities.permissions(app.permissions.length)}
        </Badge>
      )}
      {provided.length > 0 && (
        <Badge
          variant="tag-outline"
          title={list.format(
            provided.map((typeId) => findTypeMessages(app.types, typeId, locale)?.plural ?? typeId),
          )}
        >
          <DatabaseIcon aria-hidden className="text-muted-foreground" />
          {t.capabilities.provides(provided.length)}
        </Badge>
      )}
      {children}
    </BadgeList>
  );
}

export interface AssistantBadgeProps {
  /** It is the assistant every app shows: the first, in the apps' order, offering itself. */
  inUse: boolean;
}

/** Marks an app offering itself as the platform's assistant. */
export function AssistantBadge({ inUse }: AssistantBadgeProps) {
  const t = useMessages().admin.capabilities;
  return (
    <Badge variant={inUse ? 'info' : 'subtle'} title={t.offersAssistant}>
      {inUse ? t.assistantInUse : t.assistant}
    </Badge>
  );
}

export interface AssistantOfferProps {
  assistant: AppAssistant;
}

/** What an app offering itself as the assistant asks: every app frames its page. */
export function AssistantOffer({ assistant }: AssistantOfferProps) {
  const t = useMessages().admin.capabilities;
  return (
    <DescriptionList>
      <DescriptionItem label={t.assistant}>
        <Stack gap="xs">
          <Text>{t.offersAssistant}</Text>
          <Code>{assistant.embed}</Code>
        </Stack>
      </DescriptionItem>
    </DescriptionList>
  );
}
