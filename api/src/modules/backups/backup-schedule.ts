/* Backups run at three in the morning, the server's time: every night, or on Sundays. */

export type BackupFrequency = 'daily' | 'weekly';

const HOUR = 3;
const SUNDAY = 0;

/** The run of the day `days` after `date`'s. Calendar days: a change of clock moves nothing. */
const slotOf = (date: Date, days: number) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, HOUR);

const runsOn = (slot: Date, frequency: BackupFrequency) =>
  frequency === 'daily' || slot.getDay() === SUNDAY;

function slotFrom(now: Date, frequency: BackupFrequency, step: 1 | -1): Date {
  for (let days = 0; ; days += step) {
    const slot = slotOf(now, days);
    const past = slot.getTime() <= now.getTime();
    if (runsOn(slot, frequency) && (step === 1 ? !past : past)) return slot;
  }
}

/** The first run after `now`. */
export const nextRun = (now: Date, frequency: BackupFrequency) => slotFrom(now, frequency, 1);

/** The latest run due by `now`. */
export const lastDue = (now: Date, frequency: BackupFrequency) => slotFrom(now, frequency, -1);
