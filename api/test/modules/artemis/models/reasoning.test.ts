import type { ReasoningChoice } from '@ismou-workspace/artemis-contracts';
import { describe, expect, it } from 'vitest';
import { ADA, createArtemisTest } from '../../../support/artemis/artemis-test-app';

const hello = { kind: 'message', parentId: null, text: 'Plan my week.' } as const;

async function setup({ choice = 'low', status = 200 } = {}) {
  const test = createArtemisTest({ services: { mistral: true }, typesafe: { choice, status } });
  const administrator = test.signedIn(ADA, true);
  const settings = () => test.services.models.settings();
  const [model] = (await settings()).models;
  if (!model) throw new Error('No model.');
  const choose = (level: ReasoningChoice) => test.services.models.selectReasoning(model.ref, level);
  const addRouter = () =>
    test.services.settings.update('typesafe', { key: 'typesafe-test-key-1357' }, ADA.id);
  return { test, administrator, model, settings, choose, addRouter };
}

describe('reasoning effort', () => {
  it('offers the lowest levels of a model, and automatic once a decision model is set', async () => {
    const { model, settings, choose, addRouter } = await setup();
    expect(model.reasoningChoices).toHaveLength(3);
    expect(model.reasoning).toBe('high');
    await expect(choose('auto')).rejects.toMatchObject({ status: 400 });
    await choose('max');

    addRouter();
    const [offered] = (await settings()).models;
    expect(offered?.reasoningChoices).toEqual([...model.reasoningChoices, 'auto']);
  });

  it('asks the decision model once for each message left on automatic', async () => {
    const { test, administrator, model, choose, addRouter } = await setup({ choice: 'low' });
    addRouter();
    await choose('auto');

    const { conversation } = await test.send(administrator, hello);

    // Without a computer, the context alone was read before the choice.
    expect(conversation.messages.at(-1)?.metadata?.preparation).toMatchObject({ computer: false });
    // What it chose, and when it was asked, are kept with the answer.
    expect(conversation.messages.at(-1)?.metadata?.effortChoice).toMatchObject({ level: 'low' });
    expect(test.typesafe.requests).toEqual([
      {
        model: 'jev-latest',
        state: 'Plan my week.',
        questions: {
          reasoning: {
            type: 'choice',
            instructions: 'Which llm reasoning effort should be used to answer the state ?',
            criteria: Object.fromEntries(model.reasoningChoices.map((level) => [level, level])),
          },
        },
      },
    ]);
    expect(JSON.stringify(test.mistral.requests.at(-1))).toContain('"reasoning_effort":"low"');
  });

  it('answers at the model’s default when the decision model fails', async () => {
    const { test, administrator, choose, addRouter } = await setup({ status: 529 });
    addRouter();
    await choose('auto');

    const { conversation } = await test.send(administrator, hello);

    expect(conversation.messages.at(-1)?.metadata?.status).toBe('complete');
    expect(conversation.messages.at(-1)?.metadata?.effortChoice).toMatchObject({ level: null });
    expect(JSON.stringify(test.mistral.requests.at(-1))).toContain('"reasoning_effort":"high"');
  });
});
