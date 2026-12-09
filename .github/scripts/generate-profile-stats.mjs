// Renders profile/stats-card.svg in the same card design as the manual gh-stats card,
// but from live GitHub data. Requires env: GH_TOKEN, GH_LOGIN.
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

const API = "https://api.github.com/graphql";
const token = process.env.GH_TOKEN;
const login = process.env.GH_LOGIN;
if (!token || !login) {
  console.error("GH_TOKEN and GH_LOGIN must be set");
  process.exit(1);
}

const query = `
query($login: String!) {
  user(login: $login) {
    contributionsCollection {
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      totalRepositoriesWithContributedCommits
      contributionCalendar { totalContributions }
    }
    repositories(first: 100, ownerAffiliations: OWNER, isFork: false) {
      totalCount
      nodes {
        stargazerCount
        primaryLanguage { name color }
      }
    }
  }
}`;

const res = await fetch(API, {
  method: "POST",
  headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json" },
  body: JSON.stringify({ query, variables: { login } }),
});
const json = await res.json();
if (!res.ok || json.errors) {
  console.error(JSON.stringify(json.errors ?? json));
  process.exit(1);
}

if (!json.data?.user) {
  console.error(`No GraphQL user returned for login "${login}"`);
  process.exit(1);
}

const user = json.data.user;
const cc = user.contributionsCollection;
const stars = user.repositories.nodes.reduce((n, r) => n + r.stargazerCount, 0);

const langs = new Map();
for (const repo of user.repositories.nodes) {
  const lang = repo.primaryLanguage;
  if (lang) langs.set(lang.name, (langs.get(lang.name) ?? 0) + 1);
}
const byCount = [...langs].sort((a, b) => b[1] - a[1]);
const total = byCount.reduce((n, [, c]) => n + c, 0);
const pct = (n) => (total ? Math.round((n / total) * 100) : 0);
const head = byCount.slice(0, 3);
const other = total - head.reduce((n, [, c]) => n + c, 0);

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const fmt = (n) => n.toLocaleString("en-US");

const stats = [
  ["REPOS", user.repositories.totalCount, ""],
  ["COMMITS", cc.totalCommitContributions, "this year"],
  ["PRS", cc.totalPullRequestContributions, "this year"],
  ["ISSUES", cc.totalIssueContributions, "this year"],
  ["STARS", stars, "earned"],
];
const bars = [
  ...head.map(([name, c]) => [name, c, pct(c)]),
  ...(other > 0 ? [["OTHER", other, pct(other)]] : []),
];

const W = 840;
const H = 200;
let y = 52;
let statRows = "";
for (const [label, value, note] of stats) {
  statRows += `  <text x="20" y="${y}" class="label">${label}</text>
  <text x="420" y="${y}" class="value" text-anchor="end">${fmt(value)}</text>
  <text x="${W - 20}" y="${y}" class="note" text-anchor="end">${esc(note)}</text>
`;
  y += 28;
}
let barRows = "";
let by = 52;
for (const [name, , p] of bars) {
  const w = Math.max(2, (p / 100) * 300);
  barRows += `  <text x="470" y="${by}" class="label">${esc(name)}</text>
  <rect x="470" y="${by + 6}" width="300" height="6" rx="3" fill="#21262D" />
  <rect x="470" y="${by + 6}" width="${w.toFixed(1)}" height="6" rx="3" fill="#58D6E8" />
  <text x="${W - 20}" y="${by}" class="value" text-anchor="end">${p}%</text>
`;
  by += 28;
}

const svg = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="none" xmlns="http://www.w3.org/2000/svg" role="img" aria-labelledby="titleId descId">
  <title id="titleId">${esc(login)} GitHub activity</title>
  <desc id="descId">Repositories: ${user.repositories.totalCount}, commits: ${cc.totalCommitContributions}, pull requests: ${cc.totalPullRequestContributions}, issues: ${cc.totalIssueContributions}, stars: ${stars}, contributions: ${cc.contributionCalendar.totalContributions}</desc>
  <style>
    .label { font: 600 12px 'Segoe UI', Ubuntu, sans-serif; fill: #8B949E; letter-spacing: .08em; }
    .value { font: 700 14px 'Segoe UI', Ubuntu, sans-serif; fill: #58D6E8; }
    .note { font: 400 11px 'Segoe UI', Ubuntu, sans-serif; fill: #6E7681; }
    .header { font: 600 16px 'Segoe UI', Ubuntu, sans-serif; fill: #58D6E8; }
    .sub { font: 400 11px 'Segoe UI', Ubuntu, sans-serif; fill: #6E7681; }
  </style>
  <rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="8" fill="#0D1117" stroke="#30363D" />
  <text x="20" y="26" class="header">Activity.</text>
  <text x="${W - 20}" y="26" class="sub" text-anchor="end">@${esc(login.toUpperCase())} · ${fmt(cc.contributionCalendar.totalContributions)} CONTRIBUTIONS</text>
  <line x1="20" y1="38" x2="${W - 20}" y2="38" stroke="#21262D" />
${statRows}${barRows}</svg>
`;

const out = resolve(process.argv[2] ?? "profile/stats-card.svg");
writeFileSync(out, svg);
console.log(`wrote ${out} (${svg.length} bytes)`);
