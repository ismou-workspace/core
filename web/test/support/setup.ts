import { configure } from '@testing-library/react';

// The first test of a file waits for its lazy route to load and compile: on a busy machine
// that takes more than Testing Library's default second, far more on a busy machine.
configure({ asyncUtilTimeout: 15_000 });

// jsdom draws no modal: a dialog opens in place.
HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) {
  this.setAttribute('open', '');
};
HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) {
  this.removeAttribute('open');
};
