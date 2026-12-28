import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CAPABILITIES } from '../../../support/answer';
import { renderThread, stubUploads } from '../../../support/thread';

const started = vi.fn();

class Recorder {
  state = 'inactive';
  mimeType = 'audio/webm';
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start() {
    this.state = 'recording';
    started();
  }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['sound']) });
    this.onstop?.();
  }
}

const microphone = (get: () => Promise<unknown>) =>
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: get },
  });

beforeEach(() => {
  vi.stubGlobal('MediaRecorder', Recorder);
  microphone(async () => ({ getTracks: () => [] }));
});

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

const render = () =>
  renderThread({
    'GET /api/artemis/capabilities': () =>
      Response.json({ ...CAPABILITIES, dictation: 'recorded' }),
  });

describe('dictation', () => {
  it('writes the words in the composer', async () => {
    render();
    stubUploads(() => ({ text: 'bread and milk' }));
    const field = await screen.findByRole('textbox', { name: 'Message Artemis' });
    fireEvent.change(field, { target: { value: 'Buy' } });
    (field as HTMLTextAreaElement).setSelectionRange(3, 3);

    fireEvent.click(await screen.findByRole('button', { name: 'Dictate' }));
    await waitFor(() => expect(started).toHaveBeenCalled());
    fireEvent.click(screen.getByRole('button', { name: 'Keep the words' }));

    const after = await screen.findByRole('textbox', { name: 'Message Artemis' });
    await waitFor(() => expect((after as HTMLTextAreaElement).value).toBe('Buy bread and milk'));
  });

  it('is dropped by Escape', async () => {
    render();
    fireEvent.click(await screen.findByRole('button', { name: 'Dictate' }));
    await screen.findByRole('button', { name: 'Cancel dictation' });

    fireEvent.keyDown(document.body, { key: 'Escape' });

    expect(await screen.findByRole('textbox', { name: 'Message Artemis' })).toBeDefined();
  });

  it('says the microphone is blocked', async () => {
    microphone(() => Promise.reject(new DOMException('no', 'NotAllowedError')));
    render();

    fireEvent.click(await screen.findByRole('button', { name: 'Dictate' }));

    expect(await screen.findByText('Microphone blocked. Allow access first')).toBeDefined();
  });
});
