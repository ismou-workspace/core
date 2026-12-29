import type { SettingsItemRef, SettingsListItem } from '@ismou-workspace/contracts';
import { Badge, type MediaProps, Row, Select, Switch } from '@ismou-workspace/ui';
import { ItemActions } from '../actions/actions';
import { PageField } from '../fields/field';
import { useRenderer } from '../renderer-context';
import { fieldKey } from '../values';

/** The one control a row may hold, at its end. */
function ItemControl({ item, place }: { item: SettingsListItem; place: SettingsItemRef }) {
  const { overrides, offline, change } = useRenderer();
  const { field } = item;
  if (!field || (field.kind !== 'toggle' && field.kind !== 'choice')) return null;
  const key = fieldKey(field.id, place);
  const value = key in overrides ? overrides[key] : field.value;
  const disabled = offline || field.disabled !== undefined;
  if (field.kind === 'toggle') {
    return (
      <Switch
        label={<span className="sr-only">{`${field.label}: ${item.title}`}</span>}
        checked={value === true}
        disabled={disabled}
        onCheckedChange={(next) => change(field, next, place)}
      />
    );
  }
  return (
    <Select
      shape="pill"
      label={field.label}
      disabled={disabled}
      value={typeof value === 'string' ? value : undefined}
      options={field.options.map(({ value: option, label }) => ({ value: option, label }))}
      onChange={(next) => change(field, next, place)}
    />
  );
}

/** A thing of a list, on its row. */
export function ListItem({
  item,
  list,
  media,
  handle = false,
}: {
  item: SettingsListItem;
  list: string;
  media: MediaProps | undefined;
  /** Drawn inside a `Reorder` line, which is a list item already. */
  handle?: boolean;
}) {
  const { follow, openItem, errors } = useRenderer();
  const place = { list, item: item.id };
  const { to, details, field } = item;
  const onOpen = to ? () => follow(to) : details ? () => openItem(place) : undefined;
  const inline = field?.kind === 'toggle' || field?.kind === 'choice';
  const error = field && 'id' in field ? errors[fieldKey(String(field.id), place)] : undefined;
  const row = (
    <Row
      {...(media && { media })}
      title={item.title}
      {...((error ?? item.description) !== undefined && { detail: error ?? item.description })}
      {...(onOpen && { onOpen, chevron: true })}
      end={
        (item.status || inline) && (
          <>
            {item.status && <Badge tone={item.status.tone}>{item.status.label}</Badge>}
            <span className="relative z-local-1">
              <ItemControl item={item} place={place} />
            </span>
          </>
        )
      }
      actions={
        item.actions?.length ? (
          <ItemActions actions={item.actions} item={place} title={item.title} />
        ) : undefined
      }
    />
  );
  if (handle) return <ul>{row}</ul>;
  if (!field || inline) return row;
  return (
    <>
      {row}
      <div className="px-3 pb-3">
        <PageField field={field} item={place} />
      </div>
    </>
  );
}
