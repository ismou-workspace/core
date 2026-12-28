/* The words of Artemis's answers, for the page and the bar. */

export const en = {
  more: (count: number) => `+${count} more`,
  findingImages: 'Finding images',
  drawingChart: 'Drawing the chart',
  cardGone: 'No longer exists',
  cardNoAccess: 'You no longer have access',
  approval: {
    in: (type: string, app: string) => `${type} in ${app}`,
    to: (recipients: string) => `To ${recipients}`,
    change: { title: (name: string) => `Change “${name}”?`, verb: 'Change' },
    add: { title: (name: string) => `Add “${name}”?`, verb: 'Add' },
    trash: { title: (name: string) => `Move “${name}” to trash?`, verb: 'Move to trash' },
    send: { title: (name: string) => `Send “${name}”?`, verb: 'Send' },
    invite: { title: (name: string) => `Invite people to “${name}”?`, verb: 'Invite' },
    share: { title: (name: string) => `Share “${name}”?`, verb: 'Share' },
    destroy: { title: (name: string) => `Delete “${name}” permanently?`, verb: 'Delete' },
    expires: 'If you don’t answer within 10 minutes, nothing is changed.',
    notSent: 'Your answer could not be sent. Try again.',
    empty: 'Empty',
  },
  undoRefused: 'This can no longer be undone',
  panel: {
    help: 'How can I help? For example:',
    withThis: 'What would you like to do with this?',
    stop: 'Stop',
    stopped: 'Stopped.',
    again: 'Ask again',
    continue: 'Continue in Artemis',
    signedOut: 'Sign in to talk to me.',
    signIn: 'Sign in',
    pageClosed: 'The page is closed',
    failed: 'I couldn’t answer',
    tryAgain: 'Try again',
    passFound: (app: string, name: string) =>
      `${app} found “${name}” on this device. I can’t see the password, but you can copy it.`,
    passLocked: (app: string) =>
      `${app} is locked, so it can’t look for a login. Unlock it, then ask me again.`,
    unlock: (app: string) => `Unlock ${app}`,
    open: 'Open',
    anyway: 'Ask Artemis anyway',
  },
  errors: {
    'too-many-steps': 'This took too many steps. Ask me again to go on.',
    'too-long': 'This conversation is too long. Start a new one.',
    declined: 'The model I use declined to answer this.',
    provider: 'My AI provider didn’t respond in time.',
    timeout: 'My AI provider didn’t respond in time.',
    interrupted: 'My server restarted while I was answering.',
    limit: 'This month’s limit has been reached.',
    unknown: 'Something went wrong.',
  },
  offline: {
    'no-key': 'I’m offline: I need an API key to answer. I can still search for you.',
    provider: 'I’m offline: my AI provider isn’t responding. I can still search for you.',
    limit:
      'I’m offline until next month: the monthly limit has been reached. I can still search for you.',
    fix: 'Fix this',
  },
  suggestions: {
    event: 'What’s planned this week?',
    message: 'Who’s waiting for a reply?',
    person: 'Whose birthday is next?',
    file: 'Find the last file I added',
    note: 'What did I write last?',
    web: 'What’s in the news today?',
    summarise: 'Summarise',
    matters: 'What matters most?',
  },
};

export type AnswerMessages = typeof en;
