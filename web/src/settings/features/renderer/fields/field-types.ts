import type { SettingsValue } from '@ismou-workspace/contracts';
import type { KnownField } from '../values';

/** What every field of a kind is given. */
export interface FieldProps<Kind extends KnownField['kind'] = KnownField['kind']> {
  field: Extract<KnownField, { kind: Kind }>;
  /** What it shows: typed or picked, else what the app holds. `undefined`: a secret left alone. */
  value: SettingsValue | undefined;
  /** In a form each change is kept; on a page a change is sent to the app. */
  onChange: (value: SettingsValue) => void;
  /** A file picked, for a `file` field. */
  onFile?: ((file: File | undefined) => void) | undefined;
  file?: File | undefined;
  mode: 'page' | 'form';
  disabled: boolean;
  error: string | undefined;
  /** An action's ids, for the options a form asks for. */
  form?: string | undefined;
}

/** The line under a field: why it can't be changed, else what it says of itself. */
export const helpOf = (field: { disabled?: string | undefined; hint?: string | undefined }) =>
  field.disabled ?? field.hint;
