const POPUP_FEATURES = 'popup,width=480,height=720';

/** Sign-in in a small window, in a new tab when the browser blocks it. */
export function openSignIn(url: string) {
  if (!window.open(url, 'ismou-sign-in', POPUP_FEATURES)) window.open(url, '_blank');
}
