import { searchDirectory, useDirectoryAccounts } from '@ismou-workspace/app-react';
import { useSharedMessages } from '@ismou-workspace/translations/react';
import { Avatar, Field, IconButton, List, Row } from '@ismou-workspace/ui';
import { XIcon } from '@phosphor-icons/react';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useDebounce } from 'use-debounce';
import { type FieldProps, helpOf } from './field-types';

export function AccountField({ field, value, onChange, disabled, error }: FieldProps<'account'>) {
  const shared = useSharedMessages().common;
  const picked = Array.isArray(value) ? (value as string[]) : [];
  const accounts = useDirectoryAccounts(picked);
  const [text, setText] = useState('');
  const [query] = useDebounce(text.trim(), 200);
  const found = useQuery({
    queryKey: ['directory', { search: query }],
    queryFn: ({ signal }) => searchDirectory(query, signal),
    enabled: query !== '',
  });
  const photo = (avatar: { kind: string; url?: string; seed?: string } | undefined, id: string) =>
    avatar?.kind === 'file' ? { photo: avatar.url as string } : { seed: avatar?.seed ?? id };
  return (
    <div className="grid gap-2">
      <Field
        label={field.label}
        search
        help={helpOf(field)}
        error={error}
        disabled={disabled}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onClear={() => setText('')}
      />
      {query && (
        <List>
          {found.data?.accounts
            .filter(({ id }) => !picked.includes(id))
            .map((account) => (
              <Row
                key={account.id}
                media={{ person: { name: account.name, ...photo(account.avatar, account.id) } }}
                title={account.name}
                onOpen={() => {
                  onChange(field.multiple ? [...picked, account.id] : [account.id]);
                  setText('');
                }}
              />
            ))}
        </List>
      )}
      {picked.map((id) => {
        const account = accounts.get(id);
        return (
          <div key={id} className="flex min-h-11 items-center gap-3">
            <Avatar name={account?.name ?? ''} {...photo(account?.avatar, id)} size={32} />
            <span className="min-w-0 flex-1 truncate">{account?.name}</span>
            <IconButton
              icon={XIcon}
              weight="bold"
              label={`${shared.remove} ${account?.name ?? ''}`}
              disabled={disabled}
              onClick={() => onChange(picked.filter((other) => other !== id))}
            />
          </div>
        );
      })}
    </div>
  );
}
