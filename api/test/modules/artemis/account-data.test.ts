import { describe, expect, it } from 'vitest';
import { ADA, createArtemisTest, GRACE } from '../../support/artemis/artemis-test-app';

const textOf = (content: unknown) => Buffer.from(content as Uint8Array).toString();

describe('what Artemis keeps of an account', () => {
  it('is counted and exported: conversations, memory and files, its own alone', async () => {
    const test = createArtemisTest();
    const ada = test.signedIn();
    const uploaded = await test.upload(ada, new File(['a,b'], 'plan.csv', { type: 'text/csv' }));
    const { id } = (await uploaded.json()) as { id: string };
    await test.send(ada, { kind: 'message', parentId: null, text: 'Keep this', fileIds: [id] });

    const usage = await test.accountData.usage(ADA.id);
    expect(usage.bytes).toBeGreaterThanOrEqual(3);
    expect(usage.trashBytes).toBe(0);

    const files = [];
    for await (const file of test.accountData.export(ADA.id, new AbortController().signal)) {
      files.push(file);
    }
    const paths = files.map(({ path }) => path);
    expect(paths).toContain('files/plan.csv');
    expect(paths).toContain('memory/persona.md');
    const conversation = files.find(({ path }) => path.startsWith('conversations/'));
    expect(textOf(conversation?.content)).toContain('Keep this');
    for (const file of files) {
      expect(file.size).toBe(Buffer.from(file.content as Uint8Array).byteLength);
    }

    const others = [];
    for await (const file of test.accountData.export(GRACE.id, new AbortController().signal)) {
      others.push(file.path);
    }
    expect(others).toEqual([]);
    expect(test.accountData.has(GRACE.id)).toBe(false);
    expect(test.accountData.has(ADA.id)).toBe(true);
  });
});
