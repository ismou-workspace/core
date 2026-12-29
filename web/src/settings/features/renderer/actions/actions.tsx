import type { SettingsAction, SettingsItemRef } from '@ismou-workspace/contracts';
import {
  Button,
  IconButton,
  Menu,
  platformIcon,
  SettingGroup,
  SettingRow,
} from '@ismou-workspace/ui';
import { ArrowSquareOutIcon, DotsThreeIcon } from '@phosphor-icons/react';
import { useMessages } from '../../../../translations';
import { useRenderer } from '../renderer-context';

/** What destroys last. */
const ordered = (actions: readonly SettingsAction[]) => [
  ...actions.filter(({ tone }) => !tone),
  ...actions.filter(({ tone }) => tone),
];

const leaves = (action: SettingsAction) => action.to !== undefined && 'url' in action.to;

/** Whether pressing it opens a page of these settings or a path of the app. */
const opens = (action: SettingsAction) => action.to !== undefined && !('url' in action.to);

/** An action's button: at a page's head, under a list. */
export function ActionButtons({
  actions,
  item,
  small = false,
}: {
  actions: readonly SettingsAction[];
  item?: SettingsItemRef;
  small?: boolean;
}) {
  const t = useMessages().renderer;
  const { act, offline, running } = useRenderer();
  return (
    <div className="flex flex-wrap items-center gap-2">
      {ordered(actions).map((action) => (
        <Button
          key={action.id}
          variant={action.tone ? 'danger' : 'mist'}
          size={small ? 'small' : 'default'}
          busy={running === action.id}
          disabled={offline || action.disabled !== undefined}
          title={action.disabled}
          {...(action.icon && { icon: platformIcon(action.icon) })}
          onClick={() => act(action, item)}
        >
          {action.label}
          {leaves(action) && <ArrowSquareOutIcon aria-label={t.leaves} className="size-4" />}
        </Button>
      ))}
    </div>
  );
}

/** The actions of a section, as rows of their own. */
export function ActionRow({ action }: { action: SettingsAction }) {
  const t = useMessages().renderer;
  const { act, offline, running } = useRenderer();
  const run = () => act(action);
  return (
    <SettingRow
      title={action.label}
      {...(action.icon && { media: { icon: action.icon } })}
      {...(action.disabled !== undefined && { detail: action.disabled })}
      {...(leaves(action) && {
        end: <ArrowSquareOutIcon aria-label={t.leaves} className="size-4" />,
      })}
      {...(opens(action) ? { onOpen: run } : { onAct: run })}
      danger={action.tone === 'danger'}
      disabled={offline || action.disabled !== undefined || running === action.id}
    />
  );
}

/** A page's actions: a card of rows, the destructive one last. */
export function ActionRows({ actions }: { actions: readonly SettingsAction[] }) {
  return (
    <SettingGroup>
      {ordered(actions).map((action) => (
        <ActionRow key={action.id} action={action} />
      ))}
    </SettingGroup>
  );
}

/** A list item's actions: one stands as a button, several behind three dots. */
export function ItemActions({
  actions,
  item,
  title,
}: {
  actions: readonly SettingsAction[];
  item: SettingsItemRef;
  title: string;
}) {
  const t = useMessages().renderer;
  const { act, offline } = useRenderer();
  if (actions.length === 1) return <ActionButtons actions={actions} item={item} small />;
  return (
    <Menu
      align="end"
      trigger={<IconButton icon={DotsThreeIcon} weight="bold" label={t.actionsOf(title)} />}
      items={ordered(actions).map((action) => {
        const reason = action.disabled ?? (offline ? t.offline : undefined);
        return {
          id: action.id,
          label: action.label,
          ...(action.icon && { icon: platformIcon(action.icon) }),
          ...(action.tone && { danger: true }),
          ...(reason !== undefined && { disabled: reason }),
          onSelect: () => act(action, item),
        };
      })}
    />
  );
}
