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
  return {
    name: config.name || u.name, login: config.username, location: config.location || u.location,
    createdAt: u.createdAt, publicRepos: u.repositories.totalCount,
    weeks: u.contributionsCollection.contributionCalendar.weeks.map((w) => w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount, weekday: d.weekday, level: LEVELS.indexOf(d.contributionLevel) }))),
    total: u.contributionsCollection.contributionCalendar.totalContributions,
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
  // Demo data has no levels; derive them like GitHub does, relative to the busiest day.
  const top = Math.max(...days.map((d) => d.count), 1);
  for (const d of days) if (!(d.level >= 0)) d.level = d.count ? Math.min(4, Math.ceil((d.count / top) * 4)) : 0;
}
let streak = 0;
for (let i = days.length - 1; i >= 0; i--) {
  if (days[i].count > 0) streak++;
  else if (i === days.length - 1) continue; // today isn't over yet
  else break;
}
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
const SYS = { red: "#FF3B30", orange: "#FF9500", yellow: "#FFCC00", green: "#34C759", teal: "#30D5C8", cyan: "#5AC8FA", blue: "#0A84FF", purple: "#AF52DE", pink: "#FF2D55", lime: "#C6F432" };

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
const DOCK = 96, PROF = 260, HEAT = 214;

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

function layoutFor(name) {
  const y0 = TOP, y1 = y0 + SMALL + LBL;
  if (name === "alt") {
    const a1 = y0 + PROF + LBL, a2 = a1 + HEAT + LBL, a3 = a2 + SMALL + LBL, dock = a3 + SMALL + LBL + 8;
    return {
      H: dock + DOCK + 4, repoH: SMALL, musicW: W,
      at: { profile: [0, y0], heatmap: [0, a1], total: [0, a2], rings: [cx(1), a2], peak: [cx(2), a2], stack: [cx(3), a2], music: [0, a3], dock: [0, dock] },
    };
  }
  return {
    H, repoH: SMALL,
    at: { contact: [0, rowY[0]], weather: [cx(2), rowY[0]], battery: [cx(2), rowY[1]], rings: [cx(3), rowY[1]], activity: [0, rowY[2]], music: [0, rowY[3]], stack: [cx(2), rowY[3]], clock: [cx(3), rowY[3]], repos: [0, rowY[4]], calendar: [cx(2), rowY[4]], peak: [cx(3), rowY[4]] },
  };
}

function render(t, theme, layout = "main", { canvas = null } = {}) {
  const LAY = layoutFor(layout);
  const at = (k) => LAY.at[k] || [null, null];
  const id = (s) => `${theme}-${s}`;
  const out = [];
  const P = t.glass ? 28 : canvas ? 24 : 0;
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
    const cid = id(`w${out.length}`);
    out.push(`<g transform="translate(${n1(x)} ${n1(y)})">
      ${clip ? `<clipPath id="${cid}"><rect width="${n1(w)}" height="${h}" rx="${R}"/></clipPath>` : ""}
      ${t.glass ? glass(x, y, w, h, R, tint, t.tintAlpha) : `<rect width="${n1(w)}" height="${h}" rx="${R}" fill="${fill}"${t.shadow ? ` filter="url(#${id("sh")})"` : ""}${stroke ? ` stroke="${t.stroke}" stroke-width="0.75"` : ""}/>`}
      ${clip ? `<g clip-path="url(#${cid})">${body}</g>` : body}
      ${name ? `<text x="${n1(w / 2)}" y="${h + 18}" text-anchor="middle" font-size="12" font-weight="500" fill="${t.label}">${esc(name)}</text>` : ""}
    </g>`);
  };
  const ping = (x, y, r, c, delay = 0) => `<g transform="translate(${n1(x)} ${n1(y)})"><circle r="${r}" fill="${c}" class="ring" style="animation-delay:${delay}ms"/><circle r="${r}" fill="${c}" class="ring" style="animation-delay:${delay + 900}ms"/><circle r="${r}" fill="${c}"/></g>`;
  const avatarCircle = (x, y, r, ring) => data.avatar
    ? `<clipPath id="${id(`av${x}${y}`)}"><circle cx="${x}" cy="${y}" r="${r}"/></clipPath><g clip-path="url(#${id(`av${x}${y}`)})"><use href="#${id("avatar")}" transform="translate(${x - r} ${y - r}) scale(${+(r / 50).toFixed(4)})"/></g>${ring ? `<circle cx="${x}" cy="${y}" r="${r + 1.5}" fill="none" stroke="${ring}" stroke-width="3"/>` : ""}`
    : `<circle cx="${x}" cy="${y}" r="${r}" fill="#5E5CE6"/>${ring ? `<circle cx="${x}" cy="${y}" r="${r + 1.5}" fill="none" stroke="${ring}" stroke-width="3"/>` : ""}<text x="${x}" y="${y + r * 0.36}" font-size="${n1(r * 0.95)}" font-weight="600" text-anchor="middle" fill="#fff">${esc(initials(data.name))}</text>`;

  // ===== Dynamic Island marquee =====
  {
    const fill = (s) => s.replace("{contributions}", fmt(data.total)).replace("{streak}", streak).replace("{since}", created.getUTCFullYear());
    let items = (config.ticker || []).map(fill);
    const glyphs = [["sparkle", SYS.lime, true], ["commit", SYS.orange], ["bolt", SYS.yellow], ["heart", SYS.pink], ["star", SYS.cyan, true]];
    const measure = (s, i) => (i % 2 ? s.length * 8.45 : s.length * 10.6 + s.length * 1.2);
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
        ? `<text x="${tx}" y="33" textLength="${w}" lengthAdjust="spacing" font-family="${MONO}" font-size="14" fill="${SYS.lime}">${esc(s.toLowerCase())}</text>`
        : `<text x="${tx}" y="33.5" textLength="${w}" lengthAdjust="spacing" font-size="15" font-weight="700" letter-spacing="1.2" fill="#FFFFFF">${esc(s.toUpperCase())}</text>`) + glyph;
    }).join("");
    const bars = [0, 1, 2, 3, 4].map((i) => `<rect class="eq" style="animation-delay:${i * 140}ms" x="${W - 62 + i * 7}" y="18" width="4" height="20" rx="2" fill="${SYS.lime}"/>`).join("");
    out.push(`<g>
      <defs>
        <linearGradient id="${id("fade")}" x1="0" x2="1"><stop offset="0" stop-color="#000"/><stop offset=".06" stop-color="#fff"/><stop offset=".94" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient>
        <mask id="${id("fm")}" maskUnits="userSpaceOnUse" x="84" y="0" width="${W - 170}" height="${ISLAND}"><rect x="84" width="${W - 170}" height="${ISLAND}" fill="url(#${id("fade")})"/></mask>
      </defs>
      ${t.glass ? glass(0, 0, W, ISLAND, ISLAND / 2, "#000000", 0.62) : `<rect width="${W}" height="${ISLAND}" rx="${ISLAND / 2}" fill="#000"/>
      <rect x=".5" y=".5" width="${W - 1}" height="${ISLAND - 1}" rx="${ISLAND / 2}" fill="none" stroke="rgba(255,255,255,.1)"/>`}
      <g transform="translate(16 16)"><rect x=".5" y=".5" width="57" height="23" rx="11.5" fill="#161616" stroke="rgba(198,244,50,.35)"/>${ping(14, 12, 3.5, SYS.lime)}<text x="24" y="16" textLength="27" lengthAdjust="spacingAndGlyphs" font-size="11" font-weight="800" fill="${SYS.lime}">LIVE</text></g>
      <g mask="url(#${id("fm")})"><g class="ticker" style="--L:-${L}px;animation-duration:${Math.round(L / 42)}s">${seq(92)}${seq(92 + L)}</g></g>
      <rect x="${W - 74}" y="10" width="1" height="36" fill="#2C2C2E"/>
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
      ["COMMITS", Math.min(1, commits30 / avg30), SYS.pink, `${commits30}/${avg30}`, 39],
      ["ACTIVE", active30 / 30, SYS.lime, `${active30}/30 D`, 28],
      ["STREAK", longest ? streak / longest : 0, SYS.cyan, `${streak} D`, 17],
    ];
    widget(...at("rings"), COL, SMALL, "#000000", `
      <g transform="translate(60 75)">${rings.map(([, p, c, , r], i) => {
        const C = 2 * Math.PI * r;
        return `<circle r="${r}" fill="none" stroke="${c}" stroke-opacity=".2" stroke-width="7.5"/>
          <circle r="${r}" fill="none" stroke="${c}" stroke-width="7.5" stroke-linecap="round" transform="rotate(-90)" class="draw" style="--c:${n1(C)};stroke-dasharray:${n1(C)};stroke-dashoffset:${n1(C * (1 - Math.max(0.02, p)))};animation-delay:${i * 150}ms"/>`;
      }).join("")}</g>
      ${rings.map(([lb, , c, v], i) => `<text x="120" y="${45 + i * 37}" font-size="9.5" font-weight="700" letter-spacing=".8" fill="${c}">${lb}</text><text x="120" y="${61 + i * 37}" font-size="14" font-weight="700" fill="#fff">${esc(v)}</text>`).join("")}
    `, "Last 30 days", { stroke: false, tint: "#000000" });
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
    const grid = days.slice(-49);
    const gmax = Math.max(...grid.map((d) => d.count), 1);
    const cell = 86 / 7;
    const art = grid.map((d, i) => `<rect class="pop" style="animation-delay:${i * 18}ms" x="${n1(12 + (i % 7) * cell)}" y="${n1(12 + Math.floor(i / 7) * cell)}" width="${n1(cell - 2.4)}" height="${n1(cell - 2.4)}" rx="2.5" fill="#fff" fill-opacity="${d.count ? n1(0.3 + 0.7 * Math.sqrt(d.count / gmax)) : 0.1}"/>`).join("");
    const tx = 178, tw = w - tx - 20;
    const vinyl = `<g transform="translate(112 75)"><g>
        <circle r="52" fill="#0B0B0D"/>${[47, 41, 35, 29].map((r) => `<circle r="${r}" fill="none" stroke="rgba(255,255,255,.07)"/>`).join("")}
        <path d="M-36 -36 A51 51 0 0 1 0 -51" fill="none" stroke="rgba(255,255,255,.16)" stroke-width="3" stroke-linecap="round"/>
        <circle r="17" fill="${t.music[1]}"/><circle cx="7" cy="-7" r="2.2" fill="rgba(255,255,255,.75)"/><circle r="2.6" fill="#0B0B0D"/>
        <animateTransform attributeName="transform" type="rotate" from="0" to="360" dur="3.2s" repeatCount="indefinite"/></g></g>`;
    const title = fit(data.now.name, Math.floor(tw / 10.5));
    const desc = wrap(data.now.description, Math.floor(tw / 6.4), 1);
    widget(...at("music"), w, h, "url(#" + id("mus") + ")", `
      <defs><linearGradient id="${id("mus")}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t.music[0]}"/><stop offset="1" stop-color="${t.music[1]}"/></linearGradient></defs>
      ${vinyl}
      <g transform="translate(20 20)"><rect width="110" height="110" rx="14" fill="${t.music[0]}" filter="url(#${id("sh2")})"/><rect width="110" height="110" rx="14" fill="rgba(0,0,0,.3)"/>${art}</g>
      <g transform="translate(${tx} 26)">${[0, 1, 2, 3].map((i) => `<rect class="eq" style="animation-delay:${i * 150}ms" x="${i * 4.5}" y="-9" width="3" height="11" rx="1.5" fill="#fff"/>`).join("")}<text x="24" y="1" font-size="11" font-weight="700" letter-spacing="1" fill="rgba(255,255,255,.85)">NOW SHIPPING</text></g>
      <text x="${tx}" y="56" font-size="18" font-weight="700" fill="#fff">${esc(title)}</text>
      <text x="${tx}" y="75" font-size="12.5" fill="rgba(255,255,255,.82)">${esc(desc[0] || data.name)}</text>
      <rect x="${tx}" y="92" width="${tw}" height="4" rx="2" fill="rgba(255,255,255,.3)"/>
      <rect x="${tx}" y="92" width="${n1(tw * 0.58)}" height="4" rx="2" fill="#fff" class="grow-x"/>
      <text x="${tx}" y="111" font-size="11" fill="rgba(255,255,255,.75)">${esc(ago(data.now.pushedAt))}</text>
      <text x="${tx + tw}" y="111" text-anchor="end" font-size="11" fill="rgba(255,255,255,.75)">cover = last 49 days</text>
      <g transform="translate(${n1(tx + tw / 2)} 130)" fill="#fff">
        <path d="M-38 0 L-29 -6 V6 Z M-40 -6 H-38 V6 H-40 Z"/>
        <rect x="-6" y="-7" width="4" height="14" rx="1"/><rect x="2" y="-7" width="4" height="14" rx="1"/>
        <path d="M38 0 L29 -6 V6 Z M40 -6 H38 V6 H40 Z"/>
      </g>
    `, "Now playing", { clip: true, stroke: false, tint: t.music[0] });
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
  {
    const w = W, h = PROF, ar = 92, acx = 34 + ar + 7, acy = h / 2;
    const tx = acx + ar + 46;
    const [first, ...rest] = String(data.name).trim().split(/\s+/);
    const lines = rest.length ? [first, rest.join(" ")] : [first];
    const longest = Math.max(...lines.map((l) => l.length));
    const fs = Math.min(84, Math.floor((w - tx - 40) / (longest * 0.6)));
    const lh = Math.round(fs * 0.98), cap = fs * 0.72, gapL = 28;
    const labelY = Math.round(acy - (gapL + cap + lh * (lines.length - 1) + fs * 0.2) / 2 + 6);
    const firstBase = labelY + gapL + cap;
    const tag = (config.tagline || "").toUpperCase(), tagW = n1(tag.length * 12.6);
    widget(...at("profile"), w, h, "url(#" + id("ph") + ")", `
      <defs>
        <linearGradient id="${id("ph")}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t.head[0]}"/><stop offset="1" stop-color="${t.head[1]}"/></linearGradient>
        <filter id="${id("pblur")}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="40"/></filter>
      </defs>
      <g filter="url(#${id("pblur")})">
        <circle cx="70" cy="20" r="120" fill="${t.blobs[0]}" class="float"/>
        <circle cx="${w - 90}" cy="${h - 20}" r="140" fill="${t.blobs[1]}" class="float" style="animation-delay:-3s"/>
        <circle cx="${n1(w * 0.55)}" cy="10" r="100" fill="${t.blobs[2]}" class="float" style="animation-delay:-6s"/>
      </g>
      <g fill="none" stroke="#fff" stroke-opacity=".1" stroke-width="1.5">${[80, 140, 200, 260].map((r) => `<circle cx="${w - 40}" cy="${h / 2}" r="${r}"/>`).join("")}</g>
      <circle cx="${acx}" cy="${acy}" r="${ar + 7}" fill="rgba(255,255,255,.92)"/>
      ${avatarCircle(acx, acy, ar, null)}
      ${ping(tx + 5, labelY - 5.5, 4.5, SYS.lime)}
      <text x="${tx + 20}" y="${labelY}" textLength="${tagW}" lengthAdjust="spacing" font-size="15" font-weight="700" letter-spacing="2.4" fill="rgba(255,255,255,.9)">${esc(tag)}</text>
      ${lines.map((l, k) => `<text x="${tx - 4}" y="${n1(firstBase + k * lh)}" font-size="${fs}" font-weight="800" letter-spacing="${n1(-fs * 0.035)}" fill="#fff">${esc(l)}</text>`).join("")}
    `, "About", { clip: true, stroke: false, tint: t.head[1] });
  }

  // ===== GitHub activity heatmap (full width, alt layout) =====
  {
    const w = W, h = HEAT;
    const left = 56, right = w - 20, top = 78;
    const nW = data.weeks.length, cell = (right - left) / nW, sz = n1(cell - 3);
    // GitHub's own contribution colors, so the grid matches your real graph.
    const pal = t.night ? ["#2A2C31", "#033A16", "#196C2E", "#2EA043", "#56D364"] : ["#EFF2F5", "#ACEEBB", "#4AC26B", "#2DA44E", "#116329"];
    const op = pal;
    const sq = (x, y, l, s = sz) => `<rect x="${n1(x)}" y="${n1(y)}" width="${s}" height="${s}" rx="${n1(s * 0.24)}" fill="${pal[l]}"/>`;
    let cells = "", months = "", lastM = "", todayXY = null;
    data.weeks.forEach((wk, wi) => {
      const x = left + wi * cell;
      cells += `<g class="fade" style="animation-delay:${wi * 16}ms">${wk.map((d) => sq(x, top + d.weekday * cell, d.level)).join("")}</g>`;
      const m = wk[0].date.slice(0, 7);
      if (m !== lastM) { if (lastM && wi < nW - 2) months += `<text x="${n1(x)}" y="${top - 10}" font-size="11.5" fill="${t.sub}">${utc(wk[0].date + "T12:00:00Z", { month: "short" })}</text>`; lastM = m; }
      if (wi === nW - 1) { const d = wk[wk.length - 1]; todayXY = [x + sz / 2, top + d.weekday * cell + sz / 2]; }
    });
    const byWd = Array(7).fill(0); days.forEach((d) => (byWd[d.weekday] += d.count));
    const busiest = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"][byWd.indexOf(Math.max(...byWd))];
    const weekendShare = Math.round(((byWd[0] + byWd[6]) / Math.max(1, data.total)) * 100);
    const gb = n1(top + 7 * cell);
    const legend = `<g transform="translate(${right - 112} ${n1(gb + 14)})"><text x="-8" y="10" text-anchor="end" font-size="11" fill="${t.sub}">Less</text>${op.map((_, l) => sq(l * 15, 0, l, 11)).join("")}<text x="80" y="10" font-size="11" fill="${t.sub}">More</text></g>`;
    widget(...at("heatmap"), w, h, t.widget, `
      <g transform="translate(29 31)">${ICON.commit(SYS.green)}</g>
      <text x="46" y="36" font-size="16" font-weight="700" fill="${t.text}">GitHub activity</text>
      <text x="${right}" y="36" text-anchor="end" font-size="12.5" fill="${t.sub}"><tspan font-weight="700" fill="${t.text}">${activeDays}</tspan> active days · longest streak <tspan font-weight="700" fill="${t.text}">${longest} D</tspan></text>
      ${["Mon", "Wed", "Fri"].map((lb, i) => `<text x="${left - 10}" y="${n1(top + (1 + i * 2) * cell + sz - 1.5)}" text-anchor="end" font-size="10.5" fill="${t.sub}">${lb}</text>`).join("")}
      ${months}${cells}
      ${todayXY ? ping(todayXY[0], todayXY[1], 3.5, SYS.green) : ""}
      <text x="${left}" y="${n1(gb + 24)}" font-size="11.5" fill="${t.sub}">Busiest day <tspan font-weight="700" fill="${t.text}">${busiest}</tspan>  ·  Weekends <tspan font-weight="700" fill="${t.text}">${weekendShare}%</tspan></text>
      ${legend}
    `, "GitHub activity");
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
      ${recent.map((v, i) => { const bh = Math.max(2, (v / rmax) * 18); return `<rect class="bar" style="animation-delay:${i * 40}ms" x="${n1(18 + i * bw)}" y="${n1(136 - bh)}" width="${n1(bw - 3)}" height="${n1(bh)}" rx="1.5" fill="${SYS.green}" fill-opacity="${i === recent.length - 1 ? 1 : 0.45}"/>`; }).join("")}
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
    <text x="${24 + String(peak.count).length * 29}" y="88" font-size="13" font-weight="600" fill="${t.sub}">contribs</text>
    <text x="18" y="114" font-size="12" fill="${t.sub}">${utc(peak.date + "T12:00:00Z", { weekday: "long", month: "short", day: "numeric" })}</text>
    <polyline points="${days.slice(-21).map((d, i, a) => `${n1(18 + i * ((COL - 36) / 20))},${n1(138 - (d.count / Math.max(...a.map((x) => x.count), 1)) * 12)}`).join(" ")}" fill="none" stroke="${SYS.pink}" stroke-width="1.6" stroke-linejoin="round" class="trace"/>
  `, "Highlights");

  const style = `
    text{font-family:${FONT}}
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
  const body = out.filter(Boolean).join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WW}" height="${HH}" viewBox="0 0 ${WW} ${HH}" role="img" aria-labelledby="t">
<title id="t">${esc(data.name)}: ${fmt(data.total)} contributions in the last year, ${streak}-day streak</title>
<defs>${data.avatar ? `<image id="${id("avatar")}" href="${data.avatar}" width="100" height="100" preserveAspectRatio="xMidYMid slice"/>` : ""}<filter id="${id("sh")}" x="-10%" y="-10%" width="120%" height="135%"><feDropShadow dx="0" dy="3" stdDeviation="5" flood-color="#000" flood-opacity=".08"/></filter><filter id="${id("sh2")}" x="-20%" y="-20%" width="150%" height="150%"><feDropShadow dx="4" dy="4" stdDeviation="6" flood-color="#000" flood-opacity=".35"/></filter></defs>
${t.glass ? `<defs>${wallpaper(t, id, WW, HH)}<clipPath id="${id("canvas")}"><rect width="${WW}" height="${HH}" rx="36"/></clipPath></defs>` : ""}
<style>${style}</style>
${t.glass ? `<g clip-path="url(#${id("canvas")})"><use href="#${id("wall")}"/><g transform="translate(${P} ${P})">${body}</g></g>` : canvas ? `<rect width="${WW}" height="${HH}" rx="36" fill="${canvas}"/><g transform="translate(${P} ${P})">${body}</g>` : body}
</svg>\n`;
}

await mkdir(path.join(root, "assets"), { recursive: true });
const prefix = DEMO ? "widgets-demo" : "widgets";
const outputs = [
  ...Object.entries(THEMES).map(([name, theme]) => [name, () => render(theme, name)]),
  // Alternate layout, solid style. The dark one carries its own background so it also reads well on GitHub's light theme.
  ...["light", "dark"].map((name) => [`alt-${name}`, () => render(THEMES[name], name, "alt", { canvas: name === "dark" ? "#0D1117" : null })]),
];
for (const [name, build] of outputs) {
  if (ONLY && !ONLY.includes(name)) continue;
  await writeFile(path.join(root, "assets", `${prefix}-${name}.svg`), build());
}
console.log(`${prefix} · ${fmt(data.total)} contributions · streak ${streak} (longest ${longest}) · ${activeDays}/${days.length} active days · peak ${peak.count}`);
