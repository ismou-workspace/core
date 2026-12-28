/* The core web client's texts, one folder for each part of it. */
import { account } from './account/fr';
import { activity } from './activity/fr';
import { admin } from './admin/fr';
import { bar } from './bar/fr';
import type { en } from './en';
import { frame } from './frame/fr';
import { renderer } from './renderer/fr';
import { signIn } from './sign-in/fr';

export const fr: typeof en = { frame, renderer, account, admin, activity, signIn, bar };
