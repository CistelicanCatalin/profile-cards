// Entry point of the profile-cards GitHub Action (also runnable locally).
// Inputs come from the action (INPUT_*) or plain environment variables:
//   token / GITHUB_TOKEN   token that can read the user's contribution calendar
//   username / GH_USER     whose profile to draw (defaults to the repository owner)
//   config                 path to a JSON config (header, stack, build, contact, theme)
//   output_dir             where the SVGs are written (default: dist)
//   cards                  comma-separated list of cards to write (default: all available)
import { mkdirSync, readFileSync, writeFileSync, existsSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderAll } from './render.mjs';

const input = (name, fallback = '') => {
  const v = process.env[`INPUT_${name.toUpperCase()}`];
  return v !== undefined && v !== '' ? v.trim() : fallback;
};

const token = input('token', process.env.GITHUB_TOKEN ?? '');
const username = input('username', process.env.GH_USER ?? process.env.GITHUB_REPOSITORY_OWNER ?? '');
const configPath = input('config', '.github/profile-cards.json');
const outDir = input('output_dir', 'dist');
const wanted = input('cards', '').split(',').map((s) => s.trim()).filter(Boolean);

if (!token) fail('A token is required: pass `token` (usually ${{ secrets.GITHUB_TOKEN }}).');
if (!username) fail('Could not tell whose profile to draw: pass `username`.');

let config = {};
if (existsSync(configPath)) {
  try {
    config = JSON.parse(readFileSync(configPath, 'utf8'));
  } catch (e) {
    fail(`Could not parse ${configPath}: ${e.message}`);
  }
} else {
  console.log(`No config at ${configPath}: only the data cards (stats, rings, calendar, activity, divider) will be drawn.`);
}

const query = `query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{
  totalContributions weeks{contributionDays{date contributionCount}}}}}}`;
const res = await fetch('https://api.github.com/graphql', {
  method: 'POST',
  headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-cards' },
  body: JSON.stringify({ query, variables: { login: username } }),
});
const json = await res.json().catch(() => ({}));
if (!res.ok || json.errors || !json.data?.user) fail(`GitHub API error: ${JSON.stringify(json.errors ?? json.message ?? res.status)}`);

const { cards, summary } = renderAll({ cal: json.data.user.contributionsCollection.contributionCalendar, config });

mkdirSync(outDir, { recursive: true });
const written = [];
for (const [name, svg] of Object.entries(cards)) {
  if (wanted.length && !wanted.includes(name)) continue;
  writeFileSync(join(outDir, `${name}.svg`), svg);
  written.push(`${name}.svg`);
}
console.log(`profile-cards: ${username} · ${summary.total} contributions · streak ${summary.current} (longest ${summary.longest})`);
console.log(`Wrote ${written.length} cards to ${outDir}/: ${written.join(', ')}`);
if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `cards=${written.join(',')}\n`);

function fail(message) {
  console.error(`::error::${message}`);
  process.exit(1);
}
