import { CopyLine } from '@ismou-workspace/ui';
import { type FieldProps, helpOf } from './field-types';

export function InfoField({ field }: FieldProps<'info'>) {
  const help = helpOf(field);
  return (
    <div className="py-2">
      <span className="text-grey text-small">{field.label}</span>
      {field.copyable ? (
        <CopyLine label={field.label} value={field.value} />
      ) : (
        <p className="wrap-anywhere">{field.value}</p>
      )}
      {help && <p className="text-grey text-small">{help}</p>}
    </div>
  );
}
