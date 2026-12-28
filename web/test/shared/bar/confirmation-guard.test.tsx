import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfirmationGuard, GUARD_MS } from '../../../src/shared/bar/confirmation-guard';

const allow = vi.fn();

beforeEach(() => {
  vi.useFakeTimers();
  allow.mockClear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function show(framed: boolean) {
  render(
    <ConfirmationGuard framed={framed}>
      <button type="button" onClick={allow}>
        Allow
      </button>
    </ConfirmationGuard>,
  );
  return () => fireEvent.click(screen.getByRole('button'));
}

describe('ConfirmationGuard', () => {
  it('takes no click during the first half second on screen, in a frame', () => {
    const click = show(true);

    click();
    act(() => vi.advanceTimersByTime(GUARD_MS - 1));
    click();
    expect(allow).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(1));
    click();
    expect(allow).toHaveBeenCalledOnce();
  });

  it.each([
    ['innerWidth', 319],
    ['innerHeight', 199],
  ])('takes none while the frame is too small (%s)', (side, size) => {
    const click = show(true);
    vi.stubGlobal(side, size);
    act(() => vi.advanceTimersByTime(GUARD_MS));

    click();

    expect(allow).not.toHaveBeenCalled();
  });

  it('leaves the core’s own pages alone', () => {
    show(false)();
    expect(allow).toHaveBeenCalledOnce();
  });
});
