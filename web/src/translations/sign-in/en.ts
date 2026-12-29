export const signIn = {
  errors: {
    emailMissing: 'Enter your email address',
    emailInvalid: 'Enter a valid email address',
    passwordMissing: 'Enter your password',
    nameMissing: 'Enter your name',
    incorrect: 'Incorrect email or password.',
    passwordShort: 'Use at least 10 characters. A short sentence works well',
    tooManyTries: (minutes: number) =>
      `Too many tries. Wait ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}.`,
    silent: 'Ismou isn’t responding. Try again',
    emailTaken: 'This address already has an account',
  },
  busy: 'One moment…',
  capsLock: 'Caps Lock is on',
  name: 'Name',
  firstName: 'First name',
  email: 'Email',
  password: 'Password',
  signIn: {
    title: 'Welcome back',
    action: 'Sign in',
    forgot: 'Forgot password?',
    forgotAnswer: 'Ask your administrator to send you a reset link.',
    create: 'Create your account',
  },
  register: {
    haveAccount: 'I already have an account',
    setup: {
      title: 'Welcome to Ismou',
      sentence: 'Create the first account. It will be the administrator of this server.',
      action: 'Continue',
    },
    open: {
      title: 'Create your account',
      sentence: 'You just need a name, an email address and a password.',
      action: 'Create your account',
    },
    invited: {
      title: (name: string | null) => (name ? `Welcome, ${name}` : 'Welcome'),
      sentence: (inviter: string | null) =>
        inviter
          ? `${inviter} has invited you to Ismou. Choose a password to get started.`
          : 'You’re invited to Ismou. Choose a password to get started.',
      thisAddress: 'This invitation is for this address.',
      action: 'Create your account',
    },
    expired: {
      title: 'This invitation no longer works',
      sentence:
        'It has already been used or has expired. Ask the person who invited you for a new one.',
    },
    closed: {
      title: 'Sign-up is by invitation only',
      sentence: 'Ask an administrator of this server for an invitation link.',
    },
  },
  reset: {
    title: 'Choose a new password',
    sentence: (email: string) => `For ${email}. Your devices will be signed out.`,
    action: 'Save and sign in',
    expiredTitle: 'This link no longer works',
    expiredSentence: 'It lasts one hour and works once. Ask your administrator for a new one.',
    signIn: 'Sign in',
  },
  setup: {
    artemis: {
      title: 'Set up Artemis',
      sentence:
        'Artemis needs an API key from an AI provider. Without one she stays offline, but search still works.',
      provider: 'Provider',
      key: 'API key',
      later: 'Set up later',
      missing: 'Paste your API key, or choose “Set up later”',
      action: 'Continue',
    },
    apps: {
      title: 'Choose your apps',
      sentence: 'You can add or remove apps at any time.',
      action: 'Get started',
    },
  },
  consent: {
    wants: (app: string) => `${app} wants to access your account`,
    needsMore: (app: string) => `${app} needs more permissions`,
    onDevice: (device: string, address: string) => `On ${device} · ${address}`,
    usesApps: 'It uses these apps',
    alreadyAllowed: 'Already allowed',
    signedInAs: (name: string) => `Signed in as ${name}`,
    anotherAccount: 'Use another account',
    deny: 'Deny',
    allow: 'Allow',
    allowed: (app: string) => `${app} now has access`,
    denied: (app: string) => `Access denied. Nothing was shared with ${app}`,
    failed: 'Couldn’t save your answer. Try again.',
    expiredTitle: 'This request has expired',
    expiredText: 'Start again from the app. No access was given.',
    back: 'Back to Ismou',
  },
  arrival: {
    welcomeBack: (name: string) => `Welcome back, ${name}`,
    accountReady: 'Your account is ready',
    welcome: (name: string) => `Welcome to Ismou, ${name}`,
    serverReady: 'Your server is ready',
  },
};
