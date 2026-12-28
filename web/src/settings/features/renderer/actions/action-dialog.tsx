import { type SettingsForm, settingsWhenHolds } from '@ismou-workspace/contracts';
import { useSharedMessages } from '@ismou-workspace/translations/react';
import {
  Button,
  CopyLine,
  Dialog,
  Field,
  List,
  Notice,
  platformIcon,
  Row,
} from '@ismou-workspace/ui';
import { useId, useState } from 'react';
import { useMessages } from '../../../../translations';
import { FieldFrame } from '../fields/field';
import { UnsupportedField } from '../fields/unsupported-field';
import { useMedia } from '../use-media';
import { type KnownField, valuesOf } from '../values';
import type { ActionFlow, Flow } from './use-action-flow';

/** The sections and notices of an action's form. */
function FormBlocks({
  flow,
  actions,
  blocks,
  form,
}: {
  flow: Flow;
  actions: ActionFlow;
  blocks: SettingsForm['blocks'];
  form: string;
}) {
  const values = valuesOf(flow.form?.blocks ?? [], flow.values);
  return (
    <>
      {blocks.map((block, index) => {
        if (block.block === 'notice') {
          const { action } = block;
          return (
            <Notice
              key={block.title}
              tone={block.tone}
              title={block.title}
              small
              {...(action && {
                action: { label: action.label, onAct: () => actions.beside(action) },
              })}
            >
              {block.text}
            </Notice>
          );
        }
        if (block.block !== 'section' || !settingsWhenHolds(block.when, values)) return null;
        return (
          <div key={block.title ?? index} className="grid grid-cols-1 gap-3">
            {block.title && <h3 className="font-medium">{block.title}</h3>}
            {block.fields?.map((field, at) => {
              if (field.kind === 'unsupported') return <UnsupportedField key={at} />;
              if (!settingsWhenHolds(field.when, values)) return null;
              return (
                <FieldFrame
                  key={field.id}
                  field={field as KnownField}
                  mode="form"
                  form={form}
                  value={
                    field.id in flow.values
                      ? flow.values[field.id]
                      : field.kind === 'secret' || field.kind === 'file'
                        ? undefined
                        : values[field.id]
                  }
                  file={flow.files[field.id]}
                  onFile={(file) => actions.attach(field.id, file)}
                  onChange={(value) => actions.type(field.id, value)}
                  disabled={flow.busy || field.disabled !== undefined}
                  error={flow.errors[field.id]}
                />
              );
            })}
            {block.note && <p className="text-grey text-small">{block.note}</p>}
            {block.blocks && (
              <FormBlocks flow={flow} actions={actions} blocks={block.blocks} form={form} />
            )}
          </div>
        );
      })}
    </>
  );
}

function PasswordStep({ flow, actions }: { flow: Flow; actions: ActionFlow }) {
  const t = useMessages().renderer;
  const shared = useSharedMessages().common;
  const [password, setPassword] = useState('');
  const form = useId();
  return (
    <Dialog
      open
      onClose={actions.close}
      title={t.confirmIdentity}
      actions={
        <>
          <Button onClick={actions.close}>{shared.cancel}</Button>
          <Button
            type="submit"
            form={form}
            variant={flow.action.tone ? 'danger' : 'ink'}
            busy={flow.busy}
            disabled={!password}
          >
            {flow.action.label}
          </Button>
        </>
      }
    >
      <form
        id={form}
        onSubmit={(event) => {
          event.preventDefault();
          if (password && !flow.busy) actions.password(password);
          setPassword('');
        }}
      >
        <Field
          label={t.password}
          type="password"
          autoComplete="current-password"
          autoFocus
          value={password}
          error={flow.passwordError}
          onChange={(event) => setPassword(event.target.value)}
        />
      </form>
      {flow.problem && <Notice tone="danger" title={flow.problem} small />}
    </Dialog>
  );
}

/** Every dialog an action goes through, one after the other. */
export function ActionDialog({ actions }: { actions: ActionFlow }) {
  const t = useMessages().renderer;
  const shared = useSharedMessages().common;
  const form = useId();
  const { flow } = actions;
  const media = useMedia(flow?.action.pick?.map((one) => one.media) ?? []);
  if (!flow) return null;
  const cancel = <Button onClick={actions.close}>{shared.cancel}</Button>;
  const problem = flow.problem && <Notice tone="danger" title={flow.problem} small />;

  if (flow.discarding) {
    return (
      <Dialog
        open
        onClose={actions.keepEditing}
        title={t.discardTitle}
        actions={
          <>
            <Button onClick={actions.keepEditing}>{t.keepEditing}</Button>
            <Button variant="danger" onClick={actions.close}>
              {t.discard}
            </Button>
          </>
        }
      />
    );
  }

  switch (flow.step) {
    case 'pick':
      return (
        <Dialog open onClose={actions.close} title={flow.action.label} actions={cancel}>
          <List>
            {flow.action.pick?.map((one) => {
              const picture = media(one.media);
              return (
                <Row
                  key={one.id}
                  {...(picture && { media: picture })}
                  title={one.title}
                  {...(one.description && { detail: one.description })}
                  onOpen={() => actions.pick(one.id)}
                />
              );
            })}
          </List>
        </Dialog>
      );
    case 'form': {
      const picked = flow.action.pick?.find((one) => one.id === flow.pick);
      return (
        <Dialog
          open
          onClose={actions.close}
          title={flow.form?.title ?? picked?.title ?? flow.action.label}
          actions={
            <>
              {cancel}
              {flow.form?.actions?.map((action) => (
                <Button
                  key={action.id}
                  {...(action.icon && { icon: platformIcon(action.icon) })}
                  disabled={flow.busy || action.disabled !== undefined}
                  onClick={() => actions.beside(action)}
                >
                  {action.label}
                </Button>
              ))}
              <Button
                type="submit"
                form={form}
                variant={flow.action.tone ? 'danger' : 'ink'}
                busy={flow.busy}
              >
                {flow.form?.submit}
              </Button>
            </>
          }
        >
          <form
            id={form}
            noValidate
            className="grid grid-cols-1 gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              if (!flow.busy) actions.submit();
            }}
          >
            {flow.form?.text && <p>{flow.form.text}</p>}
            {flow.form && (
              <FormBlocks
                flow={flow}
                actions={actions}
                blocks={flow.form.blocks}
                form={flow.pick ? `${flow.action.id}:${flow.pick}` : flow.action.id}
              />
            )}
          </form>
          {problem}
        </Dialog>
      );
    }
    case 'confirm':
      return (
        <Dialog
          open
          onClose={actions.close}
          title={flow.action.confirm?.title ?? flow.action.label}
          actions={
            <>
              {cancel}
              <Button
                variant={flow.action.tone ? 'danger' : 'ink'}
                busy={flow.busy}
                onClick={actions.confirm}
              >
                {flow.action.confirm?.label ?? flow.action.label}
              </Button>
            </>
          }
        >
          {flow.action.confirm?.text && <p>{flow.action.confirm.text}</p>}
          {problem}
        </Dialog>
      );
    case 'password':
      return <PasswordStep flow={flow} actions={actions} />;
    case 'reveal':
      return (
        <Dialog
          open
          onClose={actions.close}
          title={flow.reveal?.title ?? flow.action.label}
          actions={
            <>
              {flow.reveal?.actions?.map((action) => (
                <Button key={action.id} onClick={() => actions.start(action, flow.item)}>
                  {action.label}
                </Button>
              ))}
              <Button variant="ink" onClick={actions.close}>
                {t.done}
              </Button>
            </>
          }
        >
          {flow.reveal?.text && <p>{flow.reveal.text}</p>}
          <CopyLine label={flow.reveal?.title ?? ''} value={flow.reveal?.value ?? ''} />
        </Dialog>
      );
  }
}
