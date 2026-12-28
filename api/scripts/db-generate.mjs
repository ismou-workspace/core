/**
 * `drizzle-kit generate`, then the statements Drizzle can't describe (`database/custom.sql`),
 * added to the first migration when it was made anew.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const api = join(import.meta.dirname, '..');
execFileSync('drizzle-kit', ['generate', ...process.argv.slice(2)], { cwd: api, stdio: 'inherit' });

const migrations = join(api, 'drizzle');
const [first] = readdirSync(migrations)
  .filter((name) => name.startsWith('0000_') && name.endsWith('.sql'))
  .map((name) => join(migrations, name));
const custom = readFileSync(join(api, 'src/database/custom.sql'), 'utf8');
if (first && !readFileSync(first, 'utf8').includes(custom.trim())) {
  appendFileSync(first, `--> statement-breakpoint\n${custom}`);
}
