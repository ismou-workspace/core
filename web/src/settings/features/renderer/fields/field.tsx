import type { SettingsField, SettingsItemRef, SettingsValue } from '@ismou-workspace/contracts';
import { Badge } from '@ismou-workspace/ui';
import { useRenderer } from '../renderer-context';
import { fieldKey, type KnownField } from '../values';
import { AccountField } from './account-field';
import { ChoiceField } from './choice-field';
import { ChoicesField } from './choices-field';
import { ColorField } from './color-field';
import { DateField } from './date-field';
import { EntityField } from './entity-field';
import type { FieldProps } from './field-types';
import { FileField } from './file-field';
import { InfoField } from './info-field';
import { NumberField } from './number-field';
import { SecretField } from './secret-field';
import { TextField } from './text-field';
import { TextsField } from './texts-field';
import { ToggleField } from './toggle-field';
import { UnsupportedField } from './unsupported-field';

function Control(props: FieldProps) {
  switch (props.field.kind) {
    case 'toggle':
      return <ToggleField {...(props as FieldProps<'toggle'>)} />;
    case 'choice':
      return <ChoiceField {...(props as FieldProps<'choice'>)} />;
    case 'app':
      return <ChoiceField {...(props as FieldProps<'app'>)} />;
    case 'choices':
      return <ChoicesField {...(props as FieldProps<'choices'>)} />;
    case 'text':
      return <TextField {...(props as FieldProps<'text'>)} />;
    case 'number':
      return <NumberField {...(props as FieldProps<'number'>)} />;
    case 'date':
      return <DateField {...(props as FieldProps<'date'>)} />;
    case 'texts':
      return <TextsField {...(props as FieldProps<'texts'>)} />;
    case 'secret':
      return <SecretField {...(props as FieldProps<'secret'>)} />;
    case 'file':
      return <FileField {...(props as FieldProps<'file'>)} />;
    case 'color':
      return <ColorField {...(props as FieldProps<'color'>)} />;
    case 'account':
      return <AccountField {...(props as FieldProps<'account'>)} />;
    case 'entity':
      return <EntityField {...(props as FieldProps<'entity'>)} />;
    case 'info':
      return <InfoField {...(props as FieldProps<'info'>)} />;
  }
}

/** A field of any kind, with its state beside it and its id for a search result to find. */
export function FieldFrame(props: FieldProps) {
  return (
    <div
      data-field={props.field.id}
      className="min-w-0 rounded-inner transition-[background-color]"
    >
      {props.field.status && (
        <Badge tone={props.field.status.tone} className="mt-2">
          {props.field.status.label}
        </Badge>
      )}
      <Control {...props} />
    </div>
  );
}

/** A field of a page or of an item of one of its lists: it saves as it changes. */
export function PageField({ field, item: of }: { field: SettingsField; item?: SettingsItemRef }) {
  const { overrides, errors, offline, change, item: opened } = useRenderer();
  const item = of ?? opened;
  if (field.kind === 'unsupported') return <UnsupportedField />;
  const key = fieldKey(field.id, item);
  const held = 'value' in field ? (field.value as SettingsValue) : undefined;
  return (
    <FieldFrame
      field={field as KnownField}
      mode="page"
      value={key in overrides ? overrides[key] : field.kind === 'secret' ? undefined : held}
      onChange={(value) => change(field, value, item)}
      disabled={offline || field.disabled !== undefined}
      error={errors[key]}
    />
  );
}
