import { Button, Drop, useFilePicker } from '@ismou-workspace/ui';
import { useState } from 'react';
import { useMessages } from '../../../../translations';
import { type FieldProps, helpOf } from './field-types';

export function FileField({ field, file, onFile, disabled, error }: FieldProps<'file'>) {
  const t = useMessages().renderer;
  const [aimed, setAimed] = useState(false);
  const { open, input } = useFilePicker({
    multiple: false,
    ...(field.accept && { accept: field.accept }),
    onPick: ([picked]) => onFile?.(picked?.file),
  });
  const note = error ?? helpOf(field);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the button does the same by keyboard.
    <div
      onDragOver={(event) => {
        event.preventDefault();
        setAimed(true);
      }}
      onDragLeave={() => setAimed(false)}
      onDrop={(event) => {
        event.preventDefault();
        setAimed(false);
        const [dropped] = event.dataTransfer.files;
        if (!disabled && dropped) onFile?.(dropped);
      }}
    >
      <Drop where={field.label} aimed={aimed}>
        <Button variant="white" disabled={disabled} onClick={open}>
          {t.chooseFile}
        </Button>
        {file && <span className="wrap-anywhere">{file.name}</span>}
        {note && <small className="text-grey">{note}</small>}
      </Drop>
      {input}
    </div>
  );
}
