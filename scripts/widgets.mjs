// Phone-widget bento for a GitHub profile README.
//
//   GITHUB_TOKEN=... node scripts/widgets.mjs                 -> every style in assets/ (your live stats)
//   GITHUB_TOKEN=... node scripts/widgets.mjs --only=alt-dark  -> just assets/widgets-alt-dark.svg (what the README uses)
//   node scripts/widgets.mjs --demo                           -> assets/widgets-demo-*.svg (sample data, no token)
//
// Everything personal lives in profile.config.json, so this works as a template for anyone.
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEMO = process.argv.includes("--demo");
const LEVELS = ["NONE", "FIRST_QUARTILE", "SECOND_QUARTILE", "THIRD_QUARTILE", "FOURTH_QUARTILE"];
const ONLY = process.argv.find((a) => a.startsWith("--only="))?.slice(7).split(",");
const config = DEMO
  ? {
      username: "octocat", name: "Alex Rivera", tagline: "Full stack developer", status: "Open to collabs",
      website: "alexrivera.dev", instagram: "alex.rivera", linkedin: "alexrivera", company: "Acme", timezone: "PST", location: "San Francisco",
      ticker: ["full stack developer", "{contributions} contributions this year", "{streak}-day streak", "shipping from SF", "on GitHub since {since}"],
      stack: ["TypeScript", "React", "Go", "Postgres", "Docker"],
    }
  : JSON.parse(await readFile(path.join(root, "profile.config.json"), "utf8"));

// ---------- data ----------
const rand = (seed) => { const x = Math.sin(seed * 9301 + 49297) * 233280; return x - Math.floor(x); };

async function liveData() {
  const token = process.env.PROFILE_TOKEN || process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (!token) throw new Error("Set GITHUB_TOKEN, or run with --demo for sample data.");
  const headers = { Authorization: `bearer ${token}`, "User-Agent": "widget-bento-readme" };
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST", headers,
    body: JSON.stringify({
      query: `query($login:String!){ user(login:$login){ name createdAt avatarUrl location
        repositories(privacy:PUBLIC){ totalCount }
        contributionsCollection{ contributionCalendar{ totalContributions
          weeks{ contributionDays{ date contributionCount weekday contributionLevel } } } } } }`,
      variables: { login: config.username },
    }),
  });
  const json = await res.json();
  if (json.errors) throw new Error(JSON.stringify(json.errors));
  const u = json.data.user;
  const reposRes = await fetch(`https://api.github.com/users/${config.username}/repos?sort=pushed&per_page=100`, { headers });
  const repos = (await reposRes.json()).filter((r) => !r.fork);
  const byName = Object.fromEntries(repos.map((r) => [r.name.toLowerCase(), r]));
  const featured = (config.featuredRepos?.length ? config.featuredRepos.map((n) => byName[n.toLowerCase()]) : [...repos].sort((a, b) => b.stargazers_count - a.stargazers_count))
    .filter(Boolean).slice(0, 3)
    .map((r) => ({ name: r.name, description: r.description, language: r.language, stars: r.stargazers_count, pushedAt: r.pushed_at }));
  // Skip the profile repo itself: the daily refresh commits would keep it on top.
  const last = repos.find((r) => r.name.toLowerCase() !== config.username.toLowerCase() && !r.fork) || repos[0];
  const buf = Buffer.from(await (await fetch(`${u.avatarUrl}${u.avatarUrl.includes("?") ? "&" : "?"}s=200`)).arrayBuffer());
  const mime = buf[0] === 0x89 ? "image/png" : "image/jpeg";
  let weeks = u.contributionsCollection.contributionCalendar.weeks.map((w) => w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount, weekday: d.weekday })));
  // The profile page's own graph counts a few contributions the API leaves out, and splits days differently.
  // Use it when we can read it, so the numbers match what visitors see on your profile.
  try {
    const page = await (await fetch(`https://github.com/users/${config.username}/contributions`, { headers: { "User-Agent": "widget-bento-readme", "X-Requested-With": "XMLHttpRequest" } })).text();
    const dateOf = Object.fromEntries([...page.matchAll(/data-date="([\d-]+)"[^>]*?id="(contribution-day-component-\d+-\d+)"/g)].map((m) => [m[2], m[1]]));
    const counts = {};
    for (const m of page.matchAll(/for="(contribution-day-component-\d+-\d+)"[^>]*>([^<]*)<\/tool-tip>/g)) {
      if (!dateOf[m[1]]) continue;
      const n = m[2].match(/^([\d,]+) contribution/);
      counts[dateOf[m[1]]] = n ? +n[1].replace(/,/g, "") : 0;
    }
    const dates = Object.keys(counts).sort();
    if (dates.length > 300) {
      const byWeek = [];
      for (const date of dates) {
        const weekday = new Date(date + "T12:00:00Z").getUTCDay();
        if (!byWeek.length || weekday === 0) byWeek.push([]);
        byWeek[byWeek.length - 1].push({ date, count: counts[date], weekday });
      }
      weeks = byWeek;
    }
  } catch (e) { console.warn("profile calendar unavailable, using the API:", e.message); }
  return {
    name: config.name || u.name, login: config.username, location: config.location || u.location,
    createdAt: u.createdAt, publicRepos: u.repositories.totalCount,
    weeks,
    total: weeks.flat().reduce((a, d) => a + d.count, 0),
    repos: featured,
    now: config.nowBuilding || { name: last?.name ?? "something new", description: last?.description ?? "", pushedAt: last?.pushed_at },
    avatar: `data:${mime};base64,${buf.toString("base64")}`,
  };
}

function demoData() {
  const end = new Date(); end.setUTCHours(0, 0, 0, 0);
  const start = new Date(end); start.setUTCDate(start.getUTCDate() - 364 - end.getUTCDay());
  const weeks = [];
  let total = 0;
  for (let d = new Date(start), i = 0; d <= end; d.setUTCDate(d.getUTCDate() + 1), i++) {
    const wd = d.getUTCDay();
    if (wd === 0) weeks.push([]);
    const r = rand(i + 7);
    const quiet = (wd === 0 || wd === 6) ? 0.45 : 0.12;
    const count = r < quiet ? 0 : Math.floor(Math.pow(rand(i * 3 + 1), 1.8) * (wd === 0 || wd === 6 ? 14 : 34)) + 1;
    total += count;
    weeks.at(-1).push({ date: d.toISOString().slice(0, 10), count, weekday: wd });
  }
  // keep a healthy streak at the end so the demo looks alive
  const flat = weeks.flat();
  for (let k = flat.length - 1; k > flat.length - 48; k--) if (!flat[k].count) { flat[k].count = 3; total += 3; }
  return {
    name: config.name, login: config.username, location: config.location, createdAt: "2017-03-14T10:00:00Z", publicRepos: 42,
    weeks, total,
    repos: [
      { name: "pixel-forge", description: "Tiny pixel-art editor that runs in the browser", language: "TypeScript", stars: 128, pushedAt: new Date(Date.now() - 2 * 864e5).toISOString() },
      { name: "go-queue", description: "Durable job queue backed by Postgres", language: "Go", stars: 64, pushedAt: new Date(Date.now() - 40 * 864e5).toISOString() },
      { name: "dotfiles", description: "My terminal, editor and shell setup", language: "Shell", stars: 21, pushedAt: new Date(Date.now() - 200 * 864e5).toISOString() },
    ],
    now: { name: "pixel-forge", description: "Tiny pixel-art editor that runs in the browser", pushedAt: new Date(Date.now() - 2 * 864e5).toISOString() },
    avatar: null,
  };
}

const data = DEMO ? demoData() : await liveData();

// ---------- stats ----------
const days = data.weeks.flat();
{
  // Heatmap levels: relative to the busiest 5% of days (so one huge day doesn't flatten the rest), on a gentle curve.
  const nz = days.map((d) => d.count).filter(Boolean).sort((a, b) => a - b);
  const p95 = nz[Math.floor(0.95 * (nz.length - 1))] || 1;
  for (const d of days) d.level = d.count ? Math.min(4, Math.max(1, Math.round(4 * Math.sqrt(Math.min(1, d.count / p95))))) : 0;
}
let streak = 0;
for (let i = days.length - 1; i >= 0; i--) {
  if (days[i].count > 0) streak++;
  else if (i === days.length - 1) continue; // today isn't over yet
  else break;
}
const streakStart = streak ? days[days.length - streak - (days[days.length - 1].count > 0 ? 0 : 1)]?.date : null;
let longest = 0, run = 0;
for (const d of days) { run = d.count > 0 ? run + 1 : 0; longest = Math.max(longest, run); }
const activeDays = days.filter((d) => d.count > 0).length;
const peak = days.reduce((a, b) => (b.count > a.count ? b : a));
const last30 = days.slice(-30);
const commits30 = last30.reduce((a, d) => a + d.count, 0);
const avg30 = Math.max(1, Math.round((data.total / days.length) * 30));
const active30 = last30.filter((d) => d.count > 0).length;
const last7 = days.slice(-7);
const active7 = last7.filter((d) => d.count > 0).length;
const nonzero = days.map((d) => d.count).filter(Boolean).sort((a, b) => a - b);
const median = nonzero[Math.floor(nonzero.length / 2)] || 1;
const created = new Date(data.createdAt);
const years = Math.floor((Date.now() - created) / (365.25 * 864e5));
const perDay = data.total / days.length;
const nextAnniv = (() => {
  const now = new Date();
  let a = new Date(Date.UTC(now.getUTCFullYear(), created.getUTCMonth(), created.getUTCDate()));
  if (a < now) a = new Date(Date.UTC(now.getUTCFullYear() + 1, created.getUTCMonth(), created.getUTCDate()));
  return Math.ceil((a - now) / 864e5);
})();

// ---------- helpers ----------
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const fmt = (n) => n.toLocaleString("en-US");
const n1 = (v) => +(+v).toFixed(1);
const utc = (d, o) => new Date(d).toLocaleString("en-US", { timeZone: "UTC", ...o });
const initials = (name) => name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();

function wrap(text, maxChars, maxLines) {
  const lines = [];
  let line = "";
  for (const w of String(text || "").split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${w}` : w;
    if (next.length <= maxChars) line = next;
    else { if (line) lines.push(line); line = w; }
  }
  if (line) lines.push(line);
  if (lines.length <= maxLines) return lines;
  const kept = lines.slice(0, maxLines);
  const l = kept[maxLines - 1];
  kept[maxLines - 1] = (l.length > maxChars - 1 ? l.slice(0, maxChars - 1).replace(/\s+\S*$/, "") : l).replace(/[\s,.;:-]+$/, "") + "…";
  return kept;
}
const fit = (text, max) => (text.length > max ? text.slice(0, max - 1) + "…" : text);
function ago(iso) {
  if (!iso) return "";
  const d = Math.floor((Date.now() - new Date(iso)) / 864e5);
  if (d < 1) return "today";
  if (d < 2) return "yesterday";
  if (d < 30) return `${d}D ago`;
  const m = Math.floor(d / 30);
  return m < 12 ? `${m}mo ago` : `${Math.floor(m / 12)}y ago`;
}

const LANG = { JavaScript: "#F1E05A", TypeScript: "#3178C6", Python: "#3572A5", Elixir: "#6E4A7E", HTML: "#E34C26", CSS: "#563D7C", Go: "#00ADD8", Rust: "#DEA584", Java: "#B07219", Ruby: "#701516", Swift: "#F05138", Kotlin: "#A97BFF", Shell: "#89E051" };
const SYS0 = { red: "#FF3B30", orange: "#FF9500", yellow: "#FFCC00", green: "#34C759", teal: "#30D5C8", cyan: "#5AC8FA", blue: "#0A84FF", purple: "#AF52DE", pink: "#FF2D55", lime: "#C6F432" };

const THEMES = {
  light: {
    night: false, widget: "#FFFFFF", stroke: "#E5E5EA", text: "#000000", sub: "#8E8E93", label: "#6E6E73",
    track: "rgba(120,120,128,0.16)", button: "#F2F2F7", shadow: true,
    sky: ["#3A8DFF", "#79C3FF"], music: ["#7F5AF0", "#F25F8C"], head: ["#FFB36B", "#FF6A88"], blobs: ["#FFE08A", "#FF4F87", "#A98BFF"],
    face: "#FFFFFF", faceText: "#000000", bars: ["#0A84FF", "#FF9500"],
  },
  dark: {
    night: true, widget: "#1C1C1E", stroke: "#2C2C2E", text: "#FFFFFF", sub: "#8E8E93", label: "#A1A1A6",
    track: "rgba(120,120,128,0.32)", button: "#2C2C2E", shadow: false,
    sky: ["#0E1C3D", "#28508F"], music: ["#5B3CC4", "#C2416E"], head: ["#B85A34", "#9E2D55"], blobs: ["#E3A13F", "#D93673", "#6E54D6"],
    face: "#1C1C1E", faceText: "#FFFFFF", bars: ["#0A84FF", "#FF9F0A"],
  },
};
// Paper template: cut-paper cards on warm, grainy paper, serif type and muted inks.
THEMES.paper = {
  ...THEMES.light, paper: true, shadow: false,
  widget: "#FBF7EE", stroke: "rgba(30,26,22,.2)", text: "#1E1A16", sub: "#7B705F", label: "#7B705F",
  track: "rgba(30,26,22,.1)", button: "#F1EADB", face: "#FBF7EE", faceText: "#1E1A16", bars: ["#3B6EA5", "#C4472D"],
  paperShadow: "#E1D5BD", canvas: "#F2ECDF", radius: 14,
  font: `'Iowan Old Style', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif`,
  sys: { green: "#557F3D", lime: "#E2B13C", pink: "#B8433E", orange: "#B5532C", yellow: "#D9A43A", cyan: "#3B6EA5", blue: "#3B6EA5", purple: "#7A5A9E" },
  ringColors: ["#C4472D", "#D9A43A", "#3B6EA5"], ringsBg: "#FBF7EE", ringsText: "#1E1A16", ringsStroke: true,
  island: { bg: "#1E1A16", stroke: "rgba(242,236,223,.12)", text: "#F2ECDF", chip: "#2A2520", sep: "#3A332C" },
  musicBg: "#E9DCC1", musicText: "#1E1A16", musicSub: "rgba(30,26,22,.68)", musicTrack: "rgba(30,26,22,.16)", artBox: "#1E1A16", artCell: "#F2ECDF", sticker: "#C4472D",
  heat: ["#E9E1D0", "#CFD8AF", "#9DB574", "#6A8C45", "#3D5A26"],
};
// Glass template: frosted widgets over a wallpaper. Each widget shows a blurred copy of the wallpaper behind it.
THEMES["glass-light"] = {
  ...THEMES.light, glass: true, shadow: false,
  text: "#1D1D1F", sub: "rgba(29,29,31,.62)", label: "rgba(29,29,31,.78)", stroke: "rgba(255,255,255,.5)",
  track: "rgba(29,29,31,.12)", button: "rgba(255,255,255,.5)", face: "rgba(255,255,255,.55)", faceText: "#1D1D1F",
  glassFill: "rgba(255,255,255,.42)", tintAlpha: 0.55, rim: [0.95, 0.25, 0.12, 0.6],
  wall: { bg: ["#FFD9C2", "#D9C8FF", "#BFE3FF"], blobs: ["#FF8A6B", "#9C7BFF", "#5CC8FF", "#FFC85C"] },
};
THEMES["glass-dark"] = {
  ...THEMES.dark, glass: true, shadow: false,
  text: "#FFFFFF", sub: "rgba(255,255,255,.68)", label: "rgba(255,255,255,.82)", stroke: "rgba(255,255,255,.16)",
  track: "rgba(255,255,255,.16)", button: "rgba(255,255,255,.14)", face: "rgba(255,255,255,.08)", faceText: "#FFFFFF",
  glassFill: "rgba(22,22,34,.34)", tintAlpha: 0.42, rim: [0.6, 0.1, 0.05, 0.32],
  wall: { bg: ["#0A0F2C", "#26104A", "#3A0F2E"], blobs: ["#FF6A3D", "#C2418F", "#3D7BFF", "#7B61FF"] },
};

function wallpaper(t, id, WW, HH) {
  const { bg, blobs } = t.wall;
  return `<linearGradient id="${id("wbg")}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${bg[0]}"/><stop offset=".55" stop-color="${bg[1]}"/><stop offset="1" stop-color="${bg[2]}"/></linearGradient>
    <filter id="${id("wblur")}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="60"/></filter>
    <filter id="${id("fblur")}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="22" edgeMode="duplicate"/></filter>
    <filter id="${id("gblur")}" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="10"/></filter>
    <g id="${id("wall")}">
      <rect width="${WW}" height="${HH}" fill="url(#${id("wbg")})"/>
      <g filter="url(#${id("wblur")})">
        <circle cx="${n1(WW * 0.12)}" cy="${n1(HH * 0.1)}" r="220" fill="${blobs[0]}"/>
        <circle cx="${n1(WW * 0.92)}" cy="${n1(HH * 0.3)}" r="240" fill="${blobs[1]}"/>
        <circle cx="${n1(WW * 0.2)}" cy="${n1(HH * 0.72)}" r="260" fill="${blobs[2]}"/>
        <circle cx="${n1(WW * 0.85)}" cy="${n1(HH * 0.95)}" r="220" fill="${blobs[3]}"/>
      </g>
      <circle cx="${n1(WW * 0.78)}" cy="${n1(HH * 0.18)}" r="150" fill="${blobs[3]}" fill-opacity=".55"/>
      <circle cx="${n1(WW * 0.08)}" cy="${n1(HH * 0.46)}" r="190" fill="${blobs[1]}" fill-opacity=".45"/>
      <circle cx="${n1(WW * 0.62)}" cy="${n1(HH * 0.66)}" r="230" fill="${blobs[0]}" fill-opacity=".4"/>
      <rect x="${n1(WW * 0.3)}" y="${n1(HH * 0.82)}" width="520" height="120" rx="60" fill="${blobs[2]}" fill-opacity=".5" transform="rotate(-18 ${n1(WW * 0.5)} ${n1(HH * 0.88)})"/>
      <g fill="none" stroke="#fff" stroke-opacity=".28" stroke-width="2">${[90, 140, 190, 240].map((r) => `<circle cx="${n1(WW * 0.62)}" cy="${n1(HH * 0.66)}" r="${r}"/>`).join("")}</g>
    </g>
    <g id="${id("frost")}"><use href="#${id("wall")}" filter="url(#${id("fblur")})"/></g>
    <linearGradient id="${id("spec")}" x1="0" y1="0" x2=".6" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="${n1(t.rim[0] * 0.34)}"/><stop offset=".38" stop-color="#fff" stop-opacity="${n1(t.rim[1] * 0.25)}"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
    <linearGradient id="${id("rim")}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="${t.rim[0]}"/><stop offset=".42" stop-color="#fff" stop-opacity="${t.rim[1]}"/><stop offset=".72" stop-color="#fff" stop-opacity="${t.rim[2]}"/><stop offset="1" stop-color="#fff" stop-opacity="${t.rim[3]}"/></linearGradient>`;
}

// ---------- layout ----------
const W = 840, G = 16, COL = (W - 3 * G) / 4, R = 24, LBL = 26; // LBL = room for the widget name under each tile
const cx = (c) => c * (COL + G);
const span = (n) => n * COL + (n - 1) * G;
const ISLAND = 56, TOP = ISLAND + 20;
const SMALL = 150, WIDE = 176;
const rowY = [TOP, TOP + SMALL + LBL, TOP + 2 * (SMALL + LBL), TOP + 2 * (SMALL + LBL) + WIDE + LBL, TOP + 3 * (SMALL + LBL) + WIDE + LBL];
const H = rowY[4] + SMALL + LBL - 4;
const DOCK = 96, PROF = 260, HEAT = 214, CAREER = 170;

const FONT = `-apple-system, BlinkMacSystemFont, 'SF Pro Display', 'Segoe UI', 'Inter', Helvetica, Arial, sans-serif`;
const MONO = `ui-monospace, SFMono-Regular, 'SF Mono', Menlo, Consolas, monospace`;

// ---------- icons (drawn centred on 0,0) ----------
const ICON = {
  sun: (c) => `<circle r="5.5" fill="${c}"/>${Array.from({ length: 8 }, (_, i) => { const a = (i * Math.PI) / 4; return `<line x1="${n1(Math.cos(a) * 8)}" y1="${n1(Math.sin(a) * 8)}" x2="${n1(Math.cos(a) * 10.5)}" y2="${n1(Math.sin(a) * 10.5)}" stroke="${c}" stroke-width="1.8" stroke-linecap="round"/>`; }).join("")}`,
  moon: (c) => `<path d="M3 -8 A8.5 8.5 0 1 0 8 4 A6.5 6.5 0 1 1 3 -8Z" fill="${c}"/>`,
  cloud: (c) => `<path d="M-8 5 H7 A4.5 4.5 0 0 0 6 -4 A6 6 0 0 0 -5 -3 A4.2 4.2 0 0 0 -8 5Z" fill="${c}"/>`,
  partly: (c, cloud, night) => `<g transform="translate(-3 -3) scale(.8)">${night ? ICON.moon(c) : ICON.sun(c)}</g><g transform="translate(2 3)">${ICON.cloud(cloud)}</g>`,
  rain: (c, cloud) => `<g transform="translate(0 -3)">${ICON.cloud(cloud)}</g>${[-5, 0, 5].map((x) => `<line x1="${x}" y1="6" x2="${x - 2}" y2="11" stroke="${c}" stroke-width="1.8" stroke-linecap="round"/>`).join("")}`,
  globe: (c) => `<g fill="none" stroke="${c}" stroke-width="1.7"><circle r="8"/><ellipse rx="3.6" ry="8"/><line x1="-8" x2="8"/></g>`,
  code: (c) => `<path d="M-3.5 -5 L-8.5 0 L-3.5 5 M3.5 -5 L8.5 0 L3.5 5" fill="none" stroke="${c}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`,
  pin: (c) => `<path d="M0 8.5 C-5 3 -6.5 0 -6.5 -2.5 A6.5 6.5 0 0 1 6.5 -2.5 C6.5 0 5 3 0 8.5Z" fill="none" stroke="${c}" stroke-width="1.7"/><circle cy="-2.5" r="2.2" fill="${c}"/>`,
  case: (c) => `<g fill="none" stroke="${c}" stroke-width="1.7" stroke-linejoin="round"><rect x="-8" y="-4.5" width="16" height="12" rx="2.5"/><path d="M-3 -4.5 V-7 H3 V-4.5 M-8 1 H8"/></g>`,
  sparkle: (c) => `<path d="M0 -7 C1 -2 2 -1 7 0 C2 1 1 2 0 7 C-1 2 -2 1 -7 0 C-2 -1 -1 -2 0 -7Z" fill="${c}"/>`,
  commit: (c) => `<g stroke="${c}" stroke-width="2" fill="none" stroke-linecap="round"><line x1="-8" x2="-4"/><circle r="3.6"/><line x1="4" x2="8"/></g>`,
  bolt: (c) => `<path d="M1.5 -8 L-4.5 1 H0 L-1.5 8 L4.5 -1 H0 Z" fill="${c}"/>`,
  heart: (c) => `<path d="M0 6 C-7 0.5 -7 -5.5 -3.4 -5.5 C-1.6 -5.5 0 -3.8 0 -2.6 C0 -3.8 1.6 -5.5 3.4 -5.5 C7 -5.5 7 0.5 0 6Z" fill="${c}"/>`,
  insta: (c) => `<g fill="none" stroke="${c}" stroke-width="1.8"><rect x="-8" y="-8" width="16" height="16" rx="4.8"/><circle r="3.8"/></g><circle cx="4.6" cy="-4.6" r="1.1" fill="${c}"/>`,
  linkedin: (c) => `<text y="5.6" text-anchor="middle" font-size="16" font-weight="800" letter-spacing="-.4" fill="${c}">in</text>`,
  star: (c) => `<path d="M0 -7.5 L2.2 -2.4 L7.6 -2.2 L3.4 1.3 L4.8 6.8 L0 3.7 L-4.8 6.8 L-3.4 1.3 L-7.6 -2.2 L-2.2 -2.4 Z" fill="${c}"/>`,
};

// ---------- type: General Sans + Instrument Serif, drawn as outlines ----------
// Fonts are read from fonts-local/ (downloaded at build time, never committed). Every <text> in the
// finished image is converted to vector paths, so visitors see these two fonts on any device.
let FONTS = null;
async function loadFonts() {
  try {
    const opentype = (await import("opentype.js")).default;
    const L = async (f) => opentype.parse((await readFile(path.join(root, "fonts-local", f))).buffer);
    const sans = {};
    for (const [w, f] of [[300, "Light"], [400, "Regular"], [500, "Medium"], [600, "Semibold"], [700, "Bold"]]) {
      try { sans[w] = await L(`GeneralSans-${f}.otf`); } catch {}
    }
    if (!sans[400]) throw new Error("General Sans not found in fonts-local/");
    FONTS = { sans, serif: await L("InstrumentSerif-Regular.ttf"), serifItalic: await L("InstrumentSerif-Italic.ttf") };
  } catch (e) {
    console.warn("Custom fonts unavailable, using system fonts:", e.message);
  }
}
const pickFont = ({ family = "", weight = 400, italic = false }) => {
  const serif = /instrument serif/i.test(family) || (/serif/i.test(family) && !/sans-serif/i.test(family));
  if (serif) return italic ? FONTS.serifItalic : FONTS.serif;
  const ws = Object.keys(FONTS.sans).map(Number);
  const w = ws.reduce((a, b) => (Math.abs(b - weight) < Math.abs(a - weight) ? b : a));
  return FONTS.sans[w];
};
// Width of a string in px (real metrics when the fonts are loaded, a rough estimate otherwise).
const measureText = (text, size, { weight = 400, family = "", italic = false, spacing = 0 } = {}) => {
  if (!FONTS) return text.length * size * (weight >= 600 ? 0.62 : 0.56) + spacing * text.length;
  const f = pickFont({ family, weight, italic });
  return f.getAdvanceWidth(text, size, { kerning: true }) + spacing * text.length;
};
const unesc = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n)).replace(/&amp;/g, "&");
const parseAttrs = (s) => Object.fromEntries([...s.matchAll(/([\w:-]+)="([^"]*)"/g)].map((m) => [m[1], m[2]]));
const KEEP_ON_GROUP = ["class", "opacity", "transform", "filter", "clip-path", "mask"];
const KEEP_ON_PATH = ["fill", "fill-opacity", "stroke", "stroke-width", "stroke-opacity", "stroke-linejoin", "paint-order"];
function outlineTexts(svg) {
  if (!FONTS) return svg;
  return svg.replace(/<text\b([^>]*)>([\s\S]*?)<\/text>/g, (whole, attrStr, inner) => {
    if (inner.includes("<textPath")) return whole;
    const A = parseAttrs(attrStr);
    const styleFamily = (A.style || "").match(/font-family:([^;]+)/)?.[1] || "";
    const runs = [];
    inner.replace(/<tspan\b([^>]*)>([\s\S]*?)<\/tspan>|([^<]+)/g, (m, ta, tt, plain) => {
      runs.push(plain !== undefined ? { text: unesc(plain), a: {} } : { text: unesc(tt), a: parseAttrs(ta) });
      return m;
    });
    // SVG collapses runs of whitespace into one space and trims the ends; do the same.
    runs.forEach((r, i) => {
      r.text = r.text.replace(/\s+/g, " ");
      if (i > 0 && runs[i - 1].text.endsWith(" ") && r.text.startsWith(" ")) r.text = r.text.slice(1);
    });
    if (runs.length) { runs[0].text = runs[0].text.replace(/^ /, ""); runs[runs.length - 1].text = runs[runs.length - 1].text.replace(/ $/, ""); }
    const spec = (r) => {
      const a = { ...A, ...r.a };
      const size = parseFloat(a["font-size"] || "16");
      return {
        size,
        font: pickFont({ family: a["font-family"] || styleFamily, weight: parseInt(a["font-weight"] || "400", 10) || (a["font-weight"] === "bold" ? 700 : 400), italic: a["font-style"] === "italic" }),
        ls: parseFloat(a["letter-spacing"] || "0"),
        attrs: a,
      };
    };
    const specs = runs.map(spec);
    const glyphCount = runs.reduce((n, r) => n + [...r.text].length, 0);
    const natural = runs.reduce((w, r, i) => w + specs[i].font.getAdvanceWidth(r.text, specs[i].size, { kerning: true }) + specs[i].ls * [...r.text].length, 0);
    let extra = 0;
    if (A.textLength && glyphCount > 1) extra = (parseFloat(A.textLength) - natural) / (glyphCount - 1);
    const width = A.textLength ? parseFloat(A.textLength) : natural;
    const anchor = A["text-anchor"] || "start";
    let x = parseFloat(A.x || "0") - (anchor === "middle" ? width / 2 : anchor === "end" ? width : 0);
    const y = parseFloat(A.y || "0");
    const parts = [];
    let word = 0;
    runs.forEach((r, i) => {
      const { size, font, ls, attrs } = specs[i];
      const spacing = (ls + extra) / size;
      // split into runs the font can draw and odd symbols it can't (those stay as system text)
      let prev = null;
      for (const seg of r.text.match(/(\s+|[^\s]+)/g) || []) {
        for (const ch of [...seg]) {
          const ok = /\s/.test(ch) || font.charToGlyphIndex(ch) > 0;
          // kerning against the previous letter, so words keep their natural width
          if (ok && prev) x += (font.getKerningValue(font.charToGlyph(prev), font.charToGlyph(ch)) * size) / font.unitsPerEm;
          prev = ok ? ch : null;
          const adv = font.getAdvanceWidth(ch, size) + ls + extra;
          if (/\s/.test(ch)) word++;
          if (ok && !/\s/.test(ch)) parts.push({ ch, x, size, font, spacing, attrs, word, ok: true });
          else if (!ok) parts.push({ ch, x, size, attrs, ok: false });
          x += ok ? adv : size * 0.8 + ls + extra;
        }
      }
    });
    // Draw each run as one path, with kerning between neighbouring glyphs of the same style.
    let out = "", buf = null;
    const flush = () => {
      if (!buf) return;
      const p = buf.font.getPath(buf.text, buf.x, y, buf.size, { kerning: true, letterSpacing: buf.spacing });
      const keep = KEEP_ON_PATH.filter((k) => buf.attrs[k] !== undefined).map((k) => ` ${k}="${buf.attrs[k]}"`).join("");
      out += `<path d="${p.toPathData(2)}"${keep}/>`;
      buf = null;
    };
    for (const pt of parts) {
      if (!pt.ok) {
        flush();
        const keep = KEEP_ON_PATH.filter((k) => pt.attrs[k] !== undefined).map((k) => ` ${k}="${pt.attrs[k]}"`).join("");
        out += `<text x="${pt.x.toFixed(1)}" y="${y}" font-size="${pt.size}"${keep}>${pt.ch}</text>`;
        continue;
      }
      if (buf && buf.font === pt.font && buf.size === pt.size && buf.attrs === pt.attrs && buf.spacing === pt.spacing && buf.word === pt.word) {
        buf.text += pt.ch;
        buf.end = pt.x + pt.font.getAdvanceWidth(pt.ch, pt.size) + pt.spacing * pt.size;
      } else {
        flush();
        buf = { text: pt.ch, x: pt.x, end: pt.x + pt.font.getAdvanceWidth(pt.ch, pt.size) + pt.spacing * pt.size, size: pt.size, font: pt.font, spacing: pt.spacing, attrs: pt.attrs, word: pt.word };
      }
    }
    flush();
    const g = KEEP_ON_GROUP.filter((k) => A[k] !== undefined && !(k === "style")).map((k) => ` ${k}="${A[k]}"`).join("");
    return g ? `<g${g}>${out}</g>` : out;
  });
}

function layoutFor(name) {
  const y0 = TOP, y1 = y0 + SMALL + LBL;
  if (name === "alt") {
    // no widget labels in this layout, so rows are spaced like the columns
    const ac = y0 + PROF + G, a1 = ac + CAREER + G, a2 = a1 + HEAT + G, a3 = a2 + SMALL + G;
    return {
      H: a3 + SMALL, repoH: SMALL, musicW: W, noLabels: true,
      at: { profile: [0, y0], heatmap: [0, a1], career: [0, ac], total: [0, a2], peak: [cx(1), a2], streak: [cx(2), a2], location: [cx(3), a2], music: [0, a3] },
    };
  }
  return {
    H, repoH: SMALL,
    at: { contact: [0, rowY[0]], weather: [cx(2), rowY[0]], battery: [cx(2), rowY[1]], rings: [cx(3), rowY[1]], activity: [0, rowY[2]], music: [0, rowY[3]], stack: [cx(2), rowY[3]], clock: [cx(3), rowY[3]], repos: [0, rowY[4]], calendar: [cx(2), rowY[4]], peak: [cx(3), rowY[4]] },
  };
}

let LAST_PARTS = null;
function render(t, theme, layout = "main", { canvas = null, photoFx = null, omitParts = false, career = "timeline", locColor = null } = {}) {
  const SYS = { ...SYS0, ...(t.sys || {}) };
  const LAY = layoutFor(layout);
  const at = (k) => LAY.at[k] || [null, null];
  const id = (s) => `${theme}-${s}`;
  const out = [];
  const P = t.glass ? 28 : canvas ? 24 : 0;
  // Moving parts (heatmap squares, bars, rings, peak trace) in canvas coordinates, for the build-up video.
  // With omitParts they are left out of the image, so the video can animate them on top of the card.
  const PARTS = { heat: [], bars: [], rings: [], trace: null };
  LAST_PARTS = PARTS;
  const abs = (key, x, y) => { const [ax, ay] = at(key); return ax == null ? null : [n1(ax + P + x), n1(ay + P + y)]; };
  let gN = 0;
  const glass = (ax, ay, w, h, r, tint, alpha) => {
    const k = id(`gl${gN++}`);
    return `<rect y="7" width="${n1(w)}" height="${h}" rx="${r}" fill="#000" opacity="${t.night ? 0.35 : 0.14}" filter="url(#${id("gblur")})"/>
      <clipPath id="${k}"><rect width="${n1(w)}" height="${h}" rx="${r}"/></clipPath>
      <g clip-path="url(#${k})">
        <use href="#${id("frost")}" transform="translate(${n1(-(ax + P))} ${n1(-(ay + P))})"/>
        <rect width="${n1(w)}" height="${h}" fill="${t.glassFill}"/>
        ${tint ? `<rect width="${n1(w)}" height="${h}" fill="${tint}" fill-opacity="${alpha}"/>` : ""}
        <rect width="${n1(w)}" height="${h}" fill="url(#${id("spec")})"/>
      </g>
      <rect x=".6" y=".6" width="${n1(w - 1.2)}" height="${n1(h - 1.2)}" rx="${n1(r - 0.6)}" fill="none" stroke="url(#${id("rim")})" stroke-width="1.3"/>`;
  };
  const widget = (x, y, w, h, fill, body, name, { clip = false, stroke = true, tint = null } = {}) => {
    if (x == null) return;
    const cid = id(`w${out.length}`), RR = t.radius ?? R;
    out.push(`<g transform="translate(${n1(x)} ${n1(y)})">
      ${clip ? `<clipPath id="${cid}"><rect width="${n1(w)}" height="${h}" rx="${RR}"/></clipPath>` : ""}
      ${t.paper ? `<rect x="4" y="5" width="${n1(w)}" height="${h}" rx="${RR}" fill="${t.paperShadow}"/>` : ""}
      ${t.glass ? glass(x, y, w, h, R, tint, t.tintAlpha) : `<rect width="${n1(w)}" height="${h}" rx="${RR}" fill="${fill}"${t.shadow ? ` filter="url(#${id("sh")})"` : ""}${stroke || t.paper ? ` stroke="${t.stroke}" stroke-width="${t.paper ? 1 : 0.75}"` : ""}/>`}
      ${clip ? `<g clip-path="url(#${cid})">${body}</g>` : body}
      ${t.paper && clip ? `<rect x=".5" y=".5" width="${n1(w - 1)}" height="${h - 1}" rx="${RR}" fill="none" stroke="${t.stroke}"/>` : ""}
      ${name && !LAY.noLabels ? `<text x="${n1(w / 2)}" y="${h + 19}" text-anchor="middle" font-size="12.5" font-weight="500"${t.paper ? ' font-style="italic"' : ""} fill="${t.label}">${esc(name)}</text>` : ""}
    </g>`);
  };
  const ping = (x, y, r, c, delay = 0) => `<g transform="translate(${n1(x)} ${n1(y)})"><circle r="${r}" fill="${c}" class="ring" style="animation-delay:${delay}ms"/><circle r="${r}" fill="${c}" class="ring" style="animation-delay:${delay + 900}ms"/><circle r="${r}" fill="${c}"/></g>`;
  const avatarCircle = (x, y, r, ring) => data.avatar
    ? `<clipPath id="${id(`av${x}${y}`)}"><circle cx="${x}" cy="${y}" r="${r}"/></clipPath><g clip-path="url(#${id(`av${x}${y}`)})"><use href="#${id("avatar")}" transform="translate(${x - r} ${y - r}) scale(${+(r / 50).toFixed(4)})"/></g>${ring ? `<circle cx="${x}" cy="${y}" r="${r + 1.5}" fill="none" stroke="${ring}" stroke-width="3"/>` : ""}`
    : `<circle cx="${x}" cy="${y}" r="${r}" fill="#5E5CE6"/>${ring ? `<circle cx="${x}" cy="${y}" r="${r + 1.5}" fill="none" stroke="${ring}" stroke-width="3"/>` : ""}<text x="${x}" y="${y + r * 0.36}" font-size="${n1(r * 0.95)}" font-weight="600" text-anchor="middle" fill="#fff">${esc(initials(data.name))}</text>`;

  // About-card photo, optionally treated so it doesn't repeat the sidebar photo exactly.
  const aboutPhoto = (x, y, r) => {
    const ring = `<circle cx="${x}" cy="${y}" r="${r + 7}" fill="rgba(255,255,255,.92)"/>`;
    if (photoFx === "duotone") {
      return `<filter id="${id("duo")}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values=".33 .5 .17 0 0 .33 .5 .17 0 0 .33 .5 .17 0 0 0 0 0 1 0"/><feComponentTransfer><feFuncR type="table" tableValues=".17 1"/><feFuncG type="table" tableValues=".06 .72"/><feFuncB type="table" tableValues=".2 .55"/></feComponentTransfer></filter>
        ${ring}<g filter="url(#${id("duo")})">${avatarCircle(x, y, r, null)}</g>`;
    }
    if (photoFx === "mono") {
      return `<filter id="${id("mono")}" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="linear" slope="1.12" intercept="-.04"/><feFuncG type="linear" slope="1.12" intercept="-.04"/><feFuncB type="linear" slope="1.12" intercept="-.04"/></feComponentTransfer></filter>
        <filter id="${id("glow")}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="16"/></filter>
        <circle cx="${x}" cy="${y}" r="${r + 10}" fill="${t.blobs[0]}" opacity=".85" filter="url(#${id("glow")})" class="float"/>
        <circle cx="${x}" cy="${y}" r="${r + 7}" fill="none" stroke="${t.blobs[0]}" stroke-width="3"/>
        <g filter="url(#${id("mono")})">${avatarCircle(x, y, r, null)}</g>`;
    }
    if (["sticker", "toon", "duo-sticker", "mono-sticker"].includes(photoFx) && data.cutout) {
      const size = 262, ix = x - r - 34, iy = 2 * y - size + 8;
      const toon = `<filter id="${id("toon")}" color-interpolation-filters="sRGB" x="-5%" y="-5%" width="110%" height="110%">
          <feGaussianBlur in="SourceGraphic" stdDeviation="1.3" result="soft"/>
          <feColorMatrix in="soft" type="saturate" values="1.15" result="sat"/>
          <feComponentTransfer in="sat" result="post"><feFuncR type="discrete" tableValues=".08 .24 .4 .56 .7 .83 .95"/><feFuncG type="discrete" tableValues=".08 .24 .4 .56 .7 .83 .95"/><feFuncB type="discrete" tableValues=".08 .24 .4 .56 .7 .83 .95"/></feComponentTransfer>
          <feGaussianBlur in="SourceGraphic" stdDeviation="1.8" result="soft2"/><feColorMatrix in="soft2" type="matrix" values=".3 .59 .11 0 0 .3 .59 .11 0 0 .3 .59 .11 0 0 0 0 0 1 0" result="gray"/>
          <feConvolveMatrix in="gray" order="3" kernelMatrix="-1 -1 -1 -1 8 -1 -1 -1 -1" preserveAlpha="true" result="edge"/>
          <feColorMatrix in="edge" type="matrix" values="0 0 0 0 .12  0 0 0 0 .07  0 0 0 0 .1  4 4 4 0 -.55" result="ink"/>
          <feMerge result="drawn"><feMergeNode in="post"/><feMergeNode in="ink"/></feMerge>
          <feComposite in="drawn" in2="SourceAlpha" operator="in"/>
        </filter>`;
      const duo = `<filter id="${id("duo2")}" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values=".33 .5 .17 0 0 .33 .5 .17 0 0 .33 .5 .17 0 0 0 0 0 1 0"/><feComponentTransfer><feFuncR type="table" tableValues=".17 1"/><feFuncG type="table" tableValues=".06 .78"/><feFuncB type="table" tableValues=".2 .6"/></feComponentTransfer></filter>`;
      const sticker = `<filter id="${id("stk")}" x="-10%" y="-10%" width="120%" height="125%">
          <feMorphology in="SourceAlpha" operator="dilate" radius="5" result="d"/>
          <feFlood flood-color="#FFFFFF"/><feComposite in2="d" operator="in" result="outline"/>
          <feGaussianBlur in="d" stdDeviation="7" result="sb"/><feOffset in="sb" dx="2" dy="7" result="so"/>
          <feFlood flood-color="#2A0F2B" flood-opacity=".45"/><feComposite in2="so" operator="in" result="shadow"/>
          <feMerge><feMergeNode in="shadow"/><feMergeNode in="outline"/><feMergeNode in="SourceGraphic"/></feMerge>
        </filter>`;
      const mono = `<filter id="${id("mono2")}" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="linear" slope="1.1" intercept="-.03"/><feFuncG type="linear" slope="1.1" intercept="-.03"/><feFuncB type="linear" slope="1.1" intercept="-.03"/></feComponentTransfer></filter>`;
      const inner = photoFx === "toon" ? id("toon") : photoFx === "duo-sticker" ? id("duo2") : photoFx === "mono-sticker" ? id("mono2") : null;
      const img = `<image href="${data.cutout}" x="${ix}" y="${iy}" width="${size}" height="${size}"/>`;
      return `${photoFx === "toon" ? toon : ""}${photoFx === "duo-sticker" ? duo : ""}${photoFx === "mono-sticker" ? mono : ""}${sticker}<g filter="url(#${id("stk")})">${inner ? `<g filter="url(#${inner})">${img}</g>` : img}</g>`;
    }
    // Wide cutout portrait (head and full shoulders), grayscale, with a soft white glow. x is the photo's centre.
    if (photoFx === "mono-soft" && (data.cutoutWide || data.cutout)) {
      const src = data.cutoutWide || data.cutout, ar = data.cutoutWide ? data.cutoutWideAR : 1;
      const ih = 242, iw = n1(ih * ar), ix = x - iw / 2, iy = 2 * y - ih + 2;
      return `<filter id="${id("mono3")}" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncR type="linear" slope="1.1" intercept="-.03"/><feFuncG type="linear" slope="1.1" intercept="-.03"/><feFuncB type="linear" slope="1.1" intercept="-.03"/></feComponentTransfer></filter>
        <!-- glow on its own layer, lit by a soft band that sweeps left to right -->
        <filter id="${id("soft")}" x="-30%" y="-25%" width="160%" height="150%">
          <feGaussianBlur in="SourceAlpha" stdDeviation="14" result="b"/>
          <feFlood flood-color="#FFFFFF" flood-opacity=".62"/><feComposite in2="b" operator="in"/>
        </filter>
        <!-- a repeating, sine-shaped band that flows left to right without a seam: one period per cycle -->
        <linearGradient id="${id("sweep")}" gradientUnits="userSpaceOnUse" spreadMethod="repeat" x1="${n1(ix)}" y1="0" x2="${n1(ix + 200)}" y2="0">
          ${[0, .125, .25, .375, .5, .625, .75, .875, 1].map((o) => { const v = Math.round(0x55 + (0xff - 0x55) * (0.5 - 0.5 * Math.cos(2 * Math.PI * o))); const h = v.toString(16).padStart(2, "0"); return `<stop offset="${o}" stop-color="#${h}${h}${h}"/>`; }).join("")}
          <animateTransform attributeName="gradientTransform" type="translate" values="0 0;200 0" dur="3.2s" repeatCount="indefinite"/>
        </linearGradient>
        <mask id="${id("sweepm")}" maskUnits="userSpaceOnUse" x="${n1(ix - 60)}" y="${n1(iy - 60)}" width="${n1(iw + 120)}" height="${ih + 120}"><rect x="${n1(ix - 60)}" y="${n1(iy - 60)}" width="${n1(iw + 120)}" height="${ih + 120}" fill="url(#${id("sweep")})"/></mask>
        <defs><image id="${id("pimg")}" href="${src}" x="${n1(ix)}" y="${n1(iy)}" width="${iw}" height="${ih}"/></defs>
        <g mask="url(#${id("sweepm")})"><g filter="url(#${id("soft")})"><use href="#${id("pimg")}"/></g></g>
        <g filter="url(#${id("mono3")})"><use href="#${id("pimg")}"/></g>`;
    }
    if (photoFx === "halftone" && avatarPx) {
      const n = 40, step = (2 * r) / n;
      let dots = "";
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const dx = (i + 0.5) * step - r, dy = (j + 0.5) * step - r;
        if (dx * dx + dy * dy > (r - step / 2) ** 2) continue;
        const L = avatarPx((i + 0.5) / n, (j + 0.5) / n);
        const rad = step * 0.56 * Math.pow(L, 0.9);
        if (rad > 0.35) dots += `<circle cx="${n1(x + dx)}" cy="${n1(y + dy)}" r="${n1(rad)}"/>`;
      }
      return `${ring}<circle cx="${x}" cy="${y}" r="${r}" fill="#2A0F2B"/><g fill="#FFD3B0">${dots}</g>`;
    }
    return `${ring}${avatarCircle(x, y, r, null)}`;
  };

  // ===== Dynamic Island marquee =====
  {
    const isl = t.island || {};
    const ACCENT = t.accent || SYS.lime;
    const fill = (s) => s.replace("{contributions}", fmt(data.total)).replace("{streak}", streak).replace("{since}", created.getUTCFullYear());
    let items = (config.ticker || []).map(fill);
    const glyphs = [["sparkle", ACCENT, true], ["commit", SYS.orange], ["bolt", SYS.yellow], ["heart", SYS.pink], ["star", SYS.cyan, true]];
    const measure = (s, i) => (i % 2 ? measureText(s.toLowerCase(), 14, { weight: 500 }) : measureText(s.toUpperCase(), 15, { weight: 700, spacing: 1.2 }));
    let segs = [], L = 0;
    while (L < 1100) {
      items.forEach((s, i) => {
        const w = n1(measure(s, segs.length));
        segs.push({ s, x: L, w, alt: segs.length % 2 === 1, g: glyphs[segs.length % glyphs.length] });
        L += w + 44;
      });
    }
    L = n1(L);
    const seq = (off) => segs.map(({ s, x, w, alt, g }) => {
      const tx = n1(off + x);
      const gx = n1(off + x + w + 22);
      const glyph = g[2]
        ? `<g transform="translate(${gx} 28)"><g>${ICON[g[0]](g[1])}<animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="6s" repeatCount="indefinite"/></g></g>`
        : `<g transform="translate(${gx} 28)">${ICON[g[0]](g[1])}</g>`;
      return (alt
        ? `<text x="${tx}" y="33" textLength="${w}" lengthAdjust="spacing" font-size="14" font-weight="500" fill="${ACCENT}">${esc(s.toLowerCase())}</text>`
        : `<text x="${tx}" y="33.5" textLength="${w}" lengthAdjust="spacing" font-size="15" font-weight="700" letter-spacing="1.2" fill="${isl.text ?? "#FFFFFF"}">${esc(s.toUpperCase())}</text>`) + glyph;
    }).join("");
    const bars = [0, 1, 2, 3, 4].map((i) => `<rect class="eq" style="animation-delay:${i * 140}ms" x="${W - 62 + i * 7}" y="18" width="4" height="20" rx="2" fill="${ACCENT}"/>`).join("");
    out.push(`<g>
      <defs>
        <linearGradient id="${id("fade")}" x1="0" x2="1"><stop offset="0" stop-color="#000"/><stop offset=".06" stop-color="#fff"/><stop offset=".94" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient>
        <mask id="${id("fm")}" maskUnits="userSpaceOnUse" x="84" y="0" width="${W - 170}" height="${ISLAND}"><rect x="84" width="${W - 170}" height="${ISLAND}" fill="url(#${id("fade")})"/></mask>
      </defs>
      ${t.glass ? glass(0, 0, W, ISLAND, ISLAND / 2, "#000000", 0.62) : `<rect width="${W}" height="${ISLAND}" rx="${t.paper ? 12 : ISLAND / 2}" fill="${isl.bg ?? "#000"}"/>
      <rect x=".5" y=".5" width="${W - 1}" height="${ISLAND - 1}" rx="${t.paper ? 11.5 : ISLAND / 2}" fill="none" stroke="${isl.stroke ?? "rgba(255,255,255,.1)"}"/>`}
      <g transform="translate(16 16)"><rect x=".5" y=".5" width="57" height="23" rx="11.5" fill="${isl.chip ?? "#161616"}" stroke="${ACCENT}" stroke-opacity=".4"/>${ping(14, 12, 3.5, ACCENT)}<text x="24" y="16" textLength="27" lengthAdjust="spacingAndGlyphs" font-size="11" font-weight="800" fill="${ACCENT}">LIVE</text></g>
      <g mask="url(#${id("fm")})"><g class="ticker" style="--L:-${L}px;animation-duration:${Math.round(L / 42)}s">${seq(92)}${seq(92 + L)}</g></g>
      <rect x="${W - 74}" y="10" width="1" height="36" fill="${isl.sep ?? "#2C2C2E"}"/>
      <g transform="translate(0 0)">${bars}</g>
    </g>`);
  }

  // ===== Contact (2x2) =====
  {
    const w = span(2), h = SMALL * 2 + LBL;
    const btns = [
      ["globe", fit(config.website || "", 14)], ["code", "github"],
      ["pin", fit(data.location || "Earth", 14)], ["case", fit(config.company || "", 14)],
    ];
    const bw = (w - 48) / 4;
    const pillW = (config.status || "").length * 7 + 34;
    out.push("");
    widget(...at("contact"), w, h, t.widget, `
      <defs>
        <linearGradient id="${id("head")}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t.head[0]}"/><stop offset="1" stop-color="${t.head[1]}"/></linearGradient>
        <filter id="${id("blur")}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="22"/></filter>
        <clipPath id="${id("hc")}"><path d="M0 0 H${w} V100 C${n1(w * 0.72)} 132 ${n1(w * 0.3)} 92 0 122 Z"/></clipPath>
      </defs>
      ${t.glass ? "" : `<g clip-path="url(#${id("hc")})">
        <rect width="${w}" height="140" fill="url(#${id("head")})"/>
        <g filter="url(#${id("blur")})">
          <circle cx="70" cy="18" r="64" fill="${t.blobs[0]}" class="float" style="animation-delay:0ms"/>
          <circle cx="${w - 60}" cy="96" r="70" fill="${t.blobs[1]}" class="float" style="animation-delay:-3s"/>
          <circle cx="${w * 0.55}" cy="-6" r="52" fill="${t.blobs[2]}" class="float" style="animation-delay:-6s"/>
        </g>
      </g>`}
      <g transform="translate(18 18)"><rect width="${pillW}" height="26" rx="13" fill="rgba(0,0,0,.28)"/>${ping(14, 13, 3.8, SYS.green)}<text x="25" y="17.5" font-size="12" font-weight="600" fill="#fff">${esc(config.status || "")}</text></g>
      ${t.glass ? `<circle cx="${w / 2}" cy="118" r="55.5" fill="none" stroke="rgba(255,255,255,.85)" stroke-width="3"/>` : `<circle cx="${w / 2}" cy="118" r="58" fill="${t.widget}"/>`}
      ${avatarCircle(w / 2, 118, 52, null)}
      <text x="${w / 2}" y="204" text-anchor="middle" font-size="26" font-weight="700" letter-spacing="-.5" fill="${t.text}">${esc(data.name)}</text>
      <text x="${w / 2}" y="226" text-anchor="middle" font-size="14" fill="${t.sub}">${esc(config.tagline || "")}</text>
      ${btns.map(([ic, lb], i) => `<g transform="translate(${n1(24 + bw * i + bw / 2)} 266)"><circle r="21" fill="${t.button}"/><g>${ICON[ic](SYS.blue)}</g><text y="38" text-anchor="middle" font-size="11" fill="${t.sub}">${esc(lb)}</text></g>`).join("")}
    `, "Contact", { clip: true });
  }

  // ===== Weather: streak forecast (2x1) =====
  {
    const w = span(2), h = SMALL;
    const cond = (c) => (c === 0 ? "rain" : c < median ? "partly" : t.night ? "moon" : "sun");
    const recent = days.slice(-6);
    const colW = (w - 40) / 6;
    const glyph = (k) => k === "sun" ? ICON.sun(SYS.yellow) : k === "moon" ? ICON.moon("#F4F1C9") : k === "partly" ? ICON.partly(t.night ? "#F4F1C9" : SYS.yellow, "#FFFFFF", t.night) : ICON.rain(SYS.cyan, "#E8EEF7");
    const stars = t.night ? Array.from({ length: 18 }, (_, i) => `<circle cx="${n1(rand(i + 200) * w)}" cy="${n1(rand(i + 300) * 70)}" r="${n1(0.6 + rand(i + 400))}" fill="#fff" class="twinkle" style="animation-delay:${Math.round(rand(i + 500) * 3000)}ms"/>`).join("") : "";
    const clouds = t.night ? "" : `<g class="drift" opacity=".3"><g transform="translate(260 46) scale(2.4)">${ICON.cloud("#fff")}</g><g transform="translate(176 66) scale(1.3)">${ICON.cloud("#fff")}</g></g>`;
    widget(...at("weather"), w, h, "url(#" + id("sky") + ")", `
      <defs><linearGradient id="${id("sky")}" x1="0" y1="0" x2="0.4" y2="1"><stop offset="0" stop-color="${t.sky[0]}"/><stop offset="1" stop-color="${t.sky[1]}"/></linearGradient></defs>
      ${stars}${clouds}
      <text x="18" y="30" font-size="15" font-weight="600" fill="#fff">Commit City <tspan font-size="11">➤</tspan></text>
      <text x="16" y="74" font-size="44" font-weight="300" letter-spacing="-1.5" fill="#fff">${streak}°</text>
      <g transform="translate(${w - 30} 26)">${glyph(t.night ? "moon" : "sun")}</g>
      <text x="${w - 18}" y="56" text-anchor="end" font-size="12.5" font-weight="600" fill="#fff">${streak ? "Day streak" : "Fresh start"}</text>
      <text x="${w - 18}" y="72" text-anchor="end" font-size="12" fill="rgba(255,255,255,.8)">Longest · ${longest} days</text>
      <line x1="18" x2="${w - 18}" y1="84" y2="84" stroke="rgba(255,255,255,.22)"/>
      <rect x="${n1(20 + colW * 5 + 4)}" y="88" width="${n1(colW - 8)}" height="58" rx="12" fill="rgba(255,255,255,.16)"/>
      ${recent.map((d, i) => {
        const x = n1(20 + colW * i + colW / 2);
        const lb = i === recent.length - 1 ? "Now" : utc(d.date + "T12:00:00Z", { weekday: "short" });
        return `<g transform="translate(${x} 0)"><text y="102" text-anchor="middle" font-size="11.5" font-weight="600" fill="rgba(255,255,255,.88)">${lb}</text><g transform="translate(0 119) scale(1.12)">${glyph(cond(d.count))}</g><text y="141" text-anchor="middle" font-size="13" font-weight="600" fill="#fff">${d.count}</text></g>`;
      }).join("")}
    `, "Streak", { clip: true, stroke: false, tint: t.sky[0] });
  }

  // ===== Batteries: active days (1x1) =====
  {
    const ringsData = [["Year", activeDays / days.length, "laptop"], ["Week", active7 / 7, "cal"]];
    const r = 29, C = 2 * Math.PI * r;
    widget(...at("battery"), COL, SMALL, t.widget, ringsData.map(([lb, p], i) => {
      const x = n1(COL / 4 + (COL / 2) * i), pct = Math.round(p * 100);
      const col = pct >= 50 ? SYS.green : pct >= 20 ? SYS.yellow : SYS.red;
      return `<g transform="translate(${x} 62)">
        <circle r="${r}" fill="none" stroke="${t.track}" stroke-width="6"/>
        <circle r="${r}" fill="none" stroke="${col}" stroke-width="6" stroke-linecap="round" transform="rotate(-90)" class="draw" style="--c:${n1(C)};stroke-dasharray:${n1(C)};stroke-dashoffset:${n1(C * (1 - p))}"/>
        <text y="6" text-anchor="middle" font-size="16" font-weight="700" fill="${t.text}">${pct}%</text>
        <text y="${r + 26}" text-anchor="middle" font-size="12" font-weight="600" fill="${t.text}">${lb}</text>
        <text y="${r + 41}" text-anchor="middle" font-size="11" fill="${t.sub}">${i ? `${active7} of 7 days` : `${activeDays} of ${days.length}`}</text>
      </g>`;
    }).join(""), "Active days");
  }

  // ===== Activity rings (1x1) =====
  {
    const rings = [
      ["COMMITS", Math.min(1, commits30 / avg30), (t.ringColors || [])[0] || SYS.pink, `${commits30}/${avg30}`, 39],
      ["ACTIVE", active30 / 30, (t.ringColors || [])[1] || SYS.lime, `${active30}/30 D`, 28],
      ["STREAK", longest ? streak / longest : 0, (t.ringColors || [])[2] || SYS.cyan, `${streak} D`, 17],
    ];
    widget(...at("rings"), COL, SMALL, t.ringsBg || "#000000", `
      <g transform="translate(60 75)">${rings.map(([, p, c, , r], i) => {
        const C = 2 * Math.PI * r;
        const q = abs("rings", 60, 75); if (q) PARTS.rings.push({ cx: q[0], cy: q[1], r, color: c, p: Math.max(0.02, p), w: 7.5 });
        if (omitParts) return "";
        return `<circle r="${r}" fill="none" stroke="${c}" stroke-opacity=".2" stroke-width="7.5"/>
          <circle r="${r}" fill="none" stroke="${c}" stroke-width="7.5" stroke-linecap="round" transform="rotate(-90)" class="draw" style="--c:${n1(C)};stroke-dasharray:${n1(C)};stroke-dashoffset:${n1(C * (1 - Math.max(0.02, p)))};animation-delay:${i * 150}ms"/>`;
      }).join("")}</g>
      ${rings.map(([lb, , c, v], i) => `<text x="120" y="${45 + i * 37}" font-size="9.5" font-weight="700" letter-spacing=".8" fill="${c}">${lb}</text><text x="120" y="${61 + i * 37}" font-size="14" font-weight="700" fill="${t.ringsText || "#fff"}">${esc(v)}</text>`).join("")}
    `, "Last 30 days", { stroke: !!t.ringsStroke, tint: "#000000" });
  }

  // ===== Screen Time: weekly contributions, weekday vs weekend (4x1) =====
  {
    const w = W, h = WIDE;
    const weeks = data.weeks.map((wk) => ({
      wd: wk.filter((d) => d.weekday > 0 && d.weekday < 6).reduce((a, d) => a + d.count, 0),
      we: wk.filter((d) => d.weekday === 0 || d.weekday === 6).reduce((a, d) => a + d.count, 0),
      date: wk[0].date,
    }));
    const max = Math.max(...weeks.map((k) => k.wd + k.we), 1);
    const full = weeks.slice(0, -1);
    const avg = full.reduce((a, k) => a + k.wd + k.we, 0) / Math.max(1, full.length);
    const left = 236, right = w - 22, top = 50, base = 134;
    const best = weeks.reduce((a, k) => (k.wd + k.we > a.wd + a.we ? k : a));
    const weekendShare = Math.round((weeks.reduce((a, k) => a + k.we, 0) / Math.max(1, data.total)) * 100);
    const grid = [0.33, 0.66, 1].map((f) => `<line x1="${left}" x2="${right}" y1="${n1(base - (base - top) * f)}" y2="${n1(base - (base - top) * f)}" stroke="${t.track}"/>`).join("");
    const bw = (right - left) / weeks.length - 3;
    const sc = (v) => ((base - top) * v) / max;
    let bars = "", months = "", lastM = "";
    weeks.forEach((k, i) => {
      const x = left + i * (bw + 3);
      const h1 = sc(k.wd), h2 = sc(k.we);
      bars += `<g class="bar" style="animation-delay:${i * 12}ms"><rect x="${n1(x)}" y="${n1(base - h1)}" width="${n1(bw)}" height="${n1(Math.max(1.5, h1))}" rx="2" fill="${t.bars[0]}"/>${h2 > 0.5 ? `<rect x="${n1(x)}" y="${n1(base - h1 - h2 - 1)}" width="${n1(bw)}" height="${n1(h2)}" rx="2" fill="${t.bars[1]}"/>` : ""}</g>`;
      const m = k.date.slice(0, 7);
      if (m !== lastM) { if (lastM && i < weeks.length - 2) months += `<text x="${n1(x)}" y="${base + 18}" font-size="11" fill="${t.sub}">${utc(k.date + "T12:00:00Z", { month: "short" })}</text>`; lastM = m; }
    });
    const ay = n1(base - sc(avg));
    out.push("");
    widget(...at("activity"), w, h, t.widget, `
      <g transform="translate(22 34)"><rect x="-1" y="-11" width="14" height="14" rx="4" fill="${SYS.purple}"/><path d="M2.5 -8 H9.5 M2.5 0 H9.5 M3 -8 C3 -4 9 -4 9 0 M9 -8 C9 -4 3 -4 3 0" stroke="#fff" stroke-width="1.2" fill="none" transform="translate(0 0)"/></g>
      <text x="44" y="34" font-size="12" font-weight="600" fill="${t.sub}">Contributions · weekly</text>
      <text x="20" y="84" font-size="42" font-weight="700" letter-spacing="-1.5" fill="${t.text}">${fmt(data.total)}</text>
      <text x="22" y="106" font-size="12.5" fill="${t.sub}">≈ ${perDay.toFixed(1)} a day · ${Math.round(avg)} a week</text>
      <line x1="22" x2="206" y1="122" y2="122" stroke="${t.stroke}"/>
      <text x="22" y="141" font-size="11" fill="${t.sub}">Best week</text>
      <text x="22" y="159" font-size="15" font-weight="700" fill="${t.text}">${best.wd + best.we} <tspan font-size="11.5" font-weight="500" fill="${t.sub}">${utc(best.date + "T12:00:00Z", { month: "short", day: "numeric" })}</tspan></text>
      <text x="122" y="141" font-size="11" fill="${t.sub}">Weekends</text>
      <text x="122" y="159" font-size="15" font-weight="700" fill="${t.text}">${weekendShare}% <tspan font-size="11.5" font-weight="500" fill="${t.sub}">of total</tspan></text>
      <g transform="translate(${right - 178} 24)"><rect width="10" height="10" rx="3" fill="${t.bars[0]}"/><text x="15" y="9" font-size="11.5" fill="${t.sub}">Weekdays</text><rect x="92" width="10" height="10" rx="3" fill="${t.bars[1]}"/><text x="107" y="9" font-size="11.5" fill="${t.sub}">Weekends</text></g>
      ${grid}${bars}
      <line x1="${left}" x2="${right}" y1="${ay}" y2="${ay}" stroke="${SYS.green}" stroke-width="1.2" stroke-dasharray="4 4"/>
      <rect x="${left - 32}" y="${ay - 8}" width="28" height="16" rx="8" fill="${SYS.green}"/><text x="${left - 18}" y="${ay + 4}" text-anchor="middle" font-size="10" font-weight="700" fill="#fff">avg</text>
      ${months}
    `, "Activity", { clip: false });
  }

  // ===== Music: now shipping, album art = last 49 days (2x1) =====
  {
    const w = LAY.musicW || span(2), h = SMALL;
    const MT = t.musicText || "#fff", MS = t.musicSub || "rgba(255,255,255,.8)";
    const grid = days.slice(-49);
    const gmax = Math.max(...grid.map((d) => d.count), 1);
    const cell = 86 / 7;
    const art = grid.map((d, i) => `<rect class="pop" style="animation-delay:${i * 18}ms" x="${n1(12 + (i % 7) * cell)}" y="${n1(12 + Math.floor(i / 7) * cell)}" width="${n1(cell - 2.4)}" height="${n1(cell - 2.4)}" rx="2.5" fill="${t.artCell || "#fff"}" fill-opacity="${d.count ? n1(0.3 + 0.7 * Math.sqrt(d.count / gmax)) : 0.1}"/>`).join("");
    const tx = 178, tw = w - tx - 20;
    const vinyl = `<g transform="translate(112 75)"><g>
        <circle r="52" fill="#0B0B0D"/>${[47, 41, 35, 29].map((r) => `<circle r="${r}" fill="none" stroke="rgba(255,255,255,.07)"/>`).join("")}
        <path d="M-36 -36 A51 51 0 0 1 0 -51" fill="none" stroke="rgba(255,255,255,.16)" stroke-width="3" stroke-linecap="round"/>
        <circle r="17" fill="${t.sticker || t.music[1]}"/><circle cx="7" cy="-7" r="2.2" fill="rgba(255,255,255,.75)"/><circle r="2.6" fill="#0B0B0D"/>
        <animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="3.2s" repeatCount="indefinite"/></g></g>`;
    const title = fit(data.now.name, Math.floor(tw / 10.5));
    const desc = wrap(data.now.description, Math.floor(tw / 6.4), 1);
    widget(...at("music"), w, h, t.musicBg || "url(#" + id("mus") + ")", `
      <defs><linearGradient id="${id("mus")}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t.music[0]}"/><stop offset="1" stop-color="${t.music[1]}"/></linearGradient></defs>
      ${vinyl}
      <g transform="translate(20 20)"><rect width="110" height="110" rx="14" fill="${t.artBox || t.music[0]}" filter="url(#${id("sh2")})"/><rect width="110" height="110" rx="14" fill="rgba(0,0,0,.3)"/>${art}</g>
      <g transform="translate(${tx} 26)">${[0, 1, 2, 3].map((i) => `<rect class="eq" style="animation-delay:${i * 150}ms" x="${i * 4.5}" y="-9" width="3" height="11" rx="1.5" fill="${MT}"/>`).join("")}<text x="24" y="1" font-size="11" font-weight="700" letter-spacing="1" fill="${MS}">NOW SHIPPING</text></g>
      <text x="${tx}" y="56" font-size="18" font-weight="700" fill="${MT}">${esc(title)}</text>
      <text x="${tx}" y="75" font-size="12.5" fill="${MS}">${esc(desc[0] || data.name)}</text>
      <rect x="${tx}" y="92" width="${tw}" height="4" rx="2" fill="${t.musicTrack || "rgba(255,255,255,.3)"}"/>
      <rect x="${tx}" y="92" width="${n1(tw * 0.58)}" height="4" rx="2" fill="${MT}" class="grow-x"/>
      <text x="${tx}" y="111" font-size="11" fill="${MS}">${esc(ago(data.now.pushedAt))}</text>
      <text x="${tx + tw}" y="111" text-anchor="end" font-size="11" fill="${MS}">cover = last 49 days</text>
      <g transform="translate(${n1(tx + tw / 2)} 130)" fill="${MT}">
        <path d="M-38 0 L-29 -6 V6 Z M-40 -6 H-38 V6 H-40 Z"/>
        <rect x="-6" y="-7" width="4" height="14" rx="1"/><rect x="2" y="-7" width="4" height="14" rx="1"/>
        <path d="M38 0 L29 -6 V6 Z M40 -6 H38 V6 H40 Z"/>
      </g>
    `, "Now playing", { clip: true, stroke: !!t.paper, tint: t.music[0] });
  }

  // ===== Reminders: stack (1x1) =====
  {
    const stack = config.stack || [];
    const show = stack.slice(0, 4);
    widget(...at("stack"), COL, SMALL, t.widget, `
      <text x="18" y="32" font-size="15" font-weight="700" fill="${SYS.orange}">Stack</text>
      <text x="${COL - 18}" y="36" text-anchor="end" font-size="28" font-weight="700" fill="${SYS.orange}">${stack.length}</text>
      ${show.map((s, i) => { const c = [SYS.blue, SYS.green, SYS.purple, SYS.pink][i]; return `<g transform="translate(18 ${57 + i * 19.5})"><rect y="-10" width="16" height="16" rx="5" fill="${c}" fill-opacity=".16"/><circle cx="8" cy="-2" r="3.2" fill="${c}"/><text x="24" y="2" font-size="12.5" font-weight="500" fill="${t.text}">${esc(fit(s, 17))}</text></g>`; }).join("")}
      ${stack.length > 4 ? `<text x="42" y="${57 + 4 * 19.5 - 1}" font-size="11" fill="${t.sub}">+${stack.length - 4} more</text>` : ""}
    `, "Stack");
  }

  // ===== Clock (1x1) =====
  {
    const r = 58, ccx = COL / 2, ccy = SMALL / 2;
    const ticks = Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6; return `<text x="${n1(Math.sin(a) * (r - 13))}" y="${n1(-Math.cos(a) * (r - 13) + 4.5)}" text-anchor="middle" font-size="12" font-weight="600" fill="${t.faceText}">${i || 12}</text>`; }).join("");
    widget(...at("clock"), COL, SMALL, t.widget, `
      <g transform="translate(${ccx} ${ccy})">
        <circle r="${r}" fill="${t.face}" stroke="${t.stroke}" stroke-width="1.5"/>
        ${Array.from({ length: 60 }, (_, i) => i % 5 ? `<line y1="${-(r - 3)}" y2="${-(r - 6)}" stroke="${t.sub}" stroke-width="1" transform="rotate(${i * 6})"/>` : "").join("")}
        ${ticks}
        <text y="22" text-anchor="middle" font-size="10" font-weight="700" fill="${t.sub}">${esc(config.timezone || "UTC")}</text>
        <line y2="-27" stroke="${t.faceText}" stroke-width="4" stroke-linecap="round" transform="rotate(305)"/>
        <line y2="-40" stroke="${t.faceText}" stroke-width="3" stroke-linecap="round" transform="rotate(54)"/>
        <g><line y1="10" y2="-46" stroke="${SYS.orange}" stroke-width="1.5" stroke-linecap="round"/><circle r="3.5" fill="${SYS.orange}"/>
          <animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="60s" repeatCount="indefinite"/></g>
        <circle r="1.6" fill="${t.face}"/>
      </g>
    `, "Clock");
  }

  // ===== Stocks: featured repos (2x1, or 2x2 with descriptions) =====
  {
    const w = span(2), h = LAY.repoH, tall = h > SMALL;
    const pill = (r, top) => `<rect x="${w - 76}" y="${top}" width="58" height="22" rx="7" fill="${SYS.green}"/>
          <text x="${w - 47}" y="${top + 15.5}" text-anchor="middle" font-size="12.5" font-weight="700" fill="#fff">★ ${r.stars}</text>`;
    const meta = (r) => [r.language || "Code", r.pushedAt ? "pushed " + ago(r.pushedAt) : ""].filter(Boolean).join(" · ");
    const rows = tall
      ? data.repos.slice(0, 3).map((r, i) => {
        const rowH = (h - 52) / 3, base = 48 + i * rowH;
        const lc = LANG[r.language] || "#9A9A9A";
        const desc = wrap(r.description || "No description yet.", 56, 2);
        const contentH = 40 + desc.length * 16;
        const top = n1(base + Math.max(0, (rowH - 10 - contentH) / 2));
        const my = n1(top + 36 + desc.length * 16 + 1);
        return `${i ? `<line x1="18" x2="${w - 18}" y1="${n1(base - 8)}" y2="${n1(base - 8)}" stroke="${t.stroke}"/>` : ""}
          <text x="18" y="${n1(top + 16)}" font-size="15" font-weight="700" fill="${t.text}">${esc(fit(r.name, 30))}</text>
          ${desc.map((l, k) => `<text x="18" y="${n1(top + 36 + k * 16)}" font-size="12" fill="${t.sub}">${esc(l)}</text>`).join("")}
          <circle cx="22" cy="${n1(my - 4)}" r="3.5" fill="${lc}"/><text x="30" y="${my}" font-size="11" fill="${t.sub}">${esc(meta(r))}</text>
          ${pill(r, n1(top + 1))}`;
      }).join("")
      : data.repos.map((r, i) => {
        const top = 40 + i * 35;
        const lc = LANG[r.language] || "#9A9A9A";
        return `<text x="18" y="${top + 14}" font-size="14" font-weight="700" fill="${t.text}">${esc(fit(r.name, 30))}</text>
          <circle cx="22" cy="${top + 24.5}" r="3.5" fill="${lc}"/><text x="30" y="${top + 28.5}" font-size="11" fill="${t.sub}">${esc(meta(r))}</text>
          ${pill(r, top + 5)}`;
      }).join("");
    widget(...at("repos"), w, h, t.widget, `
      <text x="18" y="28" font-size="15" font-weight="700" fill="${t.text}">Repos</text>
      <text x="72" y="28" font-size="12.5" fill="${t.sub}">watchlist · ${data.publicRepos} public</text>
      ${rows}
    `, "Repos");
  }

  // ===== Profile (full width, alt layout) =====
  if (t.paper && LAY.at.profile) {
    const w = W, h = PROF, ink = t.text;
    const ph = 150, fw = ph + 16, fh = ph + 46, px = 52, py = (h - fh) / 2;
    const tx = px + fw + 52;
    const [first, ...rest] = String(data.name).trim().split(/\s+/);
    const lines = rest.length ? [first, rest.join(" ")] : [first];
    const fs = Math.min(84, Math.floor((w - tx - 190) / (Math.max(...lines.map((l) => l.length)) * 0.56)));
    const lh = Math.round(fs * 0.98), cap = fs * 0.7, gapL = 30;
    const labelY = Math.round(h / 2 - (gapL + cap + lh * (lines.length - 1) + fs * 0.2) / 2 + 6);
    const firstBase = labelY + gapL + cap;
    const tag = (config.tagline || "").toUpperCase();
    const since = created.getUTCFullYear(), scx = w - 112, scy = h / 2, sr = 66;
    const ruled = Array.from({ length: Math.floor(h / 26) }, (_, i) => `<line x1="0" x2="${w}" y1="${30 + i * 26}" y2="${30 + i * 26}" stroke="#3B6EA5" stroke-opacity=".12"/>`).join("");
    const photo = data.avatar
      ? `<clipPath id="${id("pol")}"><rect width="${ph}" height="${ph}"/></clipPath><g clip-path="url(#${id("pol")})"><use href="#${id("avatar")}" transform="scale(${ph / 100})"/></g>`
      : `<rect width="${ph}" height="${ph}" fill="#C9BBA0"/><text x="${ph / 2}" y="${ph / 2 + 22}" text-anchor="middle" font-size="64" font-weight="700" fill="#FBF7EE">${esc(initials(data.name))}</text>`;
    widget(...at("profile"), w, h, t.widget, `
      <defs><filter id="${id("polsh")}" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="2" dy="5" stdDeviation="5" flood-color="#3A2A10" flood-opacity=".22"/></filter>
        <path id="${id("stp")}" d="M${scx - sr + 14} ${scy} a${sr - 14} ${sr - 14} 0 1 1 ${2 * (sr - 14)} 0 a${sr - 14} ${sr - 14} 0 1 1 ${-2 * (sr - 14)} 0"/></defs>
      ${ruled}
      <line x1="34" x2="34" y1="0" y2="${h}" stroke="#C4472D" stroke-opacity=".35"/>
      <g transform="rotate(-4 ${px + fw / 2} ${py + fh / 2})">
        <rect x="${px}" y="${py}" width="${fw}" height="${fh}" fill="#FFFDF8" filter="url(#${id("polsh")})"/>
        <g transform="translate(${px + 8} ${py + 8})">${photo}</g>
        <text x="${px + fw / 2}" y="${py + fh - 13}" text-anchor="middle" font-size="14" font-style="italic" fill="${t.sub}">${esc(config.username ? "@" + config.username : "")}</text>
        <rect x="${px + fw / 2 - 38}" y="${py - 11}" width="76" height="22" fill="#EADFB4" fill-opacity=".8" transform="rotate(5 ${px + fw / 2} ${py})"/>
      </g>
      ${ping(tx + 5, labelY - 5, 4.5, SYS.green)}
      <text x="${tx + 20}" y="${labelY}" font-family="${MONO}" font-size="13" font-weight="600" letter-spacing="2.2" fill="${t.sub}">${esc(tag)}</text>
      ${lines.map((l, k) => `<text x="${tx - 3}" y="${n1(firstBase + k * lh)}" font-size="${fs}" font-weight="700" letter-spacing="${n1(-fs * 0.02)}" fill="${ink}">${esc(l)}</text>`).join("")}
      <g transform="rotate(-12 ${scx} ${scy})" fill="none" stroke="#C4472D" stroke-opacity=".8">
        <circle cx="${scx}" cy="${scy}" r="${sr}" stroke-width="2.5"/><circle cx="${scx}" cy="${scy}" r="${sr - 7}" stroke-width="1"/><circle cx="${scx}" cy="${scy}" r="${sr - 27}" stroke-width="1"/>
      </g>
      <g transform="rotate(-12 ${scx} ${scy})" fill="#C4472D" fill-opacity=".85">
        <g><text font-family="${MONO}" font-size="10.5" font-weight="700" letter-spacing="2.6"><textPath href="#${id("stp")}">GITHUB MEMBER · SHIPPING DAILY · </textPath></text>
          <animateTransform attributeName="transform" type="rotate" from="0 ${scx} ${scy}" to="360 ${scx} ${scy}" dur="40s" repeatCount="indefinite"/></g>
        <text x="${scx}" y="${scy - 6}" text-anchor="middle" font-family="${MONO}" font-size="9" font-weight="700" letter-spacing="2">SINCE</text>
        <text x="${scx}" y="${scy + 17}" text-anchor="middle" font-size="24" font-weight="700">${since}</text>
      </g>
    `, "About", { clip: true });
  } else {
    const w = W, h = PROF, ar = 92, acy = h / 2;
    const photoRight = photoFx === "mono-soft";
    const acx = photoRight ? w - 26 - (242 * (data.cutoutWideAR || 1)) / 2 : 34 + ar + 7;
    const tx = photoRight ? 78 : acx + ar + 46 + (["sticker", "toon", "duo-sticker", "mono-sticker"].includes(photoFx) ? 76 : 0);
    const ringX = photoRight ? acx : w - 40;
    const [first, ...rest] = String(data.name).trim().split(/\s+/);
    const lines = rest.length ? [first, rest.join(" ")] : [first];
    const longest = Math.max(...lines.map((l) => l.length));
    const bio = config.bio || "";
    const SERIF = `'Instrument Serif', 'Iowan Old Style', Georgia, serif`;
    const fs = 74, lh = Math.round(fs * 0.9), cap = fs * 0.7, gapL = 26, bioGap = bio ? 44 : 0;
    const labelY = Math.round(acy - (gapL + cap + lh * (lines.length - 1) + (bio ? bioGap : fs * 0.2)) / 2 + (bio ? 4 : 6));
    const firstBase = labelY + gapL + cap;
    const nameW = Math.max(...lines.map((l) => measureText(l, fs, { family: SERIF, italic: true }))) + 6;
    const nameTop = firstBase - cap, nameBot = firstBase + (lines.length - 1) * lh + fs * 0.25, nameH = nameBot - nameTop;
    const tag = (config.tagline || "").toUpperCase();
    widget(...at("profile"), w, h, t.widget, `
      <g fill="none" stroke="#fff" stroke-opacity=".1" stroke-width="1.5">${[80, 140, 200, 260].map((r) => `<circle cx="${ringX}" cy="${h / 2}" r="${r}"/>`).join("")}</g>
      ${aboutPhoto(acx, acy, ar)}
      ${ping(tx + 4, labelY - 4, 3.3, (t.accent || SYS.lime))}
      <text x="${tx + 15}" y="${labelY}" font-size="11" font-weight="500" letter-spacing="2.4" fill="rgba(255,255,255,.82)">${esc(tag)}</text>
      <!-- diagonal shimmer: eases in, zips across both lines, then rests -->
      <linearGradient id="${id("shine")}" gradientUnits="userSpaceOnUse" x1="${tx - 4}" y1="${n1(nameTop)}" x2="${n1(tx - 4 + nameW)}" y2="${n1(nameBot)}">
        <stop offset="0" stop-color="#FFFFFF"/><stop offset=".34" stop-color="#FFFFFF"/>
        <stop offset=".44" stop-color="${t.accentSoft || "#EFFFB8"}"/><stop offset=".5" stop-color="${(t.accent || SYS.lime)}"/><stop offset=".56" stop-color="${t.accentSoft || "#EFFFB8"}"/>
        <stop offset=".66" stop-color="#FFFFFF"/><stop offset="1" stop-color="#FFFFFF"/>
        <animateTransform attributeName="gradientTransform" type="translate" values="${n1(-nameW)} ${n1(-nameH)};${n1(nameW)} ${n1(nameH)};${n1(nameW)} ${n1(nameH)}" keyTimes="0;.3;1" calcMode="spline" keySplines=".6 0 .95 .55;0 0 1 1" dur="3.2s" repeatCount="indefinite"/>
      </linearGradient>
      ${lines.map((l, k) => `<text x="${tx - 4}" y="${n1(firstBase + k * lh)}" style="font-family:${SERIF}" font-style="italic" font-size="${fs}" fill="url(#${id("shine")})" stroke="url(#${id("shine")})" stroke-width="2.2" stroke-linejoin="round">${esc(l)}</text>`).join("")}
      ${bio ? `<text x="${tx - 1}" y="${n1(firstBase + (lines.length - 1) * lh + bioGap)}" font-size="16.5" fill="rgba(255,255,255,.88)">${esc(bio)}</text>` : ""}
    `, "About", { clip: true });
  }

  // ===== GitHub activity heatmap (full width, alt layout) =====
  {
    const w = W, h = HEAT;
    const left = 56, right = w - 20, top = 72;
    const nW = data.weeks.length, cell = (right - left) / nW, sz = n1(cell - 3);
    // GitHub's own contribution colors, so the grid matches your real graph.
    const pal = t.heat || (t.night ? ["#2A2C31", "#4D1B2C", "#8E2445", "#D12A5A", SYS.pink] : ["#EFF2F5", "#FFD3DD", "#FF9BB1", "#FF5C80", "#E0244D"]);
    const op = pal;
    const sq = (x, y, l, s = sz) => `<rect x="${n1(x)}" y="${n1(y)}" width="${s}" height="${s}" rx="${n1(s * 0.24)}" fill="${pal[l]}"/>`;
    let cells = "", months = "", lastM = "", todayXY = null;
    data.weeks.forEach((wk, wi) => {
      const x = left + wi * cell;
      wk.forEach((d) => { const q = abs("heatmap", x, top + d.weekday * cell); if (q) PARTS.heat.push({ x: q[0], y: q[1], s: sz, rx: n1(sz * 0.24), fill: pal[d.level], level: d.level, week: wi, day: d.weekday }); });
      if (!omitParts) cells += `<g class="fade" style="animation-delay:${wi * 16}ms">${wk.map((d) => sq(x, top + d.weekday * cell, d.level)).join("")}</g>`;
      const m = wk[0].date.slice(0, 7);
      if (m !== lastM) { if (lastM && wi < nW - 2) months += `<text x="${n1(x)}" y="${top - 10}" font-size="11.5" fill="${t.sub}">${utc(wk[0].date + "T12:00:00Z", { month: "short" })}</text>`; lastM = m; }
      if (wi === nW - 1) { const d = wk[wk.length - 1]; todayXY = [x + sz / 2, top + d.weekday * cell + sz / 2]; }
    });
    const byWd = Array(7).fill(0); days.forEach((d) => (byWd[d.weekday] += d.count));
    const busiest = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][byWd.indexOf(Math.max(...byWd))];
    const weekendShare = Math.round(((byWd[0] + byWd[6]) / Math.max(1, data.total)) * 100);
    const gb = n1(top + 7 * cell);
    const legend = `<g transform="translate(${right - 112} ${h - 30})"><text x="-8" y="10" text-anchor="end" font-size="11" fill="${t.sub}">Less</text>${op.map((_, l) => sq(l * 15, 0, l, 11)).join("")}<text x="80" y="10" font-size="11" fill="${t.sub}">More</text></g>`;
    widget(...at("heatmap"), w, h, t.widget, `
      <g transform="translate(29 31)">${ICON.commit(t.heat ? SYS.green : SYS.pink)}</g>
      <text x="46" y="36" font-size="16" font-weight="700" fill="${t.text}">GitHub activity</text>
      <text x="${right}" y="36" text-anchor="end" font-size="12.5" fill="${t.sub}"><tspan font-weight="700" fill="${t.text}">${activeDays}</tspan> active days · longest streak <tspan font-weight="700" fill="${t.text}">${longest} D</tspan></text>
      ${["Mon", "Wed", "Fri"].map((lb, i) => `<text x="${left - 10}" y="${n1(top + (1 + i * 2) * cell + sz - 1.5)}" text-anchor="end" font-size="10.5" fill="${t.sub}">${lb}</text>`).join("")}
      ${months}${cells}
      ${todayXY ? ping(todayXY[0], todayXY[1], 3.5, t.heat ? SYS.green : SYS.pink) : ""}
      ${legend}
    `, "GitHub activity");
  }

  // ===== Career timeline (full width, alt layout) =====
  if (LAY.at.career && (config.experience || []).length) {
    const w = W, h = CAREER, jobs = config.experience;
    const left = 44, colW = (w - 2 * left) / jobs.length, lineY = 92;
    const now = new Date();
    const [fy, fm] = jobs[0].from.split("-").map(Number);
    const years = Math.floor((now.getUTCFullYear() * 12 + now.getUTCMonth() + 1 - (fy * 12 + fm)) / 12);
    const yr = (d) => (d ? d.slice(0, 4) : "Now");
    const range = (j) => (yr(j.from) === yr(j.to) ? yr(j.from) : `${yr(j.from)} – ${yr(j.to)}`);
    const accent = t.accent || SYS.pink;
    const stops = jobs.map((j, i) => {
      const x = left + i * colW, cur = !j.to;
      return `<g class="fade" style="animation-delay:${200 + i * 140}ms">
        <text x="${n1(x - 6)}" y="${lineY - 18}" font-size="11.5" font-weight="500" letter-spacing=".4" fill="${cur ? accent : t.sub}">${esc(range(j))}</text>
        ${cur ? ping(x, lineY, 5, accent) : `<circle cx="${n1(x)}" cy="${lineY}" r="5" fill="${t.widget}" stroke="rgba(255,255,255,.55)" stroke-width="2"/>`}
        <text x="${n1(x - 6)}" y="${lineY + 34}" font-size="17" font-weight="600" fill="${t.text}">${esc(j.company)}</text>
        <text x="${n1(x - 6)}" y="${lineY + 54}" font-size="12.5" fill="${t.sub}">${esc(j.role)}</text>
      </g>`;
    }).join("");
    const lastX = left + (jobs.length - 1) * colW;
    const months = (j) => { const [a, b] = j.from.split("-").map(Number); const e = j.to ? j.to.split("-").map(Number) : [now.getUTCFullYear(), now.getUTCMonth() + 1]; return Math.max(1, e[0] * 12 + e[1] - (a * 12 + b)); };
    const dur = (m) => (m < 12 ? `${m} mo` : `${n1(Math.round((m / 12) * 2) / 2)} yrs`);
    const SERIF = `'Instrument Serif', 'Iowan Old Style', Georgia, serif`;
    const head = `<g transform="translate(29 31)">${ICON.case(accent)}</g>
      <text x="46" y="36" font-size="16" font-weight="700" fill="${t.text}">Experience</text>
      <text x="${w - 20}" y="36" text-anchor="end" font-size="12.5" fill="${t.sub}"><tspan font-weight="700" fill="${t.text}">${years}+ years</tspan>${config.experienceNote ? ` · ${esc(config.experienceNote)}` : ""}</text>`;
    let body;
    if (career === "bar") {
      // Storage-bar style: one track, each job sized by time spent (with a floor so short stints stay readable).
      const tx0 = 20, tw = w - 40, gap = 4, minW = 112, ty = 62, th = 46;
      const ms = jobs.map(months), total = ms.reduce((a, b) => a + b, 0);
      let ws = ms.map((m) => (m / total) * (tw - gap * (jobs.length - 1)));
      const short = ws.map((x) => x < minW), fixed = short.filter(Boolean).length * minW;
      const rest = ms.reduce((a, m, i) => a + (short[i] ? 0 : m), 0);
      ws = ms.map((m, i) => (short[i] ? minW : (m / rest) * (tw - gap * (jobs.length - 1) - fixed)));
      const fills = ["#2A2C31", "#34363C", "#5A1F33", accent];
      let x = tx0;
      body = jobs.map((j, i) => {
        const cur = !j.to, bw = ws[i], f = cur ? accent : fills[Math.min(i, fills.length - 2)];
        const g = `<g class="fade" style="animation-delay:${150 + i * 120}ms">
          <rect x="${n1(x)}" y="${ty}" width="${n1(bw)}" height="${th}" rx="${i === 0 || i === jobs.length - 1 ? 14 : 5}" fill="${f}"/>
          ${cur ? `<rect x="${n1(x)}" y="${ty}" width="${n1(bw)}" height="${th}" rx="14" fill="url(#${id("barSheen")})"/>` : ""}
          <text x="${n1(x + 14)}" y="${ty + 29}" font-size="15" font-weight="600" fill="#FFFFFF">${esc(j.company)}</text>
          <text x="${n1(x + 2)}" y="${ty + th + 24}" font-size="12.5" font-weight="600" fill="${cur ? accent : t.text}">${esc(range(j))}<tspan font-weight="400" fill="${t.sub}">  ·  ${dur(ms[i])}</tspan></text>
          <text x="${n1(x + 2)}" y="${ty + th + 43}" font-size="12" fill="${t.sub}">${esc(j.role)}</text>
        </g>`;
        x += bw + gap;
        return g;
      }).join("");
      body = `<linearGradient id="${id("barSheen")}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".28"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
        <animate attributeName="x1" values="-1;1" dur="3.2s" repeatCount="indefinite"/><animate attributeName="x2" values="0;2" dur="3.2s" repeatCount="indefinite"/></linearGradient>${head}${body}`;
    } else if (career === "git") {
      // Git graph: career as commits on main, a feature branch for the Gamezop promotion, HEAD on the current job.
      const y = 104, xs = jobs.map((_, i) => left + 10 + i * colW);
      const gi = jobs.findIndex((j) => /&|lead/i.test(j.role));
      const bx0 = gi >= 0 ? xs[gi] : 0, bx1 = gi >= 0 ? xs[gi] + colW * 0.5 : 0, by = y - 21;
      const pill = (x, yy, label, on) => { const pw = measureText(label, 12, { weight: 600 }) + 20; return `<rect x="${n1(x - 6)}" y="${yy - 15}" width="${n1(pw)}" height="22" rx="11" fill="${on ? accent : "none"}" stroke="${on ? accent : "rgba(255,255,255,.35)"}" stroke-width="1.5"/><text x="${n1(x + 4)}" y="${yy}" font-size="12" font-weight="600" fill="${on ? "#FFFFFF" : t.text}">${esc(label)}</text>`; };
      body = `${head}
        <line x1="${left - 14}" y1="${y}" x2="${n1(xs[xs.length - 1])}" y2="${y}" stroke="rgba(255,255,255,.22)" stroke-width="2.5"/>
        <line x1="${n1(xs[xs.length - 1])}" y1="${y}" x2="${w - 20}" y2="${y}" stroke="url(#${id("cTail")})" stroke-width="2.5" stroke-dasharray="2 6" stroke-linecap="round"/>
        ${gi >= 0 ? `<path d="M${n1(bx0)} ${y} C${n1(bx0 + 30)} ${y} ${n1(bx0 + 20)} ${by} ${n1(bx0 + 50)} ${by} H${n1(bx1)} C${n1(bx1 + 30)} ${by} ${n1(bx1 + 20)} ${y} ${n1(bx1 + 50)} ${y}" fill="none" stroke="${accent}" stroke-opacity=".7" stroke-width="2"/>
          <circle cx="${n1(bx1)}" cy="${by}" r="4.5" fill="${t.widget}" stroke="${accent}" stroke-width="2"/>
          ` : ""}
        ${jobs.map((j, i) => { const cur = !j.to, x = xs[i]; return `<g class="fade" style="animation-delay:${200 + i * 140}ms">
          ${cur ? ping(x, y, 6, accent) : `<circle cx="${n1(x)}" cy="${y}" r="6" fill="${t.widget}" stroke="#FFFFFF" stroke-opacity=".8" stroke-width="2.5"/>`}
          ${pill(x, 67, cur ? `HEAD · ${j.company}` : j.company, cur)}
          <text x="${n1(x - 6)}" y="${y + 30}" font-size="12.5" font-weight="600" fill="${cur ? accent : t.text}">${esc(range(j))}</text>
          <text x="${n1(x - 6)}" y="${y + 49}" font-size="12" fill="${t.sub}">${esc(j.role)}</text></g>`; }).join("")}`;
    } else if (career === "editorial") {
      // Editorial: a big serif "9 years" on the left, a quiet list of roles on the right.
      const lx = 40, rx = 330, rowH = 31, r0 = 44;
      body = `
        <text x="${lx}" y="36" font-size="11" font-weight="500" letter-spacing="2.4" fill="rgba(255,255,255,.7)">EXPERIENCE</text>
        <text x="${lx - 3}" y="101" style="font-family:${SERIF}" font-style="italic" font-size="68" fill="#FFFFFF" stroke="#FFFFFF" stroke-width="1.6" stroke-linejoin="round">${years}+ years</text>
        <text x="${lx}" y="138" font-size="14" fill="${t.sub}">building products, ${esc(config.experienceNote || "end to end")}</text>
        <line x1="${rx - 34}" y1="30" x2="${rx - 34}" y2="${h - 30}" stroke="rgba(255,255,255,.1)" stroke-width="1.5"/>
        <line x1="${rx - 2}" y1="${r0 - 4.5}" x2="${rx - 2}" y2="${r0 + (jobs.length - 1) * rowH - 4.5}" stroke="rgba(255,255,255,.2)" stroke-width="1.5"/>
        <line x1="${rx - 2}" y1="${r0 - 4.5}" x2="${rx - 2}" y2="${r0 + rowH * 0.6}" stroke="url(#${id("cDrop")})" stroke-width="1.5"/>
        <linearGradient id="${id("cDrop")}" gradientUnits="userSpaceOnUse" x1="0" y1="${r0 - 4.5}" x2="0" y2="${r0 + rowH * 0.6}"><stop offset="0" stop-color="${accent}"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></linearGradient>
        ${jobs.slice().reverse().map((j, k) => { const cur = !j.to, yy = r0 + k * rowH; return `<g class="fade" style="animation-delay:${200 + k * 120}ms">
          ${cur ? ping(rx - 2, yy - 4.5, 3.5, accent) : `<circle cx="${rx - 2}" cy="${yy - 4.5}" r="3.5" fill="${t.widget}" stroke="rgba(255,255,255,.5)" stroke-width="1.5"/>`}
          <text x="${rx + 14}" y="${yy}" font-size="15.5" font-weight="600" fill="${t.text}">${esc(j.company)}</text>
          ${j.badge ? `<text x="${n1(rx + 14 + measureText(j.company, 15.5, { weight: 600 }) + 4)}" y="${yy - 8}" font-size="9.5" font-weight="500" letter-spacing=".2" fill="${accent}">${esc(j.badge)}</text>` : ""}
          <text x="${rx + 178}" y="${yy}" font-size="13" fill="${t.sub}">${esc(j.role)}</text>
          <text x="${w - 30}" y="${yy}" text-anchor="end" font-size="13" font-weight="${cur ? 600 : 500}" fill="${cur ? accent : t.sub}">${esc(range(j))}</text></g>`; }).join("")}`;
    } else {
      body = `${head}
      <line x1="${left}" y1="${lineY}" x2="${n1(lastX)}" y2="${lineY}" stroke="rgba(255,255,255,.18)" stroke-width="2"/>
      <line x1="${n1(lastX)}" y1="${lineY}" x2="${w - 20}" y2="${lineY}" stroke="url(#${id("cTail")})" stroke-width="2"/>
      ${stops}`;
    }
    widget(...at("career"), w, h, t.widget, `
      <linearGradient id="${id("cTail")}" gradientUnits="userSpaceOnUse" x1="${n1(lastX)}" y1="0" x2="${w - 20}" y2="0"><stop offset="0" stop-color="${accent}"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></linearGradient>
      ${body}
    `, "Experience", { clip: true });
  }

  // ===== Contributions total (1x1, alt layout) =====
  {
    const recent = data.weeks.slice(-12).map((wk) => wk.reduce((a, d) => a + d.count, 0));
    const rmax = Math.max(...recent, 1), bw = (COL - 36) / recent.length;
    widget(...at("total"), COL, SMALL, t.widget, `
      <g transform="translate(25 26)">${ICON.commit(SYS.green)}</g>
      <text x="40" y="30" font-size="12.5" font-weight="700" fill="${SYS.green}">Contributions</text>
      <text x="16" y="84" font-size="46" font-weight="700" letter-spacing="-2" fill="${t.text}">${fmt(data.total)}</text>
      <text x="18" y="104" font-size="12" fill="${t.sub}">in the last year</text>
      ${recent.map((v, i) => { const bh = Math.max(2, (v / rmax) * 18); const q = abs("total", 18 + i * bw, 136 - bh); if (q) PARTS.bars.push({ x: q[0], y: q[1], w: n1(bw - 3), h: n1(bh), fill: SYS.green, opacity: i === recent.length - 1 ? 1 : 0.45 }); if (omitParts) return ""; return `<rect class="bar" style="animation-delay:${i * 40}ms" x="${n1(18 + i * bw)}" y="${n1(136 - bh)}" width="${n1(bw - 3)}" height="${n1(bh)}" rx="1.5" fill="${SYS.green}" fill-opacity="${i === recent.length - 1 ? 1 : 0.45}"/>`; }).join("")}
    `, "Contributions");
  }

  // ===== Dock (alt layout) =====
  if (LAY.at.dock) {
    const [dx, dy] = LAY.at.dock;
    const apps = [
      ["globe", "WEBSITE", config.website || "", ["#5AB0FF", "#0A6CFF"]],
      ["insta", "INSTAGRAM", config.instagram ? "@" + config.instagram : "", ["#FEDA75", "#D62976", "#962FBF"]],
      ["linkedin", "LINKEDIN", config.linkedin || "", ["#3A9BEA", "#0A66C2"]],
    ].filter(([, , v]) => v);
    const pad = 12, gap = 10, IC = 50;
    const need = apps.map(([, lb, val]) => 10 + IC + 14 + Math.max(lb.length * 8.3, val.length * 8.3) + 14);
    const extra = (W - 2 * pad - (apps.length - 1) * gap - need.reduce((a, b) => a + b, 0)) / apps.length;
    let x = pad;
    const chips = apps.map(([ic, lb, val, g], i) => {
      const eq = (W - 2 * pad - (apps.length - 1) * gap) / apps.length;
      const cw = need.every((n) => n <= eq) ? eq : need[i] + extra, cx0 = x; x += cw + gap;
      return `<g transform="translate(${n1(cx0)} ${pad})">
        <rect width="${n1(cw)}" height="${DOCK - 2 * pad}" rx="22" fill="${t.button}"/>
        <rect x=".5" y=".5" width="${n1(cw - 1)}" height="${DOCK - 2 * pad - 1}" rx="21.5" fill="none" stroke="url(#${id("chipRim")})"/>
        <g transform="translate(10 11)">
          <rect y="3" width="${IC}" height="${IC}" rx="13.5" fill="${g[g.length - 1]}" opacity=".35" filter="url(#${id("appSh")})"/>
          <rect width="${IC}" height="${IC}" rx="13.5" fill="url(#${id(`app${i}`)})"/>
          <path d="M0 13.5 A13.5 13.5 0 0 1 13.5 0 H${IC - 13.5} A13.5 13.5 0 0 1 ${IC} 13.5 V22 C${IC * 0.66} 30 ${IC * 0.33} 30 0 24 Z" fill="#fff" fill-opacity=".18"/>
          <g transform="translate(${IC / 2} ${IC / 2}) scale(1.3)">${ICON[ic]("#fff")}</g>
        </g>
        <text x="${IC + 24}" y="32" font-size="10.5" font-weight="700" letter-spacing="1.2" fill="${t.sub}">${lb}</text>
        <text x="${IC + 24}" y="52" font-size="14.5" font-weight="700" fill="${t.text}">${esc(fit(val, 26))}</text>
      </g>`;
    }).join("");
    widget(dx, dy, W, DOCK, t.widget, `
      <defs>${apps.map(([, , , g], i) => `<linearGradient id="${id(`app${i}`)}" x1="0" y1="1" x2="1" y2="0">${g.map((c, k) => `<stop offset="${n1(k / (g.length - 1))}" stop-color="${c}"/>`).join("")}</linearGradient>`).join("")}
        <linearGradient id="${id("chipRim")}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="${t.night ? 0.12 : 0.9}"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
        <filter id="${id("appSh")}" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="4"/></filter></defs>
      ${chips}
    `, null);
  }

  // ===== Calendar: joined GitHub (1x1) =====
  widget(...at("calendar"), COL, SMALL, t.widget, `
    <text x="18" y="30" font-size="12" font-weight="700" letter-spacing=".5" fill="${SYS.red}">${utc(data.createdAt, { weekday: "long" }).toUpperCase()}</text>
    <text x="16" y="84" font-size="54" font-weight="300" letter-spacing="-2" fill="${t.text}">${created.getUTCDate()}</text>
    <text x="${COL - 18}" y="30" text-anchor="end" font-size="11" fill="${t.sub}">next in ${nextAnniv}D</text>
    <rect x="18" y="100" width="3.5" height="32" rx="1.75" fill="${SYS.red}"/>
    <text x="28" y="113" font-size="12.5" font-weight="600" fill="${t.text}">Joined GitHub</text>
    <text x="28" y="129" font-size="11.5" fill="${t.sub}">${utc(data.createdAt, { month: "short", year: "numeric" })} · ${years} yrs ago</text>
  `, "Calendar");

  // ===== Health highlight: peak day (1x1) =====
  widget(...at("peak"), COL, SMALL, t.widget, `
    <g transform="translate(26 26)" class="beat">${ICON.heart(SYS.pink)}</g>
    <text x="40" y="30" font-size="13" font-weight="700" fill="${SYS.pink}">Peak day</text>
    <text x="16" y="88" font-size="50" font-weight="700" letter-spacing="-2" fill="${t.text}">${peak.count}</text>
    <text x="${n1(16 + measureText(String(peak.count), 50, { weight: 700, spacing: -2 }) + 10)}" y="88" font-size="13" font-weight="600" fill="${t.sub}">contribs</text>
    <text x="18" y="114" font-size="12" fill="${t.sub}">${utc(peak.date + "T12:00:00Z", { weekday: "long", month: "short", day: "numeric" })}</text>
    ${(() => {
      const pts = days.slice(-21).map((d, i, a) => [n1(18 + i * ((COL - 36) / 20)), n1(138 - (d.count / Math.max(...a.map((x) => x.count), 1)) * 12)]);
      const o = abs("peak", 0, 0); if (o) PARTS.trace = { points: pts.map(([x, y]) => [n1(x + o[0]), n1(y + o[1])]), color: SYS.pink, width: 1.6, baseline: n1(138 + o[1]) };
      return omitParts ? "" : `<polyline points="${pts.map((p) => p.join(",")).join(" ")}" fill="none" stroke="${SYS.pink}" stroke-width="1.6" stroke-linejoin="round" class="trace"/>`;
    })()}
  `, "Highlights");

  // ===== Streak (1x1, alt layout): plain, like Peak day =====
  if (LAY.at.streak) {
    const best = streak >= longest && streak > 0;
    widget(...at("streak"), COL, SMALL, t.widget, `
      <g transform="translate(26 26)">${ICON.bolt(SYS.orange)}</g>
      <text x="40" y="30" font-size="13" font-weight="700" fill="${SYS.orange}">Streak</text>
      <text x="16" y="88" font-size="50" font-weight="700" letter-spacing="-2" fill="${t.text}">${streak}</text>
      <text x="${n1(16 + measureText(String(streak), 50, { weight: 700, spacing: -2 }) + 10)}" y="88" font-size="13" font-weight="600" fill="${t.sub}">${streak === 1 ? "day" : "days"}</text>
      <text x="18" y="114" font-size="12" fill="${t.sub}">${streakStart ? `every day since ${utc(streakStart + "T12:00:00Z", { month: "short", day: "numeric" })}` : "starting fresh"}</text>
      <text x="18" y="134" font-size="12" fill="${best ? SYS.orange : t.sub}">${best ? "longest ever" : `longest ${longest} days`}</text>
    `, "Streak");
  }

  // ===== Based in (1x1, alt layout) =====
  if (LAY.at.location && config.location) {
    const SERIF = `'Instrument Serif', 'Iowan Old Style', Georgia, serif`;
    widget(...at("location"), COL, SMALL, t.widget, `
      <g transform="translate(26 26) scale(.8)"><g>${ICON.globe(locColor || "#BF5AF2")}<animateTransform attributeName="transform" type="rotate" values="0;10;0;-10;0" dur="6s" repeatCount="indefinite"/></g></g>
      <text x="40" y="30" font-size="13" font-weight="700" fill="${locColor || "#BF5AF2"}">Based in</text>
      <text x="15" y="86" style="font-family:${SERIF}" font-style="italic" font-size="44" fill="${t.text}" stroke="${t.text}" stroke-width=".6">${esc(config.location)}</text>
      ${config.locationNote ? `<text x="18" y="112" font-size="13.5" fill="rgba(255,255,255,.72)">${esc(config.locationNote)}</text>` : ""}
      ${config.locationDetail ? `<text x="18" y="132" font-size="11" fill="${t.sub}">${esc(config.locationDetail)}</text>` : ""}
    `, "Based in");
  }

  const style = `
    text{font-family:${t.font || FONT}}
    .ticker{animation:tick linear infinite}
    .eq{transform-box:fill-box;transform-origin:50% 100%;animation:eq .9s ease-in-out infinite alternate}
    .ring{transform-box:fill-box;transform-origin:center;animation:ring 1.8s cubic-bezier(.2,.6,.3,1) infinite}
    .draw{animation:draw 1.4s cubic-bezier(.3,.7,.2,1) backwards}
    .bar{transform-box:fill-box;transform-origin:50% 100%;animation:grow .8s cubic-bezier(.2,.8,.2,1) backwards}
    .pop{transform-box:fill-box;transform-origin:center;animation:pop .45s cubic-bezier(.3,1.6,.5,1) backwards}
    .grow-x{transform-box:fill-box;transform-origin:0 50%;animation:growx 1.4s cubic-bezier(.2,.8,.2,1) backwards}
    .twinkle{animation:twinkle 3s ease-in-out infinite}
    .drift{animation:drift 14s ease-in-out infinite alternate}
    .beat{animation:beat 1.2s ease-in-out infinite}
    .float{animation:float 9s ease-in-out infinite alternate}
    .trace{stroke-dasharray:400;animation:trace 1.6s ease-out backwards}
    .fade{animation:fade .6s ease-out backwards}
    .blink{animation:blink 1.1s steps(1) infinite}
    @keyframes tick{to{transform:translateX(var(--L))}}
    @keyframes eq{0%{transform:scaleY(.25)}100%{transform:scaleY(1)}}
    @keyframes ring{0%{transform:scale(1);opacity:.6}100%{transform:scale(4);opacity:0}}
    @keyframes draw{from{stroke-dashoffset:var(--c)}}
    @keyframes grow{from{transform:scaleY(0)}}
    @keyframes pop{from{transform:scale(0)}}
    @keyframes growx{from{transform:scaleX(0)}}
    @keyframes twinkle{50%{opacity:.15}}
    @keyframes float{0%{transform:translate(0,0)}50%{transform:translate(18px,10px)}100%{transform:translate(-14px,-6px)}}
    @keyframes drift{to{transform:translateX(-40px)}}
    @keyframes beat{0%,100%{transform:translate(26px,26px) scale(1)}15%{transform:translate(26px,26px) scale(1.25)}30%{transform:translate(26px,26px) scale(1)}}
    @keyframes fade{from{opacity:0}}
    @keyframes blink{50%{opacity:0}}
    @keyframes trace{from{stroke-dashoffset:400}to{stroke-dashoffset:0}}
    @media (prefers-reduced-motion: reduce){*{animation:none!important}}`;

  const WW = W + 2 * P, HH = LAY.H + 2 * P;
  const body = outlineTexts(out.filter(Boolean).join("\n"));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WW}" height="${HH}" viewBox="0 0 ${WW} ${HH}" role="img" aria-labelledby="t">
<title id="t">${esc(data.name)}: ${fmt(data.total)} contributions in the last year, ${streak}-day streak</title>
<defs>${data.avatar && body.includes(`#${id("avatar")}"`) ? `<image id="${id("avatar")}" href="${data.avatar}" width="100" height="100" preserveAspectRatio="xMidYMid slice"/>` : ""}<filter id="${id("sh")}" x="-10%" y="-10%" width="120%" height="135%"><feDropShadow dx="0" dy="3" stdDeviation="5" flood-color="#000" flood-opacity=".08"/></filter><filter id="${id("sh2")}" x="-20%" y="-20%" width="150%" height="150%"><feDropShadow dx="4" dy="4" stdDeviation="6" flood-color="#000" flood-opacity=".35"/></filter></defs>
${t.glass ? `<defs>${wallpaper(t, id, WW, HH)}<clipPath id="${id("canvas")}"><rect width="${WW}" height="${HH}" rx="36"/></clipPath></defs>` : ""}
<style>${style}</style>
${t.glass ? `<g clip-path="url(#${id("canvas")})"><use href="#${id("wall")}"/><g transform="translate(${P} ${P})">${body}</g></g>` : canvas ? `<rect width="${WW}" height="${HH}" rx="36" fill="${canvas}"/><g transform="translate(${P} ${P})">${body}</g>${t.paper ? `<filter id="${id("grain")}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .2  0 0 0 0 .15  0 0 0 0 .08  0 0 0 .55 -.2"/></filter><rect width="${WW}" height="${HH}" rx="36" filter="url(#${id("grain")})" opacity=".35"/>` : ""}` : body}
</svg>\n`;
}

await mkdir(path.join(root, "assets"), { recursive: true });
await loadFonts();
if (!FONTS && process.env.REQUIRE_FONTS) { console.error("Fonts missing; keeping the last published image."); process.exit(1); }
let avatarPx = null;
// Optional background-free portrait (assets/avatar-cutout.png) for the avatar-style About card.
try { data.cutout = "data:image/png;base64," + (await readFile(path.join(root, "assets", "avatar-cutout.png"))).toString("base64"); } catch {}
// Wider cutout with both shoulders, used by the photo-on-the-right About card.
try { const b = await readFile(path.join(root, "assets", "avatar-cutout-wide.png")); data.cutoutWide = "data:image/png;base64," + b.toString("base64"); data.cutoutWideAR = b.readUInt32BE(16) / b.readUInt32BE(20); } catch {}
const wantFx = !ONLY || ONLY.some((o) => o.startsWith("fx-"));
if (wantFx && data.avatar) {
  try {
    const [head, b64] = data.avatar.split(",");
    const buf = Buffer.from(b64, "base64");
    const img = head.includes("png") ? (await import("pngjs")).PNG.sync.read(buf) : (await import("jpeg-js")).default.decode(buf, { useTArray: true });
    avatarPx = (u, v) => {
      const x = Math.min(img.width - 1, Math.floor(u * img.width)), y = Math.min(img.height - 1, Math.floor(v * img.height));
      let sum = 0, k = 0;
      for (let yy = Math.max(0, y - 1); yy <= Math.min(img.height - 1, y + 1); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(img.width - 1, x + 1); xx++) {
        const o = (yy * img.width + xx) * 4; sum += (0.3 * img.data[o] + 0.59 * img.data[o + 1] + 0.11 * img.data[o + 2]) / 255; k++;
      }
      return sum / k;
    };
  } catch (e) { console.warn("halftone preview skipped:", e.message); }
}
const prefix = DEMO ? "widgets-demo" : "widgets";
const outputs = [
  ...Object.entries(THEMES).filter(([, theme]) => !theme.paper).map(([name, theme]) => [name, () => render(theme, name)]),
  // Alternate layout, solid style. The dark one carries its own background so it also reads well on GitHub's light theme.
  ...["light", "dark"].map((name) => [`alt-${name}`, () => render({ ...THEMES[name], accent: SYS0.pink, accentSoft: "#FFC2CF" }, name, "alt", { canvas: name === "dark" ? "#0D1117" : null, photoFx: "mono-soft", career: "editorial" })]),
  // Experience card style previews
  ...["bar", "git", "editorial"].map((c) => [`exp-${c}`, () => render({ ...THEMES.dark, accent: SYS0.pink, accentSoft: "#FFC2CF" }, "dark", "alt", { canvas: "#0D1117", photoFx: "mono-soft", career: c })]),
  ["paper", () => render(THEMES.paper, "paper", "alt", { canvas: THEMES.paper.canvas })],
  // The live design without its moving parts, plus their data, for the build-up video.
  ["video-base", () => render({ ...THEMES.dark, accent: SYS0.pink, accentSoft: "#FFC2CF" }, "dark", "alt", { canvas: "#0D1117", photoFx: "mono-sticker", omitParts: true })],
  // Photo-treatment previews for the About card
  ...["duotone", "halftone", "mono", "sticker", "toon", "duo-sticker"].map((fx) => [`fx-${fx}`, () => render(THEMES.dark, "dark", "alt", { canvas: "#0D1117", photoFx: fx })]),
];
for (const [name, build] of outputs) {
  if (ONLY && !ONLY.includes(name)) continue;
  await writeFile(path.join(root, "assets", `${prefix}-${name}.svg`), build());
  if (name === "video-base") await writeFile(path.join(root, "assets", "video-parts.json"), JSON.stringify(LAST_PARTS));
}
console.log(`${prefix} · ${fmt(data.total)} contributions · streak ${streak} (longest ${longest}) · ${activeDays}/${days.length} active days · peak ${peak.count}`);
