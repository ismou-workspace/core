import { useUndoable } from '@ismou-workspace/app-react';
import type {
  SettingsAction,
  SettingsForm,
  SettingsItemRef,
  SettingsLink,
  SettingsResult,
} from '@ismou-workspace/contracts';
import { ApiError, navigateToUrl } from '@ismou-workspace/web-kit';
import { useState } from 'react';
import { useMessages } from '../../../../translations';
import {
  runSettingsAction,
  type SettingsTarget,
  TooManyTriesError,
} from '../../../api/settings.api';
import { type FormValues, fieldsIn, formInput } from '../values';
import { download } from './download';

export type FlowStep = 'pick' | 'form' | 'confirm' | 'password' | 'reveal';

export interface Flow {
  action: SettingsAction;
  item: SettingsItemRef | undefined;
  step: FlowStep;
  pick?: string | undefined;
  form?: SettingsForm | undefined;
  values: FormValues;
  files: Record<string, File>;
  confirmed: boolean;
  password: string;
  errors: Record<string, string>;
  passwordError?: string | undefined;
  /** What went wrong that no field says. */
  problem?: string | undefined;
  reveal?: SettingsResult['reveal'];
  /** Closing with something typed asks first. */
  discarding: boolean;
  busy: boolean;
}

export interface ActionFlowOptions {
  target: SettingsTarget;
  of: string | undefined;
  offline: boolean;
  follow: (link: SettingsLink) => void;
  goTo: (page: string, of: string | undefined) => void;
  enqueue: <Result>(call: () => Promise<Result>) => Promise<Result>;
  /** Something was done: the page and what shows it are read again. */
  done: () => Promise<unknown> | undefined;
}

const fresh = (action: SettingsAction, item: SettingsItemRef | undefined): Flow => ({
  action,
  item,
  step: 'form',
  form: action.form,
  values: {},
  files: {},
  confirmed: false,
  password: '',
  errors: {},
  discarding: false,
  busy: false,
});

/** What of the typed secrets and picked files the next form asks again. */
function kept(flow: Flow, form: SettingsForm) {
  const again = new Set(
    fieldsIn(form.blocks)
      .filter(({ field }) => field.kind === 'secret' || field.kind === 'file')
      .map(({ field }) => field.id),
  );
  const only = <Value>(record: Record<string, Value>) =>
    Object.fromEntries(Object.entries(record).filter(([id]) => again.has(id)));
  return { values: only(flow.values) as FormValues, files: only(flow.files) };
}

/**
 * An action from its press to its answer: choices, form, question, password, the next form, what
 * is shown once. A form the app answers with submits to the same action.
 */
export function useActionFlow({
  target,
  of,
  offline,
  follow,
  goTo,
  enqueue,
  done: changed,
}: ActionFlowOptions) {
  const t = useMessages().renderer;
  const { done } = useUndoable();
  const [flow, setFlow] = useState<Flow | null>(null);
  const [running, setRunning] = useState<string>();

  function offerUndo(result: SettingsResult, fallback: string) {
    const { undo, message } = result;
    if (!undo) {
      if (message) done({ message });
      return;
    }
    done({
      message: message ?? fallback,
      undo: async () => {
        await enqueue(() => runSettingsAction(target, undo.action, of, undo.call));
        await changed();
      },
    });
  }

  async function run(current: Flow, { side }: { side?: SettingsAction } = {}) {
    const action = side ?? current.action;
    const sent = current.form
      ? formInput(current.form, current.values, current.files)
      : { input: {}, files: {} };
    const inDialog = current.step !== 'form' || current.form !== undefined;
    if (inDialog) setFlow({ ...current, busy: true, problem: undefined });
    else setRunning(action.id);
    try {
      const answer = await enqueue(() =>
        runSettingsAction(
          target,
          action.id,
          of,
          {
            ...(current.item && { in: current.item }),
            ...(current.pick !== undefined && { pick: current.pick }),
            input: sent.input,
            ...(current.password && { password: current.password }),
          },
          sent.files,
        ),
      );
      if ('file' in answer) {
        download(answer.file, answer.name ?? action.id);
        setFlow(null);
        return;
      }
      const { result } = answer;
      await changed();
      if (result.form) {
        setFlow({
          ...current,
          ...kept(current, result.form),
          step: 'form',
          form: result.form,
          errors: {},
          problem: undefined,
          passwordError: undefined,
          // Asked and answered: the next step sends it again.
          confirmed: current.confirmed || side === undefined,
          busy: false,
        });
      } else if (result.reveal) {
        setFlow({ ...current, step: 'reveal', reveal: result.reveal, busy: false });
      } else if (side && !result.goTo && !result.open) {
        setFlow({ ...current, busy: false });
      } else {
        setFlow(null);
      }
      offerUndo(result, action.label);
      if (result.goTo) goTo(result.goTo.page, result.goTo.of);
      if (result.open) navigateToUrl(new URL(result.open, window.location.origin).href);
    } catch (error) {
      fail(current, error);
    } finally {
      setRunning(undefined);
    }
  }

  function fail(current: Flow, error: unknown) {
    const refused = error instanceof ApiError ? error : undefined;
    const message = refused?.message ?? t.failed;
    if (error instanceof TooManyTriesError) {
      setFlow({
        ...current,
        step: 'password',
        passwordError: t.tooManyTries(error.minutes),
        busy: false,
      });
    } else if (refused?.status === 403 && current.password) {
      setFlow({
        ...current,
        step: 'password',
        password: '',
        passwordError: t.wrongPassword,
        busy: false,
      });
    } else if (refused?.status === 422 && current.form) {
      const unplaced = !Object.keys(refused.fields).length;
      setFlow({
        ...current,
        step: 'form',
        errors: { ...refused.fields },
        ...(unplaced && { problem: message }),
        busy: false,
      });
    } else if (current.form || current.step === 'password' || current.step === 'confirm') {
      setFlow({ ...current, problem: message, busy: false });
    } else {
      setFlow(null);
      done({ message });
      if (refused?.status === 404 || refused?.status === 409) void changed();
    }
  }

  /** The next thing the action asks, else its call. */
  function proceed(current: Flow) {
    if (current.action.confirm && !current.confirmed) {
      setFlow({ ...current, step: 'confirm', problem: undefined });
    } else if (current.action.password && !current.password) {
      setFlow({ ...current, step: 'password', problem: undefined });
    } else {
      void run(current);
    }
  }

  function start(action: SettingsAction, item?: SettingsItemRef) {
    if (action.to) return follow(action.to);
    if (offline) return;
    const first = fresh(action, item);
    if (action.pick) setFlow({ ...first, step: 'pick', form: undefined });
    else if (action.form) setFlow(first);
    else proceed({ ...first, form: undefined });
  }

  return {
    flow,
    running,
    start,
    close: () => {
      if (!flow || flow.busy) return;
      const typed = Object.keys(flow.values).length + Object.keys(flow.files).length > 0;
      if (flow.step === 'form' && typed && !flow.discarding) {
        setFlow({ ...flow, discarding: true });
      } else setFlow(null);
    },
    keepEditing: () => flow && setFlow({ ...flow, discarding: false }),
    pick: (id: string) => {
      const picked = flow?.action.pick?.find((one) => one.id === id);
      if (flow && picked) setFlow({ ...flow, step: 'form', pick: id, form: picked.form });
    },
    type: (id: string, value: FormValues[string]) =>
      setFlow((now) => {
        if (!now) return now;
        const { [id]: _, ...errors } = now.errors;
        return { ...now, values: { ...now.values, [id]: value }, errors };
      }),
    attach: (id: string, file: File | undefined) =>
      setFlow((now) => {
        if (!now) return now;
        const { [id]: _, ...files } = now.files;
        const { [id]: _error, ...errors } = now.errors;
        return { ...now, files: file ? { ...files, [id]: file } : files, errors };
      }),
    submit: () => {
      if (!flow?.form) return;
      const { missing } = formInput(flow.form, flow.values, flow.files);
      if (missing.length) {
        setFlow({ ...flow, errors: Object.fromEntries(missing.map((id) => [id, t.required])) });
      } else proceed(flow);
    },
    confirm: () => flow && proceed({ ...flow, confirmed: true }),
    password: (password: string) => {
      if (flow) void run({ ...flow, password, passwordError: undefined });
    },
    /** A button beside a form's: it takes what is typed, and may answer the form again. */
    beside: (action: SettingsAction) => {
      if (!flow) return;
      if (action.to || action.pick || action.form || action.confirm || action.password) {
        start(action, flow.item);
      } else void run(flow, { side: action });
    },
  };
}

export type ActionFlow = ReturnType<typeof useActionFlow>;
