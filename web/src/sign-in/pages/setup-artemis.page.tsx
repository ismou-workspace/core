import { ApiError } from '@ismou-workspace/app-client';
import type { SettingsPick } from '@ismou-workspace/contracts';
import { useLocale } from '@ismou-workspace/translations/react';
import { Button, Field, PageState, Select, SignIn } from '@ismou-workspace/ui';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { CORE_WEB_PATHS } from '../../app.paths';
import { useMessages } from '../../translations';
import { addProvider, fetchArtemisPage } from '../api/setup.api';
import { fieldsOf, findAction } from '../features/artemis-providers';
import { PasswordField } from '../features/fields';
import { SetupGate } from '../features/setup-gate';
import { SilentPage } from '../features/silent-page';

/** Setup, step 2: the key of one AI provider. The choices are those Artemis offers. */
export function SetupArtemisPage() {
  return (
    <SetupGate>
      <ArtemisStep />
    </SetupGate>
  );
}

function ArtemisStep() {
  const locale = useLocale();
  const page = useQuery({
    queryKey: ['setup', 'artemis', locale],
    queryFn: ({ signal }) => fetchArtemisPage(locale, signal),
  });

  if (page.isPending) return <PageState state="loading" />;
  if (page.isError) return <SilentPage onRetry={() => void page.refetch()} />;
  const picks = findAction(page.data, 'add-provider')?.pick;
  // Every provider is set already.
  if (!picks) return <Navigate replace to={CORE_WEB_PATHS.setupApps} />;
  return <ProviderForm picks={picks} />;
}

function ProviderForm({ picks }: { picks: SettingsPick[] }) {
  const t = useMessages().signIn;
  const words = t.setup.artemis;
  const navigate = useNavigate();
  const [provider, setProvider] = useState(picks[0]?.id ?? '');
  const [values, setValues] = useState<Record<string, string>>({});
  const [missing, setMissing] = useState(false);
  const next = () => void navigate(CORE_WEB_PATHS.setupApps);
  const save = useMutation({
    mutationFn: () => addProvider(provider, values),
    onSuccess: next,
  });
  const fields = fieldsOf(picks.find(({ id }) => id === provider)?.form.blocks ?? []);
  const refused = save.error instanceof ApiError ? save.error.fields : {};

  const choose = (id: string) => {
    setProvider(id);
    setValues({});
    setMissing(false);
    save.reset();
  };

  return (
    <SignIn
      title={words.title}
      sentence={words.sentence}
      action={save.isPending ? t.busy : words.action}
      busy={save.isPending}
      step={2}
      onSubmit={() => {
        const empty = fields.some(
          (field) => field.kind !== 'unsupported' && !values[field.id]?.trim(),
        );
        setMissing(empty);
        if (!empty) save.mutate();
      }}
      footer={
        <p className="text-center">
          <Button variant="bare" onClick={next}>
            {words.later}
          </Button>
        </p>
      }
    >
      <Select
        label={words.provider}
        value={provider}
        options={picks.map(({ id, title, description }) => ({
          value: id,
          label: title,
          ...(description && { hint: description }),
        }))}
        onChange={choose}
      />
      {fields.map((field) => {
        if (field.kind === 'unsupported') return null;
        const Input = field.kind === 'secret' ? PasswordField : Field;
        const { id } = field;
        return (
          <Input
            key={id}
            label={field.kind === 'secret' ? words.key : field.label}
            autoComplete="off"
            value={values[id] ?? ''}
            onChange={(event) => setValues({ ...values, [id]: event.target.value })}
            error={refused[id] ?? (missing && !values[id]?.trim() ? words.missing : undefined)}
          />
        );
      })}
      {save.isError && Object.keys(refused).length === 0 && (
        <p role="alert" className="text-center text-coral-ink">
          {t.errors.silent}
        </p>
      )}
    </SignIn>
  );
}
