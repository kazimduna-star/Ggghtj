import express from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { Readable } from 'stream';
import { GoogleGenAI, Type } from '@google/genai';

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: false }));

function isAllowedCorsOrigin(origin?: string): boolean {
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1') {
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    }
    return (
      parsed.protocol === 'https:' &&
      (host.endsWith('.github.io') || host.endsWith('.pages.dev'))
    );
  } catch {
    return false;
  }
}

app.use((req, res, next) => {
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
  if (isAllowedCorsOrigin(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With');
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
});

// ============================================================================
// Accounts (Username + Password + 7-Digit ID), VIP Subscriptions & Persistent Store
// ============================================================================
const VIP_STORE_DIR = path.resolve(process.cwd(), '.data');
const VIP_STORE_FILE = path.join(VIP_STORE_DIR, 'vip-store.json');
const SESSION_SECRET_FILE = path.join(VIP_STORE_DIR, '.session-secret');

function loadOrCreateSessionSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  if (envSecret) return envSecret;
  try {
    if (fs.existsSync(SESSION_SECRET_FILE)) {
      const saved = fs.readFileSync(SESSION_SECRET_FILE, 'utf8').trim();
      if (saved.length >= 32) return saved;
    }
    fs.mkdirSync(VIP_STORE_DIR, { recursive: true });
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SESSION_SECRET_FILE, generated, { encoding: 'utf8', mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const SESSION_SECRET = loadOrCreateSessionSecret();
const SESSION_COOKIE_NAME = 'mb_session';

const DEFAULT_ADMIN_SALT = 'e22a69c1dbf17cff3d554a67457e8b90';
const DEFAULT_ADMIN_HASH =
  '7c61f07e4cf38dd41485a7ad0c259d2ae53c9963435f8d6a415e233daa35b7c892d2b3a90394fa84d639465c7a7829a69371317c3eb37f1bd2794434e7a39d12';

type VipPlanId = '30days' | 'admin' | 'trial7';

const VIP_PLANS: Record<VipPlanId, { days: number; starsPrice: number; label: string }> = {
  '30days': { days: 30, starsPrice: 300, label: '30 дней VIP (300 звёзд)' },
  admin: { days: 30, starsPrice: 0, label: 'VIP (Выдано админом)' },
  trial7: { days: 7, starsPrice: 0, label: '7 дней VIP' },
};

interface VipSubscriptionRecord {
  plan: VipPlanId;
  activatedAt: string;
  expiresAt: string;
}

interface WatchStatsRecord {
  totalSeconds: number;
  watchedEpisodes: string[];
  recentEvents: { title: string; episode: number; seconds: number; timestamp: string }[];
}

interface StoredAccountRecord {
  accountKey: string;
  userId: string;
  name: string;
  usernameKey: string;
  passwordSalt: string;
  passwordHash: string;
  avatar: string;
  createdAt: string;
  level: number;
}

const vipByAccountMap = new Map<string, VipSubscriptionRecord>();
const trialUsedByAccountSet = new Set<string>();
const favoritesByAccountMap = new Map<string, any[]>();
const historyByAccountMap = new Map<string, any[]>();
const statsByAccountMap = new Map<string, WatchStatsRecord>();
const accountsByUsernameMap = new Map<string, StoredAccountRecord>();
const accountKeyByUserIdMap = new Map<string, string>();
const userIdByAccountKeyMap = new Map<string, string>();

function normalizeUsernameKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

function generateUnique7DigitId(): string {
  for (let i = 0; i < 500; i += 1) {
    const candidate = String(1000000 + crypto.randomInt(0, 9000000));
    if (!accountKeyByUserIdMap.has(candidate)) {
      return candidate;
    }
  }
  return String(1000000 + (Date.now() % 9000000));
}

function hashUserPassword(password: string, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPasswordHash(password: string, salt: string, expectedHash: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expectedBuf = Buffer.from(expectedHash, 'hex');
    return derived.length === expectedBuf.length && crypto.timingSafeEqual(derived, expectedBuf);
  } catch {
    return false;
  }
}

function verifyAdminPassword(inputPassword: string): boolean {
  const envAdminPass = process.env.ADMIN_PASSWORD?.trim();
  if (envAdminPass) {
    const a = crypto.createHash('sha256').update(inputPassword).digest();
    const b = crypto.createHash('sha256').update(envAdminPass).digest();
    return crypto.timingSafeEqual(a, b);
  }
  return verifyPasswordHash(inputPassword, DEFAULT_ADMIN_SALT, DEFAULT_ADMIN_HASH);
}

function signAdminToken(): string {
  const payload = {
    role: 'admin',
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 12,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(`adm:${encoded}`).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyAdminToken(token?: string | null): boolean {
  if (!token || typeof token !== 'string' || !token.includes('.')) return false;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return false;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(`adm:${encoded}`).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) return false;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    return parsed?.role === 'admin' && Boolean(parsed?.exp) && parsed.exp >= Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}

function requireAdminAuth(req: express.Request, res: express.Response, next: express.NextFunction) {
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!verifyAdminToken(token)) {
    res.status(401).json({ error: 'Требуется вход администратора.' });
    return;
  }
  next();
}

function loadVipStore() {
  try {
    if (!fs.existsSync(VIP_STORE_FILE)) return;
    const raw = fs.readFileSync(VIP_STORE_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    const now = Date.now();
    if (parsed && typeof parsed === 'object') {
      if (parsed.accounts && typeof parsed.accounts === 'object') {
        for (const [uKey, acc] of Object.entries<any>(parsed.accounts)) {
          if (
            acc &&
            typeof acc.accountKey === 'string' &&
            typeof acc.userId === 'string' &&
            typeof acc.name === 'string' &&
            typeof acc.passwordSalt === 'string' &&
            typeof acc.passwordHash === 'string'
          ) {
            const normalizedKey = normalizeUsernameKey(acc.usernameKey || uKey);
            const record: StoredAccountRecord = {
              accountKey: acc.accountKey,
              userId: acc.userId,
              name: acc.name,
              usernameKey: normalizedKey,
              passwordSalt: acc.passwordSalt,
              passwordHash: acc.passwordHash,
              avatar:
                typeof acc.avatar === 'string'
                  ? acc.avatar
                  : `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(acc.name)}`,
              createdAt: String(acc.createdAt || new Date(now).toISOString()),
              level: Number(acc.level) || 1,
            };
            accountsByUsernameMap.set(normalizedKey, record);
            accountKeyByUserIdMap.set(record.userId, record.accountKey);
            userIdByAccountKeyMap.set(record.accountKey, record.userId);
          }
        }
      }
      if (parsed.subscriptions && typeof parsed.subscriptions === 'object') {
        for (const [accKey, sub] of Object.entries<any>(parsed.subscriptions)) {
          if (sub && typeof sub.expiresAt === 'string' && Date.parse(sub.expiresAt) > now) {
            const plan: VipPlanId =
              sub.plan === 'trial7' ? 'trial7' : sub.plan === 'admin' ? 'admin' : '30days';
            vipByAccountMap.set(accKey, {
              plan,
              activatedAt: String(sub.activatedAt || new Date(now).toISOString()),
              expiresAt: sub.expiresAt,
            });
          }
        }
      }
      if (Array.isArray(parsed.trialUsed)) {
        for (const acc of parsed.trialUsed) {
          if (typeof acc === 'string' && acc.length > 0) trialUsedByAccountSet.add(acc);
        }
      }
      if (parsed.favorites && typeof parsed.favorites === 'object') {
        for (const [accKey, list] of Object.entries<any>(parsed.favorites)) {
          if (Array.isArray(list)) favoritesByAccountMap.set(accKey, list.slice(0, 200));
        }
      }
      if (parsed.history && typeof parsed.history === 'object') {
        for (const [accKey, list] of Object.entries<any>(parsed.history)) {
          if (Array.isArray(list)) historyByAccountMap.set(accKey, list.slice(0, 120));
        }
      }
      if (parsed.stats && typeof parsed.stats === 'object') {
        for (const [accKey, st] of Object.entries<any>(parsed.stats)) {
          if (st && typeof st === 'object') {
            statsByAccountMap.set(accKey, {
              totalSeconds: Math.max(0, Math.floor(Number(st.totalSeconds) || 0)),
              watchedEpisodes: Array.isArray(st.watchedEpisodes)
                ? st.watchedEpisodes.filter((x: any): x is string => typeof x === 'string')
                : [],
              recentEvents: Array.isArray(st.recentEvents) ? st.recentEvents.slice(0, 30) : [],
            });
          }
        }
      }
    }
  } catch (err) {
    console.error('Failed to load VIP store:', err);
  }
}

function saveVipStore() {
  try {
    fs.mkdirSync(VIP_STORE_DIR, { recursive: true });
    const payload = {
      accounts: Object.fromEntries(accountsByUsernameMap.entries()),
      subscriptions: Object.fromEntries(vipByAccountMap.entries()),
      trialUsed: Array.from(trialUsedByAccountSet.values()),
      favorites: Object.fromEntries(favoritesByAccountMap.entries()),
      history: Object.fromEntries(historyByAccountMap.entries()),
      stats: Object.fromEntries(statsByAccountMap.entries()),
    };
    const tmpFile = `${VIP_STORE_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tmpFile, VIP_STORE_FILE);
  } catch (err) {
    console.error('Failed to persist VIP store:', err);
  }
}

loadVipStore();

function formatWatchStats(accountKey: string) {
  const rec = statsByAccountMap.get(accountKey) || {
    totalSeconds: 0,
    watchedEpisodes: [],
    recentEvents: [],
  };
  const totalSeconds = Math.max(0, Math.floor(rec.totalSeconds));
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const totalHours = (totalSeconds / 3600).toFixed(1);
  const formattedDuration =
    hours > 0
      ? `${hours} ч ${mins} мин`
      : mins > 0
      ? `${mins} мин ${secs} сек`
      : `${secs} сек`;

  const uniqueTitleSet = new Set<string>();
  for (const epKey of rec.watchedEpisodes) {
    const idx = epKey.lastIndexOf(':ep:');
    uniqueTitleSet.add(idx > 0 ? epKey.slice(0, idx) : epKey);
  }

  return {
    episodesWatched: rec.watchedEpisodes.length,
    totalSeconds,
    totalHours,
    formattedDuration,
    uniqueTitles: uniqueTitleSet.size,
    recentEvents: rec.recentEvents.slice(0, 15),
  };
}

function signSessionToken(user: any): string {
  const payload = {
    user,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token?: string | null): any | null {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed?.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    return parsed.user || null;
  } catch {
    return null;
  }
}

function signVipDownloadToken(payloadObj: {
  accountKey: string;
  streamUrl: string;
  filename: string;
}, ttlSeconds = 900): string {
  const payload = {
    ...payloadObj,
    exp: Math.floor(Date.now() / 1000) + ttlSeconds,
  };
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(`dl:${encoded}`).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyVipDownloadToken(
  token?: string | null
): { accountKey: string; streamUrl: string; filename: string } | null {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(`dl:${encoded}`).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (
      !parsed?.exp ||
      parsed.exp < Math.floor(Date.now() / 1000) ||
      typeof parsed.accountKey !== 'string' ||
      typeof parsed.streamUrl !== 'string' ||
      typeof parsed.filename !== 'string'
    ) {
      return null;
    }
    return {
      accountKey: parsed.accountKey,
      streamUrl: parsed.streamUrl,
      filename: parsed.filename,
    };
  } catch {
    return null;
  }
}

function parseCookies(req: express.Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const out: Record<string, string> = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function setSessionCookie(res: express.Response, token: string) {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=None; Partitioned; Path=/; Max-Age=2592000`
  );
}

function clearSessionCookie(res: express.Response) {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; HttpOnly; Secure; SameSite=None; Partitioned; Path=/; Max-Age=0`
  );
}

function buildAccountKey(provider: string, email?: string, sub?: string): string {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (provider === 'local' && cleanEmail) return `user:${cleanEmail}`;
  if (provider === 'apple' && sub) return `apple:${sub}`;
  if (cleanEmail) return `${provider}:${cleanEmail}`;
  return `${provider}:${sub || 'anonymous'}`;
}

function isAccountVipActive(accountKey: string): VipSubscriptionRecord | null {
  const vip = vipByAccountMap.get(accountKey);
  if (!vip) return null;
  if (Date.parse(vip.expiresAt) <= Date.now()) {
    vipByAccountMap.delete(accountKey);
    saveVipStore();
    return null;
  }
  return vip;
}

function enrichUserWithVip(rawUser: any) {
  if (!rawUser || typeof rawUser !== 'object') return rawUser;
  const provider = String(rawUser.provider || 'local');
  const accountKey =
    typeof rawUser.accountKey === 'string' && rawUser.accountKey
      ? rawUser.accountKey
      : buildAccountKey(provider, rawUser.email || rawUser.name);

  let userId =
    typeof rawUser.userId === 'string' && /^\d{7}$/.test(rawUser.userId)
      ? rawUser.userId
      : userIdByAccountKeyMap.get(accountKey);

  if (!userId) {
    userId = generateUnique7DigitId();
    userIdByAccountKeyMap.set(accountKey, userId);
    accountKeyByUserIdMap.set(userId, accountKey);
  }

  const vip = isAccountVipActive(accountKey);
  const active = Boolean(vip);
  const remainingDays =
    active && vip
      ? Math.max(1, Math.ceil((Date.parse(vip.expiresAt) - Date.now()) / (24 * 60 * 60 * 1000)))
      : 0;

  return {
    ...rawUser,
    userId,
    accountKey,
    isPremium: active,
    premiumPlan: active ? vip?.plan : undefined,
    trialUsed: trialUsedByAccountSet.has(accountKey),
    premiumExpiresAt: active ? vip?.expiresAt : undefined,
    remainingDays,
  };
}

function getAuthenticatedUserFromRequest(req: express.Request): any | null {
  const authHeader = typeof req.headers.authorization === 'string' ? req.headers.authorization : '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const cookieToken = parseCookies(req)[SESSION_COOKIE_NAME] || '';
  const sessionUser = verifySessionToken(bearerToken || cookieToken);
  if (!sessionUser) return null;

  if (typeof sessionUser.name === 'string') {
    const stored = accountsByUsernameMap.get(normalizeUsernameKey(sessionUser.name));
    if (stored) {
      return enrichUserWithVip({
        userId: stored.userId,
        name: stored.name,
        email: '',
        avatar: stored.avatar,
        provider: 'local',
        accountKey: stored.accountKey,
        level: stored.level,
      });
    }
  }
  return enrichUserWithVip(sessionUser);
}


// Initialize Gemini API client
let aiClient: GoogleGenAI | null = null;

function getAi() {
  if (!aiClient && process.env.GEMINI_API_KEY) {
    aiClient = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return aiClient;
}

const GEMINI_MODEL = 'gemini-4-hydrogen';
const KODIK_PUBLIC_TOKEN = '447d179e875efe44217f20d1ee2146be';

// Health & API status endpoints
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', brand: 'MB UNIVERSE', timestamp: new Date().toISOString() });
});

app.get('/api/status', (_req, res) => {
  const isKeyConfigured = Boolean(
    process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
  );
  res.json({
    status: 'ok',
    brand: 'MB UNIVERSE',
    apiKeyConfigured: isKeyConfigured,
    timestamp: new Date().toISOString(),
  });
});

// Live check of connected APIs for Admin dashboard
app.get('/api/apis/status', async (_req, res) => {
  const checkUrl = async (name: string, url: string, init?: RequestInit) => {
    const start = Date.now();
    try {
      const r = await fetch(url, {
        ...init,
        signal: AbortSignal.timeout(3000),
        headers: { 'User-Agent': 'MB-UNIVERSE/3.0', ...(init?.headers || {}) },
      });
      return { name, ok: r.ok || r.status < 500, status: r.status, latencyMs: Date.now() - start };
    } catch {
      return { name, ok: false, status: 0, latencyMs: Date.now() - start };
    }
  };

  const results = await Promise.all([
    checkUrl(
      'Kodik API (Все озвучки)',
      `https://kodik-api.com/get-player?token=${KODIK_PUBLIC_TOKEN}&shikimoriID=52991&url=https://shikimori.one`
    ),
    checkUrl('Shikimori API (15 000+)', 'https://shikimori.io/api/animes?limit=1'),
    checkUrl('AniList GraphQL API', 'https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: '{ Media(id: 16498) { id } }' }),
    }),
  ]);

  res.json({
    geminiConfigured: Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'),
    apis: results,
    timestamp: new Date().toISOString(),
  });
});

const FALLBACK_POSTER_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="420" viewBox="0 0 300 420"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1e1b4b"/><stop offset="100%" stop-color="#0f0c1d"/></linearGradient></defs><rect width="300" height="420" fill="url(#g)"/><circle cx="150" cy="180" r="46" fill="#7c3aed" opacity="0.25"/><text x="150" y="190" text-anchor="middle" fill="#c4b5fd" font-family="sans-serif" font-size="22" font-weight="bold">MB</text><text x="150" y="245" text-anchor="middle" fill="#94a3b8" font-family="sans-serif" font-size="13">MB UNIVERSE</text></svg>`;
const imageCache = new Map<string, { buf: Buffer; contentType: string; ts: number }>();

// Reliable Image Proxy for Shikimori / AniList / MAL posters (prevents 403/ddos-guard/broken cards)
app.get('/api/img', async (req, res) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  if (!rawUrl) {
    res.setHeader('Content-Type', 'image/svg+xml');
    res.send(FALLBACK_POSTER_SVG);
    return;
  }

  let normalized = rawUrl;
  if (normalized.startsWith('/')) {
    normalized = `https://shikimori.io${normalized}`;
  }

  const allowedHosts = ['shikimori.io', 'shikimori.one', 's4.anilist.co', 'cdn.myanimelist.net'];
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    res.setHeader('Content-Type', 'image/svg+xml');
    res.send(FALLBACK_POSTER_SVG);
    return;
  }

  if (!allowedHosts.some((h) => parsed.hostname === h || parsed.hostname.endsWith(`.${h}`))) {
    res.setHeader('Content-Type', 'image/svg+xml');
    res.send(FALLBACK_POSTER_SVG);
    return;
  }

  if (normalized.includes('missing_original') || normalized.includes('missing_x96')) {
    res.setHeader('Content-Type', 'image/svg+xml');
    res.send(FALLBACK_POSTER_SVG);
    return;
  }

  const cached = imageCache.get(normalized);
  if (cached && Date.now() - cached.ts < 86400_000) {
    res.setHeader('Content-Type', cached.contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(cached.buf);
    return;
  }

  try {
    const imgRes = await fetch(normalized, {
      signal: AbortSignal.timeout(5000),
      headers: {
        'User-Agent': 'MB-UNIVERSE/3.0',
        Accept: 'image/webp,image/jpeg,image/png,*/*',
      },
    });
    const ct = imgRes.headers.get('content-type') || '';
    if (!imgRes.ok || !ct.startsWith('image/')) {
      res.setHeader('Content-Type', 'image/svg+xml');
      res.send(FALLBACK_POSTER_SVG);
      return;
    }
    const arrayBuf = await imgRes.arrayBuffer();
    const buf = Buffer.from(arrayBuf);
    if (imageCache.size > 400) {
      const oldestKey = imageCache.keys().next().value;
      if (oldestKey) imageCache.delete(oldestKey);
    }
    imageCache.set(normalized, { buf, contentType: ct, ts: Date.now() });
    res.setHeader('Content-Type', ct);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(buf);
  } catch {
    res.setHeader('Content-Type', 'image/svg+xml');
    res.send(FALLBACK_POSTER_SVG);
  }
});

// AI Chat endpoint (AI Сенсей MB UNIVERSE)
app.post('/api/ai/chat', async (req, res) => {
  try {
    const { message, history = [], currentAnime } = req.body;
    if (!message || typeof message !== 'string') {
      res.status(400).json({ error: 'Пожалуйста, введите сообщение' });
      return;
    }

    const ai = getAi();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY не обнаружен в окружении. Пожалуйста, подключите ключ в панели Secrets.',
        apiKeyMissing: true,
      });
      return;
    }

    let systemInstruction = `Ты — Сенсей MB UNIVERSE, дружелюбный и невероятно эрудированный ассистент по аниме, манге и японской культуре.
Ты помогаешь пользователям:
1. Подбирать тайтлы под любое настроение, жанр или похожие на любимые работы.
2. Объяснять хронологию просмотра сложных франшиз (Fate, Monogatari, Steins;Gate и т.д.).
3. Разбирать лор, персонажей и сюжеты БЕЗ нежелательных спойлеров (если есть спойлер — предупреждай заранее).
4. Давать объективную оценку, плюсы и минусы тайтла.
Всегда отвечай вежливо, структурированно, используй форматирование (жирный текст для названий, маркированные списки) и эмодзи. Отвечай на русском языке.`;

    if (currentAnime) {
      systemInstruction += `\nВ данный момент пользователь просматривает тайтл: "${currentAnime.title}" (${currentAnime.titleRomaji || ''}), жанры: ${currentAnime.genres?.join(', ')}, рейтинг: ${currentAnime.rating}, студия: ${currentAnime.studio}. Если вопрос связан с этим тайтлом, учитывай эти данные.`;
    }

    const contents: any[] = [];
    if (Array.isArray(history)) {
      for (const item of history.slice(-6)) {
        if (item.role === 'user') {
          contents.push({ role: 'user', parts: [{ text: item.content }] });
        } else if (item.role === 'model' || item.role === 'assistant') {
          contents.push({ role: 'model', parts: [{ text: item.content }] });
        }
      }
    }

    contents.push({ role: 'user', parts: [{ text: message }] });

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents,
      config: {
        systemInstruction,
      },
    });

    res.json({
      reply: response.text || 'Сенсей задумался... Попробуйте задать вопрос иначе!',
    });
  } catch (error: any) {
    console.error('Error in /api/ai/chat:', error);
    res.status(500).json({
      error: error?.message || 'Ошибка генерации ответа AI. Проверьте подключение API ключа.',
    });
  }
});

// AI Smart Recommendations endpoint
app.post('/api/ai/recommend', async (req, res) => {
  try {
    const { query, preferredGenres, mood } = req.body;
    const ai = getAi();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY не обнаружен в окружении. Проверьте конфигурацию ключа.',
        apiKeyMissing: true,
      });
      return;
    }

    const prompt = `Порекомендуй 4-6 лучших аниме тайтлов по запросу пользователя: "${query || 'Что-то захватывающее с отличным сюжетом'}".
Предпочтительные жанры: ${preferredGenres?.join(', ') || 'Любые'}.
Настроение: ${mood || 'Любое'}.
Верни ответ строго в формате JSON со списком рекомендаций.`;

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: 'Русское название' },
              titleRomaji: { type: Type.STRING, description: 'Ромадзи/Английское название' },
              year: { type: Type.INTEGER },
              rating: { type: Type.NUMBER, description: 'Оценка от 1 до 10' },
              genres: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              whyWatch: { type: Type.STRING, description: 'Почему стоит посмотреть (2-3 предложения)' },
              matchReason: { type: Type.STRING, description: 'Чем подходит под запрос' },
              episodesCount: { type: Type.INTEGER },
            },
            required: ['title', 'titleRomaji', 'year', 'rating', 'genres', 'whyWatch', 'matchReason'],
          },
        },
      },
    });

    let items = [];
    try {
      items = JSON.parse(response.text || '[]');
    } catch {
      items = [];
    }

    res.json({ recommendations: items });
  } catch (error: any) {
    console.error('Error in /api/ai/recommend:', error);
    res.status(500).json({ error: error?.message || 'Не удалось получить AI рекомендации' });
  }
});

// AI Anime Analysis endpoint
app.post('/api/ai/analyze', async (req, res) => {
  try {
    const { anime } = req.body;
    if (!anime?.title) {
      res.status(400).json({ error: 'Anime data is required' });
      return;
    }

    const ai = getAi();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY не найден в окружении.',
        apiKeyMissing: true,
      });
      return;
    }

    const prompt = `Сделай краткий и ёмкий анализ аниме "${anime.title}" (${anime.titleRomaji || ''}).
Жанры: ${anime.genres?.join(', ') || 'N/A'}.
Описание: ${anime.description || 'N/A'}.

Верни JSON с анализом:
- spoilerFreePitch: краткая цепляющая суть без спойлеров (2 предложения)
- keyStrengths: список из 3 ключевых сильных сторон
- targetAudience: кому точно понравится
- pacingNote: темп повествования (динамичный / неспешный и т.д.)
- verdict: итоговый вердикт Сенсея (1 предложение)`;

    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            spoilerFreePitch: { type: Type.STRING },
            keyStrengths: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            targetAudience: { type: Type.STRING },
            pacingNote: { type: Type.STRING },
            verdict: { type: Type.STRING },
          },
          required: ['spoilerFreePitch', 'keyStrengths', 'targetAudience', 'pacingNote', 'verdict'],
        },
      },
    });

    const analysis = JSON.parse(response.text || '{}');
    res.json({ analysis });
  } catch (error: any) {
    console.error('Error in /api/ai/analyze:', error);
    res.status(500).json({ error: error?.message || 'Не удалось проанализировать тайтл' });
  }
});

// Curated Top Anime Catalog with verified Shikimori IDs & verified working posters
const animeCatalog: any[] = [
  {
    id: 'mushoku3',
    title: 'Реинкарнация безработного: История о приключениях в другом мире 3',
    titleRomaji: 'Mushoku Tensei III: Isekai Ittara Honki Dasu',
    poster: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx178789-hNXjKFzUq7mk.jpg',
    backdrop: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/178789-9nHWmoRLlcLu.jpg',
    rating: 8.7,
    viewsCount: '14 200',
    year: 2026,
    status: 'Онгоинг',
    type: 'ТВ Сериал',
    season: 3,
    genres: ['Фэнтези', 'Приключения', 'Драма', 'Исекай'],
    description: 'Новая долгожданная глава путешествия Рудеуса Грейрата. Впереди — опаснейшие экспедиции, столкновения с древними божествами и судьбоносный выбор во имя спасения семьи.',
    studio: 'Studio Bind',
    episodesCount: 14,
    currentEpisodes: 14,
    shikimoriId: '59193',
    kinopoiskId: '5426917',
    isOngoing: true,
    popularity: 100,
    isTop100: true,
    isPopularAllTime: true,
    isPopularNew: true,
  },
  {
    id: 'jojo-sbr',
    title: 'Невероятное приключение ДжоДжо: Гонка «Стальной шар»',
    titleRomaji: 'JoJo no Kimyou na Bouken: Steel Ball Run',
    poster: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx190327-riJNCFL7w9y4.jpg',
    backdrop: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/190327-bXr8tFZUdxOw.jpg',
    rating: 9.0,
    viewsCount: '24 055',
    year: 2026,
    status: 'Онгоинг',
    type: 'ТВ Сериал',
    season: 7,
    genres: ['Экшен', 'Приключения', 'Сверхъестественное'],
    description: '1890 год. Легендарная трансамериканская конная гонка «Стальной шар» от Сан-Диего до Нью-Йорка с призовым фондом 50 миллионов долларов, таящая в себе поиск Святых Мощей.',
    studio: 'David Production',
    episodesCount: 12,
    currentEpisodes: 1,
    shikimoriId: '61469',
    isOngoing: true,
    popularity: 99,
    isTop100: true,
    isPopularAllTime: true,
    isPopularNew: true,
  },
  {
    id: 'bleach-sennen',
    title: 'Блич: Тысячелетняя кровавая война — Конфликт',
    titleRomaji: 'Bleach: Sennen Kessen-hen - Soukoku-tan',
    poster: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx169755-Rqb7MjnzdTc6.jpg',
    backdrop: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/169755-hCWjp9ajjMYV.jpg',
    rating: 9.0,
    viewsCount: '41 587',
    year: 2024,
    status: 'Вышел',
    type: 'ТВ Сериал',
    season: 3,
    genres: ['Экшен', 'Сёнен', 'Сверхъестественное'],
    description: 'Решающая фаза столкновения Общества Душ с армией Квинси во главе с Яхве. Ичиго Куросаки обретает истинную форму занпакто.',
    studio: 'Studio Pierrot',
    episodesCount: 14,
    currentEpisodes: 14,
    shikimoriId: '56784',
    kinopoiskId: '5224345',
    isOngoing: false,
    popularity: 99,
    isTop100: true,
    isPopularAllTime: true,
    isPopularNew: true,
  },
  {
    id: 'grandblue3',
    title: 'Необъятный океан 3',
    titleRomaji: 'Grand Blue Season 3',
    poster: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx199111-gBSuBG61ElcW.jpg',
    backdrop: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/199111-Z8y9awn2Zb6v.jpg',
    rating: 8.9,
    viewsCount: '98 420',
    year: 2026,
    status: 'Вышел',
    type: 'ТВ Сериал',
    season: 3,
    genres: ['Комедия', 'Повседневность'],
    description: 'Продолжение невероятных студенческих приключений Иори и его друзей в клубе дайвинга Peek-a-Boo.',
    studio: 'Zero-G',
    episodesCount: 12,
    currentEpisodes: 12,
    shikimoriId: '62542',
    isOngoing: false,
    popularity: 100,
    isTop100: true,
    isPopularAllTime: true,
    isPopularNew: true,
  },
  {
    id: 'naruto-shippuden',
    title: 'Наруто: Ураганные хроники',
    titleRomaji: 'Naruto: Shippuuden',
    poster: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx1735-kGfVm0YqCPcu.png',
    backdrop: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/1735.jpg',
    rating: 8.8,
    viewsCount: '215 400',
    year: 2007,
    status: 'Вышел',
    type: 'ТВ Сериал',
    season: 2,
    genres: ['Экшен', 'Приключения', 'Сёнен'],
    description: 'Спустя два с половиной года тренировок с Дзирайей Наруто Удзумаки возвращается в Коноху, чтобы спасти своего друга Саскэ и защитить деревню от Акацуки.',
    studio: 'Studio Pierrot',
    episodesCount: 500,
    currentEpisodes: 500,
    shikimoriId: '1735',
    kinopoiskId: '433703',
    isOngoing: false,
    popularity: 100,
    isTop100: true,
    isPopularAllTime: true,
    isPopularNew: false,
  },
  {
    id: 'frieren',
    title: 'Провожающая в последний путь Фрирен',
    titleRomaji: 'Sousou no Frieren',
    poster: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx154587-qQTzQnEJJ3oB.jpg',
    backdrop: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/154587-ivXNJ23SM1xB.jpg',
    rating: 9.3,
    viewsCount: '70 931',
    year: 2023,
    status: 'Вышел',
    type: 'ТВ Сериал',
    season: 1,
    genres: ['Фэнтези', 'Приключения', 'Драма'],
    description: 'Эльфийская волшебница Фрирен после победы над Владыкой Демонов отправляется в новое неспешное путешествие, чтобы понять природу человеческих чувств и быстротечность жизни.',
    studio: 'Madhouse',
    episodesCount: 28,
    currentEpisodes: 28,
    shikimoriId: '52991',
    kinopoiskId: '5034639',
    isOngoing: false,
    popularity: 99,
    isTop100: true,
    isPopularAllTime: false,
    isPopularNew: true,
  },
  {
    id: 'rezero',
    title: 'Re:Zero. Жизнь с нуля в альтернативном мире',
    titleRomaji: 'Re:Zero kara Hajimeru Isekai Seikatsu',
    poster: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx21355-wRVUrGxpvIQQ.jpg',
    backdrop: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/21355-f9SjOfEJMk5P.jpg',
    rating: 9.1,
    viewsCount: '54 911',
    year: 2016,
    status: 'Вышел',
    type: 'ТВ Сериал',
    season: 1,
    genres: ['Драма', 'Фэнтези', 'Триллер', 'Психологическое'],
    description: 'Субару Нацуки попадает в фэнтезийный мир и обнаруживает способность «Посмертного возвращения» — возвращаться во времени назад в момент своей гибели.',
    studio: 'White Fox',
    episodesCount: 25,
    currentEpisodes: 25,
    shikimoriId: '31240',
    kinopoiskId: '984361',
    isOngoing: false,
    popularity: 97,
    isTop100: true,
    isPopularAllTime: false,
    isPopularNew: true,
  },
  {
    id: 'onepiece',
    title: 'Ван-Пис',
    titleRomaji: 'One Piece',
    poster: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx21-ELSYx3yMPcKM.jpg',
    backdrop: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/21-wf37VakJmZqs.jpg',
    rating: 8.7,
    viewsCount: '48 460',
    year: 1999,
    status: 'Онгоинг',
    type: 'ТВ Сериал',
    season: 1,
    genres: ['Приключения', 'Комедия', 'Экшен', 'Сёнен'],
    description: 'Монки Д. Луффи и его команда Пиратов Соломенной Шляпы бороздят Гранд Лайн в поисках легендарного сокровища «Ван-Пис», оставленного Королем Пиратов Гол Д. Роджером.',
    studio: 'Toei Animation',
    episodesCount: 1125,
    currentEpisodes: 1122,
    shikimoriId: '21',
    kinopoiskId: '433703',
    isOngoing: true,
    popularity: 99,
    isTop100: true,
    isPopularAllTime: true,
    isPopularNew: false,
  },
  {
    id: 'supermarket',
    title: 'История о перекуре за супермаркетом',
    titleRomaji: 'Super no Ura de Yani Suu Futari',
    poster: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx196187-0dgFi2CPp3xn.jpg',
    backdrop: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/196187-Z9dV6uotmKjM.jpg',
    rating: 8.3,
    viewsCount: '15 839',
    year: 2026,
    status: 'Вышел',
    type: 'ТВ Сериал',
    season: 1,
    genres: ['Повседневность', 'Комедия', 'Романтика'],
    description: 'Уставший офисный служащий Сасаки находит утешение в общении с загадочной девушкой Таямой в курильной зоне позади круглосуточного супермаркета.',
    studio: 'Asahi Production',
    episodesCount: 12,
    currentEpisodes: 12,
    shikimoriId: '62076',
    isOngoing: false,
    popularity: 92,
    isTop100: false,
    isPopularAllTime: true,
    isPopularNew: true,
  },
  {
    id: 'deathnote',
    title: 'Тетрадь смерти',
    titleRomaji: 'Death Note',
    poster: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx1535-kUgkcrfOrkUM.jpg',
    backdrop: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/1535.jpg',
    rating: 8.6,
    viewsCount: '177 211',
    year: 2006,
    status: 'Вышел',
    type: 'ТВ Сериал',
    season: 1,
    genres: ['Психологическое', 'Сверхъестественное', 'Триллер'],
    description: 'Гениальный старшеклассник Лайт Ягами находит тетрадь бога смерти Рюка. Записывая имена преступников, он решает создать идеальный мир без зла, но на его след выходит гений L.',
    studio: 'Madhouse',
    episodesCount: 37,
    currentEpisodes: 37,
    shikimoriId: '1535',
    kinopoiskId: '408876',
    isOngoing: false,
    popularity: 100,
    isTop100: true,
    isPopularAllTime: true,
    isPopularNew: false,
  },
  {
    id: 'aot',
    title: 'Атака титанов',
    titleRomaji: 'Shingeki no Kyojin',
    poster: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx16498-buvcRTBx4NSm.jpg',
    backdrop: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/16498-8jpFCOcDmneX.jpg',
    rating: 8.6,
    viewsCount: '162 559',
    year: 2013,
    status: 'Вышел',
    type: 'ТВ Сериал',
    season: 1,
    genres: ['Экшен', 'Драма', 'Фэнтези', 'Военное'],
    description: 'Человечество укрылось за огромными каменными стенами от кровожадных гигантов-людоедов. Когда стена пробита, юный Эрен Йегер клянется стереть всех титанов с лица земли.',
    studio: 'Wit Studio',
    episodesCount: 25,
    currentEpisodes: 25,
    shikimoriId: '16498',
    kinopoiskId: '748555',
    isOngoing: false,
    popularity: 100,
    isTop100: true,
    isPopularAllTime: true,
    isPopularNew: false,
  },
  {
    id: 'jujutsu',
    title: 'Магическая битва',
    titleRomaji: 'Jujutsu Kaisen',
    poster: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx113415-LHBAeoZDIsnF.jpg',
    backdrop: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/113415-jQBSkxWAAk83.jpg',
    rating: 8.6,
    viewsCount: '121 109',
    year: 2020,
    status: 'Вышел',
    type: 'ТВ Сериал',
    season: 1,
    genres: ['Экшен', 'Сверхъестественное', 'Сёнен'],
    description: 'Юдзи Итадори проглатывает палец Короля Проклятий Двуликого Сукуны, чтобы спасти друзей. Теперь он поступает в Токийский магический колледж, чтобы защищать мир от тьмы.',
    studio: 'MAPPA',
    episodesCount: 24,
    currentEpisodes: 24,
    shikimoriId: '40748',
    kinopoiskId: '1337482',
    isOngoing: false,
    popularity: 98,
    isTop100: true,
    isPopularAllTime: false,
    isPopularNew: true,
  },
  {
    id: 'dandadan',
    title: 'Дандадан',
    titleRomaji: 'Dandadan',
    poster: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx171018-60q1B6GK2Ghb.jpg',
    backdrop: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/171018-SpwPNAduszXl.jpg',
    rating: 8.7,
    viewsCount: '64 890',
    year: 2024,
    status: 'Вышел',
    type: 'ТВ Сериал',
    season: 1,
    genres: ['Комедия', 'Сверхъестественное', 'Экшен', 'Романтика'],
    description: 'Момо Аясэ верит в духов, а Кэн Такакура (Окарун) — в пришельцев. Встреча с Турбо-бабкой и пришельцами Серпо переворачивает их жизни с ног на голову!',
    studio: 'Science SARU',
    episodesCount: 12,
    currentEpisodes: 12,
    shikimoriId: '57334',
    kinopoiskId: '5426180',
    isOngoing: false,
    popularity: 97,
    isTop100: false,
    isPopularAllTime: false,
    isPopularNew: true,
  },
  {
    id: 'sololeveling',
    title: 'Поднятие уровня в одиночку',
    titleRomaji: 'Ore dake Level Up na Ken',
    poster: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx151807-it355ZgzquUd.png',
    backdrop: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/151807-37yfQA3ym8PA.jpg',
    rating: 8.5,
    viewsCount: '89 200',
    year: 2024,
    status: 'Вышел',
    type: 'ТВ Сериал',
    season: 1,
    genres: ['Экшен', 'Фэнтези', 'Приключения'],
    description: 'Сон Джин-у, самый слабый охотник E-ранга, получает уникальную способность «Система», позволяющую ему бесконечно повышать свой уровень силы.',
    studio: 'A-1 Pictures',
    episodesCount: 12,
    currentEpisodes: 12,
    shikimoriId: '52299',
    kinopoiskId: '4926555',
    isOngoing: false,
    popularity: 95,
    isTop100: true,
    isPopularAllTime: false,
    isPopularNew: false,
  },
  {
    id: 'slime',
    title: 'О моём перерождении в слизь',
    titleRomaji: 'Tensei shitara Slime Datta Ken',
    poster: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx101280-tDxCVJm714nt.jpg',
    backdrop: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/101280-9t7J3774n955.jpg',
    rating: 8.4,
    viewsCount: '42 190',
    year: 2018,
    status: 'Вышел',
    type: 'ТВ Сериал',
    season: 1,
    genres: ['Фэнтези', 'Комедия', 'Приключения'],
    description: 'Обычный служащий перерождается в мире меча и магии в виде слизи по имени Римуру Темпест и начинает создавать свою страну монстров.',
    studio: '8bit',
    episodesCount: 24,
    currentEpisodes: 24,
    shikimoriId: '37430',
    kinopoiskId: '1169623',
    isOngoing: false,
    popularity: 94,
    isTop100: true,
    isPopularAllTime: true,
    isPopularNew: false,
  },
  {
    id: 'chainsawman',
    title: 'Человек-бензопила',
    titleRomaji: 'Chainsaw Man',
    poster: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx127230-DdP4vAdssLoz.png',
    backdrop: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/127230-o8IRwCGVr9KW.jpg',
    rating: 8.7,
    viewsCount: '115 400',
    year: 2022,
    status: 'Вышел',
    type: 'ТВ Сериал',
    season: 1,
    genres: ['Экшен', 'Сверхъестественное', 'Сёнен'],
    description: 'Дэндзи — бедный парень, который зарабатывает охотой на демонов вместе со своим демоническим питомцем Почитой. Став гибридом Человека-бензопилы, он попадает в Бюро общественной безопасности.',
    studio: 'MAPPA',
    episodesCount: 12,
    currentEpisodes: 12,
    shikimoriId: '44511',
    kinopoiskId: '1439268',
    isOngoing: false,
    popularity: 99,
    isTop100: true,
    isPopularAllTime: true,
    isPopularNew: false,
  },
  {
    id: 'demonslayer',
    title: 'Клинок, рассекающий демонов',
    titleRomaji: 'Kimetsu no Yaiba',
    poster: 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx101922-WBsBl0ClmgYL.jpg',
    backdrop: 'https://s4.anilist.co/file/anilistcdn/media/anime/banner/101922-33MtJGsUSxga.jpg',
    rating: 8.8,
    viewsCount: '142 800',
    year: 2019,
    status: 'Вышел',
    type: 'ТВ Сериал',
    season: 1,
    genres: ['Экшен', 'Сверхъестественное', 'Сёнен'],
    description: 'Тандзиро Камадо становится истребителем демонов, чтобы отомстить за гибель семьи и вернуть человеческий облик своей сестре Нэдзуко.',
    studio: 'ufotable',
    episodesCount: 26,
    currentEpisodes: 26,
    shikimoriId: '38000',
    kinopoiskId: '1209376',
    isOngoing: false,
    popularity: 99,
    isTop100: true,
    isPopularAllTime: true,
    isPopularNew: false,
  },
];

// Caches
const kodikCache: Record<string, { link: string; found: boolean; translation?: string }> = {};
const seasonsCache: Record<string, { ts: number; seasons: any[] }> = {};
const catalogCache: Record<string, { ts: number; data: any }> = {};
const shikimoriDetailsCache: Record<string, any> = {};

const GENRE_NAME_TO_SHIKIMORI_ID: Record<string, string> = {
  Экшен: '1',
  Приключения: '2',
  Комедия: '4',
  Драма: '8',
  Фэнтези: '10',
  Романтика: '22',
  Фантастика: '24',
  Сёнен: '27',
  Повседневность: '36',
  Сверхъестественное: '37',
  Военное: '38',
  Психологическое: '40',
  Триллер: '41',
};

function proxyPosterUrl(raw?: string | null): string {
  if (!raw) return '/api/img';
  if (raw.includes('missing_original') || raw.includes('missing_x96')) return '/api/img';
  if (raw.startsWith('https://s4.anilist.co')) return raw;
  const full = raw.startsWith('/') ? `https://shikimori.io${raw}` : raw;
  return `/api/img?url=${encodeURIComponent(full)}`;
}

function mapShikimoriKind(kind?: string): string {
  switch (kind) {
    case 'movie':
      return 'Фильм';
    case 'ova':
      return 'OVA';
    case 'ona':
      return 'ONA';
    case 'special':
    case 'tv_special':
      return 'Спецвыпуск';
    default:
      return 'ТВ Сериал';
  }
}

function mapShikimoriStatus(status?: string): string {
  if (status === 'ongoing') return 'Онгоинг';
  if (status === 'anons') return 'Анонс';
  return 'Вышел';
}

function mapShikimoriAnime(item: any) {
  const posterRaw = item.poster?.originalUrl || item.poster?.mainUrl || item.image?.original || '';
  const poster = proxyPosterUrl(posterRaw);
  const epsTotal = Number(item.episodes) || Number(item.episodesAired) || Number(item.episodes_aired) || 12;
  const epsAired = Number(item.episodesAired) || Number(item.episodes_aired) || epsTotal;
  const year = item.airedOn?.year || (item.aired_on ? Number(String(item.aired_on).slice(0, 4)) : 2024) || 2024;
  const cleanDesc = (item.description || '')
    .replace(/\[[^\]]+\]/g, '')
    .replace(/<[^>]+>/g, '')
    .trim();

  return {
    id: `shiki_${item.id}`,
    title: item.russian || item.name || 'Аниме',
    titleRomaji: item.name || '',
    poster,
    backdrop: poster,
    rating: Number(item.score) || 7.5,
    year,
    status: mapShikimoriStatus(item.status),
    type: mapShikimoriKind(item.kind),
    genres: Array.isArray(item.genres)
      ? item.genres.map((g: any) => g.russian || g.name).filter(Boolean).slice(0, 4)
      : ['Аниме'],
    description: cleanDesc || 'Смотрите онлайн в HD качестве с выбором озвучек в плеере Kodik.',
    studio: Array.isArray(item.studios) && item.studios[0]?.name ? item.studios[0].name : 'Shikimori',
    episodesCount: epsTotal,
    currentEpisodes: epsAired || epsTotal,
    shikimoriId: String(item.id),
    isOngoing: item.status === 'ongoing',
    popularity: Math.min(99, Math.max(70, Math.round((Number(item.score) || 7.5) * 10))),
  };
}

// Helper: Fetch anime pages from Shikimori GraphQL (15,000+ anime database)
async function queryShikimoriGraphQL(opts: {
  page?: number;
  limit?: number;
  search?: string;
  status?: string;
  genre?: string;
  kind?: string;
  order?: string;
}) {
  const { page = 1, limit = 30, search, status, genre, kind, order = 'popularity' } = opts;
  const args: string[] = [`limit: ${limit}`, `page: ${page}`, `order: ${order}`, `censored: true`];
  if (search) args.push(`search: ${JSON.stringify(search)}`);
  if (status) args.push(`status: ${JSON.stringify(status)}`);
  if (genre) args.push(`genre: ${JSON.stringify(genre)}`);
  if (kind) args.push(`kind: ${JSON.stringify(kind)}`);

  const gql = `{
    animes(${args.join(', ')}) {
      id
      name
      russian
      kind
      score
      status
      episodes
      episodesAired
      airedOn { year }
      poster { originalUrl mainUrl }
      genres { russian }
      studios { name }
      description
    }
  }`;

  const r = await fetch('https://shikimori.io/api/graphql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'User-Agent': 'MB-UNIVERSE/3.0' },
    body: JSON.stringify({ query: gql }),
    signal: AbortSignal.timeout(5000),
  });

  if (!r.ok) throw new Error(`Shikimori HTTP ${r.status}`);
  const json = await r.json();
  const list = Array.isArray(json?.data?.animes) ? json.data.animes : [];
  return list.map(mapShikimoriAnime);
}

// Helper: AniList GraphQL fallback (19,000+ anime database)
async function queryAniListGraphQL(opts: { page?: number; perPage?: number; search?: string; sort?: string }) {
  const { page = 1, perPage = 24, search, sort = 'POPULARITY_DESC' } = opts;
  const gql = `
    query ($page: Int, $perPage: Int, $search: String, $sort: [MediaSort]) {
      Page(page: $page, perPage: $perPage) {
        media(search: $search, type: ANIME, sort: $sort, isAdult: false) {
          id
          idMal
          title { romaji english native }
          coverImage { extraLarge large }
          bannerImage
          averageScore
          seasonYear
          episodes
          status
          format
          genres
          description(asHtml: false)
          studios(isMain: true) { nodes { name } }
        }
      }
    }
  `;
  const r = await fetch('https://graphql.anilist.co', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      query: gql,
      variables: { page, perPage, search: search || undefined, sort: [sort] },
    }),
    signal: AbortSignal.timeout(4500),
  });
  if (!r.ok) return [];
  const json = await r.json();
  const media = json?.data?.Page?.media || [];
  return media
    .filter((m: any) => Boolean(m.idMal))
    .map((m: any) => ({
      id: `shiki_${m.idMal}`,
      title: m.title?.english || m.title?.romaji || m.title?.native || 'Аниме',
      titleRomaji: m.title?.romaji || '',
      poster: m.coverImage?.extraLarge || m.coverImage?.large || '/api/img',
      backdrop: m.bannerImage || m.coverImage?.extraLarge || '',
      rating: m.averageScore ? Number((m.averageScore / 10).toFixed(1)) : 8.0,
      year: m.seasonYear || 2024,
      status: m.status === 'RELEASING' ? 'Онгоинг' : m.status === 'NOT_YET_RELEASED' ? 'Анонс' : 'Вышел',
      type: m.format === 'MOVIE' ? 'Фильм' : m.format === 'OVA' ? 'OVA' : 'ТВ Сериал',
      genres: (m.genres || []).slice(0, 4),
      description: (m.description || '').replace(/<[^>]+>/g, ''),
      studio: m.studios?.nodes?.[0]?.name || 'Studio',
      episodesCount: m.episodes || 12,
      currentEpisodes: m.episodes || 12,
      shikimoriId: String(m.idMal),
      isOngoing: m.status === 'RELEASING',
    }));
}

// Helper: Resolve Kodik API dynamically (get-player gives full multi-voiceover Kodik player)
async function resolveKodik(
  shikimoriId?: string,
  title?: string
): Promise<{ link: string; found: boolean; translation?: string } | null> {
  const cacheKey = `${shikimoriId || ''}_${title || ''}`;
  if (kodikCache[cacheKey]) return kodikCache[cacheKey];

  try {
    if (shikimoriId) {
      const pRes = await fetch(
        `https://kodik-api.com/get-player?token=${KODIK_PUBLIC_TOKEN}&shikimoriID=${encodeURIComponent(shikimoriId)}&url=https://shikimori.one`,
        { signal: AbortSignal.timeout(3000) }
      );
      if (pRes.ok) {
        const pData = await pRes.json();
        if (pData?.found && pData?.link) {
          const link = pData.link.startsWith('http') ? pData.link : `https:${pData.link}`;
          const resolved = { link, found: true, translation: pData.translation };
          kodikCache[cacheKey] = resolved;
          return resolved;
        }
      }
    }
    return null;
  } catch (e) {
    console.warn('Kodik API lookup warning:', e);
  }
  return null;
}

// Endpoint: Get ONLY true mainline chronological seasons / canonical films by Shikimori ID
app.get('/api/anime/:shikimoriId/seasons', async (req, res) => {
  const rawId = String(req.params.shikimoriId || '').replace(/^shiki_/, '');
  if (!/^\d+$/.test(rawId)) {
    res.json({ seasons: [] });
    return;
  }

  const cached = seasonsCache[rawId];
  if (cached && Date.now() - cached.ts < 3600_000) {
    res.json({ seasons: cached.seasons });
    return;
  }

  try {
    const fRes = await fetch(`https://shikimori.io/api/animes/${rawId}/franchise`, {
      signal: AbortSignal.timeout(4500),
      headers: { 'User-Agent': 'MB-UNIVERSE/3.0' },
    });

    if (fRes.ok) {
      const fData = await fRes.json();
      const nodes: any[] = Array.isArray(fData?.nodes) ? fData.nodes : [];
      const links: any[] = Array.isArray(fData?.links) ? fData.links : [];

      const nodeById = new Map<number, any>();
      for (const n of nodes) {
        if (n?.id) nodeById.set(Number(n.id), n);
      }

      const rootId = Number(rawId);
      const rootNode = nodeById.get(rootId);
      const rootKind = String(rootNode?.kind || 'TV Сериал');
      const allowOna = rootKind === 'ONA';
      const allowOva = rootKind === 'OVA';

      // Follow strictly sequential prequel / sequel edges from rootId (excludes spin-offs & shorts)
      const chainIds = new Set<number>([rootId]);
      const queue: number[] = [rootId];
      while (queue.length > 0) {
        const cur = queue.shift()!;
        for (const link of links) {
          const rel = String(link?.relation || '').toLowerCase();
          if (rel !== 'sequel' && rel !== 'prequel') continue;
          const src = Number(link.source_id);
          const tgt = Number(link.target_id);
          const nextId = src === cur ? tgt : tgt === cur ? src : 0;
          if (!nextId || chainIds.has(nextId)) continue;
          const nextNode = nodeById.get(nextId);
          if (!nextNode) continue;
          const kind = String(nextNode.kind || '');
          const name = String(nextNode.name || '');
          if (/(рекап|recap|summary|\bpv\b|\bcm\b)/i.test(name)) continue;
          if (
            kind === 'Клип' ||
            kind === 'Реклама' ||
            kind === 'Проморолик' ||
            kind === 'Музыка' ||
            kind === 'Спецвыпуск' ||
            (kind === 'ONA' && !allowOna) ||
            (kind === 'OVA' && !allowOva)
          ) {
            continue;
          }
          chainIds.add(nextId);
          queue.push(nextId);
        }
      }

      // Inspect status & aired episodes from Shikimori GraphQL to hide unreleased 'anons' titles
      const statusMap = new Map<string, { status: string; episodes: number; episodesAired: number; year?: number }>();
      try {
        const idsList = Array.from(chainIds).slice(0, 35).join(',');
        const gqlRes = await fetch('https://shikimori.io/api/graphql', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'User-Agent': 'MB-UNIVERSE/3.0' },
          body: JSON.stringify({
            query: `{ animes(ids: "${idsList}", limit: 35) { id status episodes episodesAired airedOn { year } } }`,
          }),
          signal: AbortSignal.timeout(4000),
        });
        if (gqlRes.ok) {
          const gqlJson = await gqlRes.json();
          for (const a of gqlJson?.data?.animes || []) {
            statusMap.set(String(a.id), {
              status: String(a.status || ''),
              episodes: Number(a.episodes) || 0,
              episodesAired: Number(a.episodesAired) || 0,
              year: a.airedOn?.year || undefined,
            });
          }
        }
      } catch {
        // fallback to timestamp check if GraphQL is throttled
      }

      const nowSec = Math.floor(Date.now() / 1000) + 86400 * 14;
      const chainNodes = Array.from(chainIds)
        .map((id) => nodeById.get(id))
        .filter((n: any) => {
          if (!n?.id) return false;
          if (String(n.id) === rawId) return true;
          const meta = statusMap.get(String(n.id));
          if (meta) {
            if (meta.status === 'anons') return false;
          } else if (typeof n.date === 'number' && n.date > nowSec) {
            return false;
          }
          return true;
        })
        .sort((a: any, b: any) => (a.date || 9999999999) - (b.date || 9999999999));

      let tvCounter = 0;
      const seasons = chainNodes.map((n: any) => {
        const kindStr = String(n.kind || 'TV Сериал');
        const isMainSeries =
          kindStr === 'TV Сериал' ||
          (allowOna && kindStr === 'ONA') ||
          (allowOva && kindStr === 'OVA');
        if (isMainSeries) tvCounter += 1;
        const seasonLabel = isMainSeries
          ? `${tvCounter} сезон`
          : kindStr === 'Фильм'
          ? 'Фильм'
          : kindStr === 'TV Спецвыпуск'
          ? 'Финал (Спецвыпуск)'
          : kindStr;
        const meta = statusMap.get(String(n.id));

        return {
          id: `shiki_${n.id}`,
          shikimoriId: String(n.id),
          title: n.name || `Сезон ${tvCounter || 1}`,
          year: meta?.year || n.year || null,
          kind: kindStr,
          poster: proxyPosterUrl(n.image_url),
          seasonLabel,
        };
      });

      seasonsCache[rawId] = { ts: Date.now(), seasons };
      res.json({ seasons });
      return;
    }
  } catch (e) {
    console.warn('Franchise lookup warning:', e);
  }

  // Fallback via Shikimori GraphQL related if REST franchise was rate-limited
  try {
    const gql = `{
      animes(ids: "${rawId}") {
        id
        russian
        name
        kind
        status
        airedOn { year }
        poster { mainUrl }
        related {
          relationKind
          anime {
            id
            russian
            name
            kind
            status
            airedOn { year }
            poster { mainUrl }
          }
        }
      }
    }`;
    const gRes = await fetch('https://shikimori.io/api/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'MB-UNIVERSE/3.0' },
      body: JSON.stringify({ query: gql }),
      signal: AbortSignal.timeout(4000),
    });
    if (gRes.ok) {
      const gJson = await gRes.json();
      const base = gJson?.data?.animes?.[0];
      if (base) {
        const map = new Map<string, any>();
        map.set(String(base.id), base);
        for (const rel of base.related || []) {
          if (
            rel.anime &&
            ['prequel', 'sequel'].includes(rel.relationKind) &&
            rel.anime.status !== 'anons' &&
            (rel.anime.kind === 'tv' || rel.anime.kind === 'movie' || rel.anime.kind === 'tv_special')
          ) {
            map.set(String(rel.anime.id), rel.anime);
          }
        }
        const sorted = Array.from(map.values()).sort(
          (a, b) => (a.airedOn?.year || 9999) - (b.airedOn?.year || 9999)
        );
        let tvIdx = 0;
        const seasons = sorted.map((a) => {
          const isTv = a.kind === 'tv';
          if (isTv) tvIdx += 1;
          return {
            id: `shiki_${a.id}`,
            shikimoriId: String(a.id),
            title: a.russian || a.name,
            year: a.airedOn?.year || null,
            kind: mapShikimoriKind(a.kind),
            poster: proxyPosterUrl(a.poster?.mainUrl),
            seasonLabel: isTv ? `${tvIdx} сезон` : mapShikimoriKind(a.kind),
          };
        });
        seasonsCache[rawId] = { ts: Date.now(), seasons };
        res.json({ seasons });
        return;
      }
    }
  } catch {
    // ignore
  }

  res.json({ seasons: [] });
});

function isAllowedKodikMediaUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'solodcdn.com' ||
      host.endsWith('.solodcdn.com') ||
      host === 'kodik-cdn.com' ||
      host.endsWith('.kodik-cdn.com')
    );
  } catch {
    return false;
  }
}

function isAllowedDownloadUpstream(rawUrl: string): boolean {
  return isAllowedKodikMediaUrl(rawUrl);
}

function signKodikStreamToken(targetUrl: string): string {
  const payload = {
    u: targetUrl,
    exp: Date.now() + 2 * 3600_000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`hls:${encoded}`)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyKodikStreamToken(token: string): string | null {
  try {
    const [encoded, sig] = String(token || '').split('.');
    if (!encoded || !sig) return null;
    const expected = crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(`hls:${encoded}`)
      .digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed.u !== 'string' || typeof parsed.exp !== 'number') {
      return null;
    }
    if (Date.now() > parsed.exp) return null;
    return isAllowedKodikMediaUrl(parsed.u) ? parsed.u : null;
  } catch {
    return null;
  }
}

function decodeKodikLink(encoded?: string): string | undefined {
  if (!encoded || typeof encoded !== 'string') return undefined;
  const trimmed = encoded.trim();
  if (!trimmed) return undefined;
  let decoded = trimmed;
  if (!trimmed.includes('//')) {
    try {
      const shifted = trimmed.replace(/[a-zA-Z]/g, (ch) => {
        const code = ch.charCodeAt(0) + 18;
        return String.fromCharCode((ch <= 'Z' ? 90 : 122) >= code ? code : code - 26);
      });
      decoded = Buffer.from(shifted, 'base64').toString('utf8');
    } catch {
      return undefined;
    }
  }
  if (decoded.startsWith('//')) return `https:${decoded}`;
  if (decoded.startsWith('http://')) return decoded.replace(/^http:\/\//i, 'https://');
  return decoded.startsWith('https://') ? decoded : undefined;
}

function parseKodikTimeToSec(t: string): number {
  const parts = t.trim().split(':').map((n) => parseInt(n, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 1) return parts[0];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function parseKodikSkipRanges(rawSkipStr?: string): {
  opening?: { start: number; stop: number };
  ending?: { start: number; stop: number };
} {
  if (!rawSkipStr) return {};
  const ranges: { start: number; stop: number }[] = [];
  for (const seg of rawSkipStr.split(',')) {
    const clean = seg.replace(/^\[[^\]]+\]/, '').trim();
    const parts = clean.split('-');
    if (parts.length !== 2) continue;
    const start = parseKodikTimeToSec(parts[0]);
    const stop = parseKodikTimeToSec(parts[1]);
    if (stop > start) ranges.push({ start, stop });
  }
  if (ranges.length === 0) return {};
  const out: { opening?: { start: number; stop: number }; ending?: { start: number; stop: number } } = {};
  if (ranges[0] && ranges[0].start <= 360) {
    out.opening = ranges[0];
  }
  if (ranges.length > 1) {
    out.ending = ranges[ranges.length - 1];
  }
  return out;
}

function extractHtmlAttr(tag: string, attrName: string): string {
  const m = tag.match(new RegExp(`${attrName}=["']([^"']*)["']`, 'i'));
  return m ? m[1] : '';
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

interface KodikParsedPage {
  pageUrl: string;
  domain: string;
  d_sign: string;
  pd: string;
  pd_sign: string;
  ref: string;
  ref_sign: string;
  vType: string;
  vId: string;
  vHash: string;
  activeTranslationId: string;
  skipOpening?: { start: number; stop: number };
  skipEnding?: { start: number; stop: number };
  translations: {
    id: string;
    title: string;
    mediaId: string;
    mediaHash: string;
    mediaType: string;
    episodesCount: number;
    isSubtitles: boolean;
  }[];
  episodes: { number: number; id: string; hash: string; title: string }[];
}

const kodikPageCache: Record<string, { ts: number; data: KodikParsedPage }> = {};
const kodikStreamCache: Record<
  string,
  {
    ts: number;
    raw_720?: string;
    raw_480?: string;
    raw_360?: string;
    hls_720?: string;
    hls_480?: string;
    hls_360?: string;
  }
> = {};

async function parseKodikPlayerPage(pageUrl: string): Promise<KodikParsedPage | null> {
  const normalizedUrl = pageUrl.startsWith('//') ? `https:${pageUrl}` : pageUrl;
  const cached = kodikPageCache[normalizedUrl];
  if (cached && Date.now() - cached.ts < 600_000) {
    return cached.data;
  }

  try {
    const res = await fetch(normalizedUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        Referer: 'https://shikimori.one/',
      },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const html = await res.text();

    const getVar = (name: string) => {
      const m = html.match(new RegExp(`var\\s+${name}\\s*=\\s*["']([^"']+)["']`));
      return m ? m[1] : '';
    };

    const vType = html.match(/vInfo\.type\s*=\s*'([^']+)'/)?.[1] || '';
    const vHash = html.match(/vInfo\.hash\s*=\s*'([^']+)'/)?.[1] || '';
    const vId = html.match(/vInfo\.id\s*=\s*'([^']+)'/)?.[1] || '';
    if (!vType || !vHash || !vId) return null;

    const activeTranslationId = getVar('translationId') || '';
    const activeTranslationTitle = decodeHtmlEntities(getVar('translationTitle') || 'Озвучка');
    const rawSkip = html.match(/parseSkipButton\("([^"]+)"/)?.[1] || '';
    const skipParsed = parseKodikSkipRanges(rawSkip);

    const translationsMap = new Map<string, KodikParsedPage['translations'][number]>();
    const transBoxMatch = html.match(
      /<div class="(?:serial|movie)-translations-box">[\s\S]*?<select[^>]*>([\s\S]*?)<\/select>/i
    );
    if (transBoxMatch) {
      const optTags = transBoxMatch[1].match(/<option\b[^>]*>/gi) || [];
      for (const tag of optTags) {
        const id = extractHtmlAttr(tag, 'data-id') || extractHtmlAttr(tag, 'value');
        const mediaId = extractHtmlAttr(tag, 'data-media-id');
        const mediaHash = extractHtmlAttr(tag, 'data-media-hash');
        const mediaType = extractHtmlAttr(tag, 'data-media-type') || 'serial';
        const title = decodeHtmlEntities(extractHtmlAttr(tag, 'data-title') || `Озвучка ${id}`);
        const episodesCount = parseInt(extractHtmlAttr(tag, 'data-episode-count') || '1', 10) || 1;
        const tType = extractHtmlAttr(tag, 'data-translation-type');
        if (id && mediaId && mediaHash && !translationsMap.has(id)) {
          translationsMap.set(id, {
            id,
            title,
            mediaId,
            mediaHash,
            mediaType,
            episodesCount,
            isSubtitles: tType === 'subtitles' || /субтитр|subtitles/i.test(title),
          });
        }
      }
    }

    if (translationsMap.size === 0 && activeTranslationId) {
      const urlParts = normalizedUrl.match(/\/(serial|video)\/(\d+)\/([a-f0-9]+)/i);
      if (urlParts) {
        translationsMap.set(activeTranslationId, {
          id: activeTranslationId,
          title: activeTranslationTitle,
          mediaType: urlParts[1],
          mediaId: urlParts[2],
          mediaHash: urlParts[3],
          episodesCount: 1,
          isSubtitles: /субтитр|subtitles/i.test(activeTranslationTitle),
        });
      }
    }

    const episodesMap = new Map<number, { number: number; id: string; hash: string; title: string }>();
    const seriesBoxMatch = html.match(
      /<div class="serial-series-box">[\s\S]*?<select[^>]*>([\s\S]*?)<\/select>/i
    );
    if (seriesBoxMatch) {
      const epTags = seriesBoxMatch[1].match(/<option\b[^>]*>/gi) || [];
      for (const tag of epTags) {
        const epNum = parseInt(extractHtmlAttr(tag, 'value'), 10);
        const epId = extractHtmlAttr(tag, 'data-id');
        const epHash = extractHtmlAttr(tag, 'data-hash');
        const epTitle = decodeHtmlEntities(extractHtmlAttr(tag, 'data-title') || `Серия ${epNum}`);
        if (epNum >= 1 && epId && epHash && !episodesMap.has(epNum)) {
          episodesMap.set(epNum, {
            number: epNum,
            id: epId,
            hash: epHash,
            title: epTitle || `Серия ${epNum}`,
          });
        }
      }
    }

    if (episodesMap.size === 0) {
      episodesMap.set(1, {
        number: 1,
        id: vId,
        hash: vHash,
        title: vType === 'video' ? 'Полный фильм' : 'Серия 1',
      });
    }

    const data: KodikParsedPage = {
      pageUrl: normalizedUrl,
      domain: getVar('domain') || 'shikimori.one',
      d_sign: getVar('d_sign'),
      pd: getVar('pd') || 'kodikplayer.com',
      pd_sign: getVar('pd_sign'),
      ref: getVar('ref') || 'https://shikimori.one/',
      ref_sign: getVar('ref_sign'),
      vType,
      vId,
      vHash,
      activeTranslationId,
      skipOpening: skipParsed.opening,
      skipEnding: skipParsed.ending,
      translations: Array.from(translationsMap.values()),
      episodes: Array.from(episodesMap.values()).sort((a, b) => a.number - b.number),
    };

    kodikPageCache[normalizedUrl] = { ts: Date.now(), data };
    return data;
  } catch {
    return null;
  }
}

async function fetchKodikCleanStreams(
  pageMeta: KodikParsedPage,
  itemType: string,
  itemId: string,
  itemHash: string
) {
  const cacheKey = `${itemType}:${itemId}:${itemHash}`;
  const cached = kodikStreamCache[cacheKey];
  if (cached && Date.now() - cached.ts < 900_000) {
    return cached;
  }

  try {
    const form = new URLSearchParams({
      d: pageMeta.domain,
      d_sign: pageMeta.d_sign,
      pd: pageMeta.pd,
      pd_sign: pageMeta.pd_sign,
      ref: pageMeta.ref,
      ref_sign: pageMeta.ref_sign,
      bad_user: 'false',
      cdn_is_working: 'true',
      type: itemType,
      id: itemId,
      hash: itemHash,
    });

    const ftorRes = await fetch('https://kodikplayer.com/ftor', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
        'X-Requested-With': 'XMLHttpRequest',
        Referer: pageMeta.pageUrl,
        Origin: 'https://kodikplayer.com',
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
      },
      body: form.toString(),
      signal: AbortSignal.timeout(4500),
    });

    if (!ftorRes.ok) return null;
    const ftor: any = await ftorRes.json();

    // Intentionally discard ftor.vast, ftor.reserve_vast, and ftor.advert_script — only keep clean video links
    const links = ftor?.links || {};
    const raw_720 = decodeKodikLink(links['720']?.[0]?.src);
    const raw_480 = decodeKodikLink(links['480']?.[0]?.src);
    const raw_360 = decodeKodikLink(links['360']?.[0]?.src);

    const wrapHls = (raw?: string) =>
      raw && isAllowedKodikMediaUrl(raw)
        ? `/api/player/hls?st=${encodeURIComponent(signKodikStreamToken(raw))}`
        : undefined;

    const entry = {
      ts: Date.now(),
      raw_720,
      raw_480,
      raw_360,
      hls_720: wrapHls(raw_720),
      hls_480: wrapHls(raw_480),
      hls_360: wrapHls(raw_360),
    };

    kodikStreamCache[cacheKey] = entry;
    return entry;
  } catch {
    return null;
  }
}

// Signed HLS playlist proxy: serves pure ad-free video manifests from Kodik CDN with rewritten signed segment URLs
app.get('/api/player/hls', async (req, res) => {
  const st = typeof req.query.st === 'string' ? req.query.st.trim() : '';
  const targetUrl = st ? verifyKodikStreamToken(st) : null;
  if (!targetUrl) {
    res.status(403).send('Invalid or expired stream token');
    return;
  }

  try {
    const upstream = await fetch(targetUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        Referer: 'https://kodikplayer.com/',
      },
      signal: AbortSignal.timeout(10_000),
    });
    if (!upstream.ok) {
      res.status(upstream.status === 404 ? 404 : 502).send('Stream unavailable');
      return;
    }

    const rawText = await upstream.text();
    const lines = rawText.split(/\r?\n/);
    const rewritten: string[] = [];

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) {
        rewritten.push(line);
        continue;
      }
      if (trimmed.startsWith('#')) {
        // Rewrite URI="..." inside EXT-X-KEY / EXT-X-MAP / EXT-X-MEDIA tags if present
        const updated = line.replace(/URI="([^"]+)"/g, (_m, relUri) => {
          try {
            const abs = new URL(relUri, targetUrl).toString();
            if (!isAllowedKodikMediaUrl(abs)) return `URI="${relUri}"`;
            const signed = signKodikStreamToken(abs);
            const route = /\.m3u8(\?|$)/i.test(abs) ? '/api/player/hls' : '/api/player/seg';
            return `URI="${route}?st=${encodeURIComponent(signed)}"`;
          } catch {
            return `URI="${relUri}"`;
          }
        });
        rewritten.push(updated);
        continue;
      }

      try {
        const abs = new URL(trimmed, targetUrl).toString();
        if (!isAllowedKodikMediaUrl(abs)) {
          rewritten.push(line);
          continue;
        }
        const signed = signKodikStreamToken(abs);
        if (/\.m3u8(\?|$)/i.test(abs)) {
          rewritten.push(`/api/player/hls?st=${encodeURIComponent(signed)}`);
        } else {
          rewritten.push(`/api/player/seg?st=${encodeURIComponent(signed)}`);
        }
      } catch {
        rewritten.push(line);
      }
    }

    res.setHeader('Content-Type', 'application/vnd.apple.mpegurl; charset=utf-8');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(rewritten.join('\n'));
  } catch {
    if (!res.headersSent) res.status(502).send('Upstream error');
  }
});

// Signed HLS segment proxy: streams clean .ts chunks from Kodik CDN without CORS blocks
app.get('/api/player/seg', async (req, res) => {
  const st = typeof req.query.st === 'string' ? req.query.st.trim() : '';
  const targetUrl = st ? verifyKodikStreamToken(st) : null;
  if (!targetUrl) {
    res.status(403).end();
    return;
  }

  try {
    const upstream = await fetch(targetUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
        Referer: 'https://kodikplayer.com/',
      },
      signal: AbortSignal.timeout(15_000),
    });
    if (!upstream.ok || !upstream.body) {
      res.status(502).end();
      return;
    }

    const ct = upstream.headers.get('content-type') || 'video/mp2t';
    const len = upstream.headers.get('content-length');
    res.setHeader('Content-Type', ct);
    if (len) res.setHeader('Content-Length', len);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    Readable.fromWeb(upstream.body as any).pipe(res);
  } catch {
    if (!res.headersSent) res.status(502).end();
  }
});

// VIP-only 720p download link generator (uses pure Kodik 720p stream, verified VIP session required)
app.post('/api/player/download-link', async (req, res) => {
  if (!verifySameOriginMutation(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const authUser = getAuthenticatedUserFromRequest(req);
  if (!authUser?.isPremium) {
    res.status(403).json({ error: 'Скачивание видео в 720p доступно только с подпиской VIP.' });
    return;
  }

  const shikimoriId = typeof req.body?.shikimoriId === 'string' ? req.body.shikimoriId.trim() : '';
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : 'Anime';
  const episodeNum = Math.max(1, parseInt(String(req.body?.episode || '1'), 10) || 1);

  const kodikData = await resolveKodik(shikimoriId, title);
  const pageMeta = kodikData?.link ? await parseKodikPlayerPage(kodikData.link) : null;
  let rawStream: string | undefined;
  let qualityLabel = '720p HD';

  if (pageMeta) {
    const targetEp = pageMeta.episodes.find((ep) => ep.number === episodeNum) || pageMeta.episodes[0];
    if (targetEp) {
      const itemType = pageMeta.vType === 'video' ? 'video' : 'seria';
      const streams = await fetchKodikCleanStreams(pageMeta, itemType, targetEp.id, targetEp.hash);
      rawStream = streams?.raw_720 || streams?.raw_480 || streams?.raw_360;
      qualityLabel = streams?.raw_720 ? '720p HD' : streams?.raw_480 ? '480p SD' : '360p';
    }
  }

  if (!rawStream || !isAllowedDownloadUpstream(rawStream)) {
    res.status(404).json({
      error: 'Для этой серии пока недоступен файл для скачивания в 720p.',
    });
    return;
  }

  const safeTitle =
    (title || 'Anime')
      .replace(/[^\p{L}\p{N}_\- ]+/gu, '')
      .trim()
      .slice(0, 50) || 'Anime';
  const filename = `${safeTitle} - Ep ${episodeNum} (720p).mp4`;

  const dt = signVipDownloadToken({
    accountKey: String(authUser.accountKey),
    streamUrl: rawStream,
    filename,
  });

  res.setHeader('Cache-Control', 'private, no-store');
  res.json({
    ok: true,
    quality: qualityLabel,
    filename,
    downloadUrl: `/api/player/download?dt=${encodeURIComponent(dt)}`,
  });
});

// VIP-only 720p MP4 file downloader (verifies signed download token + active VIP subscription)
app.get('/api/player/download', async (req, res) => {
  const dt = typeof req.query.dt === 'string' ? req.query.dt.trim() : '';
  const tokenData = dt ? verifyVipDownloadToken(dt) : null;
  const authUser = getAuthenticatedUserFromRequest(req);

  const hasValidTokenVip = Boolean(tokenData && isAccountVipActive(tokenData.accountKey));
  if (
    !tokenData ||
    (!hasValidTokenVip && !authUser?.isPremium) ||
    !isAllowedDownloadUpstream(tokenData.streamUrl)
  ) {
    res.status(403).json({ error: 'VIP subscription required for 720p download' });
    return;
  }

  const encodedFilename = encodeURIComponent(tokenData.filename);
  res.setHeader('Content-Type', 'video/mp4');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="episode.mp4"; filename*=UTF-8''${encodedFilename}`
  );
  res.setHeader('Cache-Control', 'private, no-store');

  const ff = spawn('ffmpeg', [
    '-y',
    '-hide_banner',
    '-loglevel',
    'error',
    '-headers',
    'Referer: https://kodikplayer.com/\r\n',
    '-i',
    tokenData.streamUrl,
    '-c',
    'copy',
    '-bsf:a',
    'aac_adtstoasc',
    '-movflags',
    'frag_keyframe+empty_moov',
    '-f',
    'mp4',
    'pipe:1',
  ]);

  ff.stdout.pipe(res);

  ff.on('error', () => {
    if (!res.headersSent) res.status(502).end();
    else res.end();
  });

  ff.on('close', (code) => {
    if (code !== 0 && !res.headersSent) {
      res.status(502).end();
    } else if (!res.writableEnded) {
      res.end();
    }
  });

  req.on('close', () => {
    if (!ff.killed) ff.kill('SIGKILL');
  });
});

// Video Player Resolver Endpoint: Uses ONLY Kodik API (all voiceovers), strips ads on server
app.get('/api/player/resolve', async (req, res) => {
  const {
    id,
    title,
    episode = '1',
    shikimoriId: qShikimori,
    translationMediaId,
    translationMediaHash,
    translationMediaType,
  } = req.query;

  // NEVER trust any ?premium=... client parameter; derive VIP status strictly from signed session on server
  const authUser = getAuthenticatedUserFromRequest(req);
  const isPremium = Boolean(authUser?.isPremium);

  const anime = animeCatalog.find(
    (a) => a.id === id || a.title === title || a.shikimoriId === qShikimori
  );
  const episodeNum = Math.max(1, parseInt(episode as string, 10) || 1);
  const shikimoriId =
    (qShikimori as string) ||
    anime?.shikimoriId ||
    (typeof id === 'string' && id.startsWith('shiki_') ? id.replace('shiki_', '') : '');

  // Fetch live Shikimori details if not in static seed catalog so episode count & title are accurate
  let liveMeta: any = null;
  if (!anime && shikimoriId && /^\d+$/.test(shikimoriId)) {
    if (shikimoriDetailsCache[shikimoriId]) {
      liveMeta = shikimoriDetailsCache[shikimoriId];
    } else {
      try {
        const gRes = await fetch('https://shikimori.io/api/graphql', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'User-Agent': 'MB-UNIVERSE/3.0' },
          body: JSON.stringify({
            query: `{ animes(ids: "${shikimoriId}") { id russian name episodes episodesAired } }`,
          }),
          signal: AbortSignal.timeout(2500),
        });
        if (gRes.ok) {
          const gd = await gRes.json();
          if (gd?.data?.animes?.[0]) {
            liveMeta = gd.data.animes[0];
            shikimoriDetailsCache[shikimoriId] = liveMeta;
          }
        }
      } catch {
        // ignore metadata lookup failure
      }
    }
  }

  const targetTitle = (anime?.title || liveMeta?.russian || liveMeta?.name || title || 'Аниме') as string;

  // Check if user requested a specific Kodik voiceover/translation (strictly validated)
  const reqMediaId =
    typeof translationMediaId === 'string' && /^\d+$/.test(translationMediaId)
      ? translationMediaId
      : '';
  const reqMediaHash =
    typeof translationMediaHash === 'string' && /^[a-f0-9]+$/i.test(translationMediaHash)
      ? translationMediaHash
      : '';
  const reqMediaType =
    typeof translationMediaType === 'string' && /^(serial|video)$/i.test(translationMediaType)
      ? translationMediaType.toLowerCase()
      : 'serial';

  let kodikUrl = '';
  if (reqMediaId && reqMediaHash) {
    kodikUrl = `https://kodikplayer.com/${reqMediaType}/${reqMediaId}/${reqMediaHash}/720p`;
  } else {
    const kodikData = await resolveKodik(shikimoriId, targetTitle);
    kodikUrl =
      kodikData?.link ||
      (shikimoriId
        ? `https://kodikplayer.com/find-player?shikimoriID=${encodeURIComponent(shikimoriId)}`
        : `https://kodikplayer.com/find-player?title=${encodeURIComponent(targetTitle)}`);
  }

  // Extract pure HLS streams ONLY for active VIP users (VIP removes ads; standard users get regular player)
  const pageMeta =
    kodikUrl.includes('/serial/') || kodikUrl.includes('/video/')
      ? await parseKodikPlayerPage(kodikUrl)
      : null;

  let activeStreams: Awaited<ReturnType<typeof fetchKodikCleanStreams>> = null;
  let activeEpObj = pageMeta?.episodes.find((ep) => ep.number === episodeNum);
  if (!activeEpObj && pageMeta && pageMeta.vType === 'video') {
    activeEpObj = pageMeta.episodes[0];
  }

  if (isPremium && pageMeta && activeEpObj) {
    const itemType = pageMeta.vType === 'video' ? 'video' : 'seria';
    activeStreams = await fetchKodikCleanStreams(pageMeta, itemType, activeEpObj.id, activeEpObj.hash);
  }

  const pageMaxEp = pageMeta
    ? pageMeta.episodes.reduce((max, ep) => Math.max(max, ep.number), 0)
    : 0;

  const totalEpisodes = Math.max(
    anime?.episodesCount ||
      anime?.currentEpisodes ||
      Number(liveMeta?.episodes) ||
      Number(liveMeta?.episodesAired) ||
      pageMaxEp ||
      12,
    pageMaxEp
  );

  const pageEpMap = new Map<number, { number: number; id: string; hash: string; title: string }>();
  if (pageMeta) {
    for (const ep of pageMeta.episodes) pageEpMap.set(ep.number, ep);
  }

  const episodes = Array.from({ length: Math.min(totalEpisodes, 1500) }, (_, i) => {
    const num = i + 1;
    const pEp = pageEpMap.get(num);
    const isRequestedEp = num === episodeNum || (pageMeta?.vType === 'video' && num === 1);
    return {
      number: num,
      title: pEp?.title || `Серия ${num}`,
      duration: '24 мин.',
      ...(isPremium && isRequestedEp && activeStreams?.hls_720 ? { hls_720: activeStreams.hls_720 } : {}),
      ...(isPremium && isRequestedEp && activeStreams?.hls_480 ? { hls_480: activeStreams.hls_480 } : {}),
      ...(isPremium && isRequestedEp && activeStreams?.hls_360 ? { hls_360: activeStreams.hls_360 } : {}),
      ...(isPremium && pageMeta?.skipOpening ? { opening: pageMeta.skipOpening } : {}),
      ...(isPremium && pageMeta?.skipEnding ? { ending: pageMeta.skipEnding } : {}),
    };
  });

  const hasCleanStream = Boolean(
    isPremium && (activeStreams?.hls_720 || activeStreams?.hls_480 || activeStreams?.hls_360)
  );

  res.setHeader('Cache-Control', 'private, no-store');
  res.json({
    animeId: anime?.id || id,
    shikimoriId,
    title: targetTitle,
    currentEpisode: episodeNum,
    totalEpisodes,
    isPremium,
    canDownload720: isPremium,
    activeTranslationId: pageMeta?.activeTranslationId || '',
    translations: pageMeta?.translations || [],
    sources: [
      {
        id: 'main',
        name: hasCleanStream
          ? '🛡️ VIP Плеер (Все озвучки • Без рекламы)'
          : 'HD Плеер (Все озвучки)',
        type: hasCleanStream ? 'vip_hls' : 'kodik',
        embedUrl: kodikUrl,
        quality: '720p HD',
        isDefault: true,
        description: hasCleanStream
          ? 'Чистый видеопоток без рекламы для VIP'
          : 'Стандартный плеер с выбором озвучек',
      },
    ],
    episodes,
  });
});

function normalizeRuSearch(s: string): string {
  return s.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
}

function searchLocalCatalogMatches(q: string) {
  const norm = normalizeRuSearch(q);
  if (!norm) return [];
  const tokens = norm.split(' ').filter(Boolean);
  return animeCatalog
    .filter((a) => {
      const hay = normalizeRuSearch(
        `${a.title} ${a.titleRomaji || ''} ${(a.genres || []).join(' ')} ${a.studio || ''}`
      );
      return hay.includes(norm) || tokens.every((t) => hay.includes(t));
    })
    .slice(0, 10);
}

async function queryShikimoriRestSearch(q: string, limit = 15) {
  const r = await fetch(
    `https://shikimori.io/api/animes?search=${encodeURIComponent(q)}&limit=${limit}&order=popularity&censored=true`,
    {
      headers: { 'User-Agent': 'MB-UNIVERSE/3.0' },
      signal: AbortSignal.timeout(4500),
    }
  );
  if (!r.ok) return [];
  const data = await r.json();
  if (!Array.isArray(data)) return [];
  return data.map(mapShikimoriAnime);
}

async function performHybridRussianSearch(q: string, limit = 18) {
  const localMatches = searchLocalCatalogMatches(q);
  const [gqlRes, restRes] = await Promise.allSettled([
    queryShikimoriGraphQL({ search: q, limit, order: 'popularity' }),
    queryShikimoriRestSearch(q, limit),
  ]);

  let remote: any[] = [];
  if (gqlRes.status === 'fulfilled') remote = remote.concat(gqlRes.value);
  if (restRes.status === 'fulfilled') remote = remote.concat(restRes.value);

  // Filter out music clips/PV noise unless user specifically asked for them
  const isAskingClip = /(клип|pv|cm|реклам)/i.test(q);
  if (!isAskingClip) {
    remote = remote.filter((a) => !/(клип|\bpv\b|\bcm\b)/i.test(String(a.title || '')));
  }

  // Fallback to AniList only for Latin queries (AniList does not index Russian Cyrillic)
  if (remote.length === 0 && !/[а-яА-ЯёЁ]/.test(q)) {
    try {
      remote = await queryAniListGraphQL({ search: q, perPage: limit });
    } catch {
      remote = [];
    }
  }

  const normQ = normalizeRuSearch(q);
  const merged = [...localMatches, ...remote];
  const dedupMap = new Map<string, any>();
  for (const item of merged) {
    const k = String(item.shikimoriId || item.id);
    if (!dedupMap.has(k)) {
      dedupMap.set(k, item);
    }
  }

  // Score Russian title accuracy so exact/prefix Russian matches appear right at the top
  return Array.from(dedupMap.values())
    .sort((a, b) => {
      const aTitle = normalizeRuSearch(String(a.title || ''));
      const bTitle = normalizeRuSearch(String(b.title || ''));
      const aScore =
        (aTitle === normQ ? 100 : aTitle.startsWith(normQ) ? 60 : aTitle.includes(normQ) ? 30 : 0) +
        (a.type === 'ТВ Сериал' ? 10 : 0);
      const bScore =
        (bTitle === normQ ? 100 : bTitle.startsWith(normQ) ? 60 : bTitle.includes(normQ) ? 30 : 0) +
        (b.type === 'ТВ Сериал' ? 10 : 0);
      return bScore - aScore;
    })
    .slice(0, limit);
}

// External Search across 15,000+ anime with Russian & Romaji support
app.get('/api/anime/external-search', async (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  if (!q) {
    res.json({ animes: [] });
    return;
  }

  try {
    const animes = await performHybridRussianSearch(q, 18);
    res.json({ animes });
  } catch {
    res.json({ animes: searchLocalCatalogMatches(q) });
  }
});

function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function getAnimeUniqueKey(a: any): string {
  return String(a?.shikimoriId || a?.id || a?.title || '');
}

function isGoodHomeCard(a: any): boolean {
  if (!a || !a.title || a.title === 'Аниме') return false;
  if (!a.poster || a.poster === '/api/img') return false;
  if (/(рекап|recap|\bcm\b|\bpv\b)/i.test(a.title)) return false;
  if (typeof a.rating === 'number' && a.rating < 6.0) return false;
  return true;
}

// Home Feed endpoint: 6 featured hero items + 6 big distinct randomized non-overlapping rows (huge Home selection)
app.get('/api/anime/home-feed', async (_req, res) => {
  const ongoingPage = 1 + Math.floor(Math.random() * 3);
  const randomPopPage1 = 1 + Math.floor(Math.random() * 22);
  const randomPopPage2 = 1 + Math.floor(Math.random() * 35);
  const randomRankPage1 = 1 + Math.floor(Math.random() * 20);
  const randomRankPage2 = 1 + Math.floor(Math.random() * 32);

  const [ongoingRes, popRes1, popRes2, rankRes1, rankRes2] = await Promise.allSettled([
    queryShikimoriGraphQL({ page: ongoingPage, limit: 35, status: 'ongoing', kind: 'tv', order: 'popularity' }),
    queryShikimoriGraphQL({ page: randomPopPage1, limit: 40, kind: 'tv', order: 'popularity' }),
    queryShikimoriGraphQL({ page: randomPopPage2, limit: 40, kind: 'tv', order: 'popularity' }),
    queryShikimoriGraphQL({ page: randomRankPage1, limit: 40, kind: 'tv', order: 'ranked' }),
    queryShikimoriGraphQL({ page: randomRankPage2, limit: 40, kind: 'tv', order: 'ranked' }),
  ]);

  const ongoingPool: any[] = ongoingRes.status === 'fulfilled' ? ongoingRes.value : [];
  let popPool: any[] = [
    ...(popRes1.status === 'fulfilled' ? popRes1.value : []),
    ...(popRes2.status === 'fulfilled' ? popRes2.value : []),
  ];
  let rankPool: any[] = [
    ...(rankRes1.status === 'fulfilled' ? rankRes1.value : []),
    ...(rankRes2.status === 'fulfilled' ? rankRes2.value : []),
  ];

  // AniList backup if external feed returns few results
  if (ongoingPool.length === 0 && popPool.length < 20 && rankPool.length < 20) {
    try {
      const [aniPop, aniTop] = await Promise.all([
        queryAniListGraphQL({ page: 1 + Math.floor(Math.random() * 15), perPage: 35, sort: 'POPULARITY_DESC' }),
        queryAniListGraphQL({ page: 1 + Math.floor(Math.random() * 15), perPage: 35, sort: 'SCORE_DESC' }),
      ]);
      popPool = [...popPool, ...aniPop];
      rankPool = [...rankPool, ...aniTop];
    } catch {
      // keep local catalog fallback
    }
  }

  const usedKeys = new Set<string>();
  const takeUnique = (candidates: any[], count: number): any[] => {
    const picked: any[] = [];
    for (const item of candidates) {
      const key = getAnimeUniqueKey(item);
      if (!key || usedKeys.has(key)) continue;
      usedKeys.add(key);
      picked.push(item);
      if (picked.length >= count) break;
    }
    return picked;
  };

  const featured = takeUnique(shuffleArray(animeCatalog), 6);

  const localOngoing = shuffleArray(animeCatalog.filter((a) => a.isOngoing || a.status === 'Онгоинг'));
  const localRest = shuffleArray(animeCatalog);

  const goodOngoing = shuffleArray(ongoingPool.filter(isGoodHomeCard));
  const goodPop = shuffleArray(popPool.filter(isGoodHomeCard));
  const goodRank = shuffleArray(rankPool.filter(isGoodHomeCard));

  const actionPool = shuffleArray(
    [...goodPop, ...goodRank, ...localRest].filter((a) =>
      Array.isArray(a.genres) && a.genres.some((g: string) => /экшен|фэнтези|приключ|action|fantasy/i.test(g))
    )
  );
  const dramaPool = shuffleArray(
    [...goodRank, ...goodPop, ...localRest].filter((a) =>
      Array.isArray(a.genres) && a.genres.some((g: string) => /драма|романт|комед|триллер|drama|romance/i.test(g))
    )
  );

  const row1 = takeUnique([...goodOngoing, ...localOngoing, ...goodPop], 22);
  const row2 = takeUnique([...goodPop, ...localRest], 22);
  const row3 = takeUnique([...goodRank, ...localRest], 22);
  const row4 = takeUnique([...actionPool, ...goodPop, ...localRest], 22);
  const row5 = takeUnique([...dramaPool, ...goodRank, ...localRest], 22);
  const row6 = takeUnique(shuffleArray([...goodPop, ...goodRank, ...goodOngoing, ...localRest]), 24);

  res.json({
    featured,
    row1,
    row2,
    row3,
    row4,
    row5,
    row6,
  });
});

// Hero Epic GIF-Video Moment Resolver (Widescreen, full-FPS MP4 GIF-videos via Tenor + proxy, with GIF fallback)
const heroGifCache = new Map<
  string,
  { ts: number; items: { mediaUrl: string; mediaType: 'video' | 'gif'; durationMs: number; source: string }[] }
>();

const HERO_GIF_QUERIES: Record<string, { queries: string[]; keywords: string[] }> = {
  '59193': {
    queries: ['mushoku-tensei-fight', 'mushoku-tensei-orsted-rudeus'],
    keywords: ['mushoku', 'rudeus', 'eris', 'orsted', 'paul', 'sylphy', 'roxy'],
  },
  '61469': {
    queries: ['jojo-bizarre-adventure-fight', 'jotaro-dio-jojo'],
    keywords: ['jojo', 'jotaro', 'dio', 'giorno', 'star-platinum', 'stand', 'steel-ball', 'johnny', 'gyro'],
  },
  '56784': {
    queries: ['bleach-tybw-fight', 'bleach-bankai-fight'],
    keywords: ['bleach', 'ichigo', 'bankai', 'kenpachi', 'aizen', 'mayuri', 'byakuya', 'yamamoto', 'rukia'],
  },
  '62542': {
    queries: ['grand-blue-anime', 'grand-blue-diving-anime'],
    keywords: ['grand', 'blue', 'iori', 'kohei', 'chisa'],
  },
  '1735': {
    queries: ['naruto-shippuden-fight', 'naruto-sasuke-fight'],
    keywords: ['naruto', 'sasuke', 'madara', 'itachi', 'kakashi', 'pain', 'minato', 'obito'],
  },
  '52991': {
    queries: ['sousou-no-frieren-fight', 'frieren-magic-anime'],
    keywords: ['frieren', 'fern', 'stark', 'zoltraak', 'himmel', 'serie'],
  },
  '31240': {
    queries: ['rezero-anime-fight', 're-zero-subaru-emilia'],
    keywords: ['rezero', 're-zero', 'subaru', 'rem', 'emilia', 'garfiel', 'reinhard', 'julius'],
  },
  '21': {
    queries: ['one-piece-gear-5-fight', 'one-piece-luffy-zoro-fight'],
    keywords: ['one-piece', 'luffy', 'zoro', 'kaido', 'gear-5', 'shanks', 'sanji'],
  },
  '62076': {
    queries: ['super-no-ura-de-yani-suu-futari', 'smoking-behind-the-supermarket'],
    keywords: ['super', 'smoking', 'sasaki', 'yamada', 'tayama'],
  },
  '1535': {
    queries: ['death-note-light-yagami-epic', 'death-note-l-ryuk-anime'],
    keywords: ['death-note', 'light-yagami', 'yagami', 'ryuk', 'kira', 'lawliet'],
  },
  '16498': {
    queries: ['attack-on-titan-levi-fight', 'attack-on-titan-eren-fight'],
    keywords: ['attack-on-titan', 'aot', 'shingeki', 'levi', 'eren', 'mikasa', 'titan'],
  },
  '40748': {
    queries: ['jujutsu-kaisen-fight', 'jujutsu-kaisen-domain-expansion'],
    keywords: ['jujutsu', 'gojo', 'sukuna', 'yuji', 'itadori', 'megumi', 'yuta', 'domain'],
  },
  '57334': {
    queries: ['dandadan-fight', 'dandadan-okarun-anime'],
    keywords: ['dandadan', 'okarun', 'momo', 'ayase', 'seiko', 'turbo'],
  },
  '52299': {
    queries: ['solo-leveling-fight', 'solo-leveling-arise-fight'],
    keywords: ['solo-leveling', 'jinwoo', 'jin-woo', 'jingwoo', 'igris', 'beru', 'arise'],
  },
  '37430': {
    queries: ['tensura-rimuru-fight', 'that-time-i-got-reincarnated-as-a-slime-fight'],
    keywords: ['rimuru', 'tensura', 'slime', 'tempest', 'diablo', 'veldora'],
  },
  '44511': {
    queries: ['chainsaw-man-denji-fight', 'chainsaw-man-anime'],
    keywords: ['chainsaw', 'denji', 'makima', 'aki', 'power', 'pochita'],
  },
  '38000': {
    queries: ['demon-slayer-tanjiro-fight', 'kimetsu-no-yaiba-fight'],
    keywords: ['demon-slayer', 'tanjiro', 'zenitsu', 'rengoku', 'tengen', 'kimetsu', 'akaza', 'nezuko'],
  },
};

function cleanRomajiForSearch(raw: string): string {
  return raw
    .replace(/\b(\d+(st|nd|rd|th)?\s*season|season\s*\d+|part\s*\d+|cour\s*\d+|iii|ii|iv|v)\b/gi, '')
    .replace(/\s+\d+$/g, '')
    .replace(/[:\-–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const ALLOWED_HERO_MEDIA_HOSTS = new Set([
  'media.tenor.com',
  'media1.tenor.com',
  'c.tenor.com',
]);

function toHeroProxyUrl(rawUrl: string): string {
  return `/api/media-proxy?url=${encodeURIComponent(rawUrl)}`;
}

app.get('/api/media-proxy', async (req, res) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url.trim() : '';
  if (!rawUrl) {
    res.status(400).end();
    return;
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    res.status(400).end();
    return;
  }

  if (parsed.protocol !== 'https:' || !ALLOWED_HERO_MEDIA_HOSTS.has(parsed.hostname)) {
    res.status(403).end();
    return;
  }

  try {
    const reqHeaders: Record<string, string> = {
      'User-Agent': 'MB-UNIVERSE/3.0',
    };
    if (typeof req.headers.range === 'string' && req.headers.range.startsWith('bytes=')) {
      reqHeaders.Range = req.headers.range;
    }

    const upstream = await fetch(parsed.toString(), {
      headers: reqHeaders,
      signal: AbortSignal.timeout(12000),
    });

    if (!upstream.ok && upstream.status !== 206) {
      res.status(upstream.status).end();
      return;
    }

    res.status(upstream.status);
    const forwardHeaders = ['content-type', 'content-length', 'content-range', 'accept-ranges', 'cache-control'];
    for (const h of forwardHeaders) {
      const val = upstream.headers.get(h);
      if (val) res.setHeader(h, val);
    }
    if (!upstream.headers.get('cache-control')) {
      res.setHeader('Cache-Control', 'public, max-age=3600');
    }

    if (upstream.body) {
      Readable.fromWeb(upstream.body as any).pipe(res);
    } else {
      res.end();
    }
  } catch {
    if (!res.headersSent) res.status(502).end();
  }
});

interface TenorGifCandidate {
  url: string;
  mediaType: 'video' | 'gif';
  duration: number;
  width: number;
  height: number;
  size: number;
  text: string;
  score: number;
}

const TENOR_JUNK_REGEX =
  /(meme|diddy|troll|roblox|minecraft|fortnite|caption|subtitles|funny|chibi|crying|blush|hug|kiss|ship|sigma|phonk|tiktok|amv|capcut|reaction|tobias|cosplay|parody|live-action|gif-maker)/;
const TENOR_EPIC_REGEX =
  /(fight|vs|battle|domain|bankai|gear|magic|slash|clash|power|aura|explosion|ultimate|awakening|arise|transform|sword|final|epic|scene|sakuga|action|orsted|sukuna|gojo|levi|akaza|madara|ichigo|jotaro|dio|jinwoo|jingwoo|okarun|frieren|rimuru|tanjiro|denji|luffy)/;

async function fetchTenorStoreResults(slug: string): Promise<any[]> {
  try {
    const res = await fetch(`https://tenor.com/search/${encodeURIComponent(slug)}-gifs`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return [];
    const html = await res.text();
    const m = html.match(/<script[^>]*id="store-cache"[^>]*>([\s\S]*?)<\/script>/);
    if (m?.[1]) {
      const store = JSON.parse(m[1]);
      const searchObj = store?.universal?.search || {};
      const all: any[] = [];
      for (const k of Object.keys(searchObj)) {
        if (Array.isArray(searchObj[k]?.results)) {
          all.push(...searchObj[k].results);
        }
      }
      if (all.length > 0) return all;
    }

    // Regex fallback if Tenor script structure changes
    const clean = html.replace(/\\u002F/g, '/');
    const mp4Matches = [
      ...clean.matchAll(
        /"mp4":\{"url":"(https:\/\/media1?\.tenor\.com\/[^"]+\.mp4)","duration":([0-9.]+),"preview":"[^"]*","dims":\[(\d+),(\d+)\],"size":(\d+)\}/g
      ),
    ];
    return mp4Matches.map((gm) => ({
      content_description: '',
      url: gm[1],
      media_formats: {
        mp4: {
          url: gm[1],
          duration: Number(gm[2]),
          dims: [Number(gm[3]), Number(gm[4])],
          size: Number(gm[5]),
        },
      },
    }));
  } catch {
    return [];
  }
}

app.get('/api/anime/hero-gif', async (req, res) => {
  const title = typeof req.query.title === 'string' ? req.query.title.trim() : '';
  const romaji = typeof req.query.romaji === 'string' ? req.query.romaji.trim() : '';
  const shikimoriId = typeof req.query.shikimoriId === 'string' ? req.query.shikimoriId.trim() : '';
  const index = Math.max(0, parseInt(String(req.query.index || '0'), 10) || 0);

  const cacheKey = `gif_video_v3_${shikimoriId}_${romaji || title}`.toLowerCase();
  const cached = heroGifCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < 3600_000) {
    const picked = cached.items.length > 0 ? cached.items[index % cached.items.length] : null;
    res.json({
      mediaUrl: picked?.mediaUrl || null,
      mediaType: picked?.mediaType || null,
      durationMs: picked?.durationMs || null,
      source: picked?.source || null,
      total: cached.items.length,
      items: cached.items,
    });
    return;
  }

  const override = HERO_GIF_QUERIES[shikimoriId];
  const baseRomaji = cleanRomajiForSearch(romaji || title);
  const stopWords = new Set(['the', 'and', 'for', 'anime', 'no', 'wa', 'ga', 'ni', 'wo', 'to', 'de', 'kara', 'hen', 'movie']);
  const words = baseRomaji
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 2);
  const significantWords = words.filter((w) => w.length >= 3 && !stopWords.has(w));

  const autoSlug = words.slice(0, 4).join('-');
  const shortSlug = words.slice(0, 2).join('-');
  const searchSlugs = Array.from(
    new Set(
      [
        ...(override?.queries || []),
        autoSlug ? `${autoSlug}-fight` : '',
        autoSlug ? `${autoSlug}-anime` : '',
        shortSlug && shortSlug !== autoSlug ? `${shortSlug}-anime-fight` : '',
      ].filter((s) => s.length >= 4)
    )
  );

  const keywords = override?.keywords || significantWords;
  const candidateMap = new Map<string, TenorGifCandidate>();

  for (const slug of searchSlugs) {
    const rawResults = await fetchTenorStoreResults(slug);
    for (const r of rawResults) {
      // Prefer Tenor MP4 (10x smaller, instant 206 streaming, full 24-60 FPS) with GIF fallback
      const mp4Fmt = r?.media_formats?.mp4;
      const gifFmt = r?.media_formats?.gif;
      const fmt = mp4Fmt?.url ? mp4Fmt : gifFmt;
      const mediaType: 'video' | 'gif' = mp4Fmt?.url ? 'video' : 'gif';

      if (!fmt?.url || typeof fmt.url !== 'string' || !Array.isArray(fmt.dims) || fmt.dims.length < 2) continue;
      if (!/^https:\/\/media1?\.tenor\.com\/.+\.(mp4|gif)$/i.test(fmt.url)) continue;

      const width = Number(fmt.dims[0]) || 0;
      const height = Number(fmt.dims[1]) || 0;
      const ratio = width / Math.max(1, height);
      const duration = Number(fmt.duration) || 0;
      const size = Number(fmt.size) || 0;
      const text = `${r.content_description || ''} ${r.url || ''} ${fmt.url}`.toLowerCase();

      // Enforce clean widescreen anime moments (no square/vertical memes, no tiny stickers)
      if (width < 360 || ratio < 1.42 || ratio > 2.65) continue;
      if (duration < 2.0) continue;
      if (mediaType === 'video' && size > 6_000_000) continue;
      if (mediaType === 'gif' && size > 6_000_000) continue;
      if (TENOR_JUNK_REGEX.test(text)) continue;

      const matchesTitle = keywords.length === 0 || keywords.some((kw) => text.includes(kw));
      if (!matchesTitle) continue;

      let score = mediaType === 'video' ? 5 : 0;
      if (TENOR_EPIC_REGEX.test(text)) score += 4;
      if (width >= 480) score += 3;
      if (duration >= 3.2 && duration <= 9.5) score += 2;

      const prev = candidateMap.get(fmt.url);
      if (!prev || score > prev.score) {
        candidateMap.set(fmt.url, { url: fmt.url, mediaType, duration, width, height, size, text, score });
      }
    }

    if (candidateMap.size >= 8) break;
  }

  const ranked = Array.from(candidateMap.values())
    .sort((a, b) => b.score - a.score || b.width - a.width || b.duration - a.duration)
    .slice(0, 8);

  const items = ranked.map((c) => ({
    mediaUrl: toHeroProxyUrl(c.url),
    mediaType: c.mediaType,
    durationMs: Math.min(10000, Math.max(3500, Math.round(c.duration * 1000))),
    source: 'tenor',
  }));

  heroGifCache.set(cacheKey, { ts: Date.now(), items });
  const picked = items.length > 0 ? items[index % items.length] : null;
  res.json({
    mediaUrl: picked?.mediaUrl || null,
    mediaType: picked?.mediaType || null,
    durationMs: picked?.durationMs || null,
    source: picked?.source || null,
    total: items.length,
    items,
  });
});

// Hero Official Trailer Resolver (AniList -> Shikimori -> Jikan, verified embeddable via YouTube oEmbed)
const heroTrailerCache = new Map<
  string,
  { ts: number; mediaType: 'youtube' | null; youtubeId?: string }
>();

function extractYouTubeId(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(trimmed)) return trimmed;
  const m = trimmed.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

async function isYouTubeEmbeddable(ytId: string): Promise<boolean> {
  try {
    const r = await fetch(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${ytId}`)}&format=json`,
      { signal: AbortSignal.timeout(2500) }
    );
    return r.ok;
  } catch {
    return false;
  }
}

app.get('/api/anime/hero-trailer', async (req, res) => {
  const shikimoriId = typeof req.query.shikimoriId === 'string' ? req.query.shikimoriId.trim() : '';
  const title = typeof req.query.title === 'string' ? req.query.title.trim() : '';
  const romaji = typeof req.query.romaji === 'string' ? req.query.romaji.trim() : '';

  const cacheKey = `${shikimoriId}_${romaji || title}`.toLowerCase();
  const cached = heroTrailerCache.get(cacheKey);
  if (cached && Date.now() - cached.ts < 3600_000) {
    res.json({
      mediaType: cached.mediaType,
      youtubeId: cached.youtubeId || null,
    });
    return;
  }

  let youtubeId: string | null = null;

  // 1. Try AniList GraphQL trailer (by MAL/Shikimori ID)
  if (/^\d+$/.test(shikimoriId)) {
    try {
      const aRes = await fetch('https://graphql.anilist.co', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: 'query ($idMal: Int) { Media(idMal: $idMal, type: ANIME) { trailer { id site } } }',
          variables: { idMal: Number(shikimoriId) },
        }),
        signal: AbortSignal.timeout(3000),
      });
      if (aRes.ok) {
        const aJson = await aRes.json();
        const tr = aJson?.data?.Media?.trailer;
        if (tr?.site === 'youtube') {
          const cand = extractYouTubeId(tr.id);
          if (cand && (await isYouTubeEmbeddable(cand))) {
            youtubeId = cand;
          }
        }
      }
    } catch {
      // try next source
    }
  }

  // 2. Try Shikimori /videos API
  if (!youtubeId && /^\d+$/.test(shikimoriId)) {
    try {
      const sRes = await fetch(`https://shikimori.io/api/animes/${shikimoriId}/videos`, {
        headers: { 'User-Agent': 'MB-UNIVERSE/3.0' },
        signal: AbortSignal.timeout(3000),
      });
      if (sRes.ok) {
        const vids = await sRes.json();
        if (Array.isArray(vids)) {
          const sorted = [...vids].sort((a: any, b: any) => (a.kind === 'pv' ? -1 : b.kind === 'pv' ? 1 : 0));
          for (const v of sorted) {
            const cand = extractYouTubeId(v.player_url || v.url);
            if (cand && (await isYouTubeEmbeddable(cand))) {
              youtubeId = cand;
              break;
            }
          }
        }
      }
    } catch {
      // try next source
    }
  }

  // 3. Try Jikan (MAL) /videos API
  if (!youtubeId && /^\d+$/.test(shikimoriId)) {
    try {
      const jRes = await fetch(`https://api.jikan.moe/v4/anime/${shikimoriId}/videos`, {
        signal: AbortSignal.timeout(3000),
      });
      if (jRes.ok) {
        const jJson = await jRes.json();
        const promos = Array.isArray(jJson?.data?.promo) ? jJson.data.promo : [];
        for (const p of promos) {
          const cand = extractYouTubeId(p?.trailer?.youtube_id || p?.trailer?.embed_url || p?.trailer?.url);
          if (cand && (await isYouTubeEmbeddable(cand))) {
            youtubeId = cand;
            break;
          }
        }
      }
    } catch {
      // ignore
    }
  }

  heroTrailerCache.set(cacheKey, {
    ts: Date.now(),
    mediaType: youtubeId ? 'youtube' : null,
    youtubeId: youtubeId || undefined,
  });

  res.json({
    mediaType: youtubeId ? 'youtube' : null,
    youtubeId: youtubeId || null,
  });
});

// Full 15,000+ Anime Catalog endpoint with live pagination, search, category & filters
app.get('/api/anime/catalog', async (req, res) => {
  const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
  const limit = Math.min(50, Math.max(10, parseInt(String(req.query.limit || '30'), 10) || 30));
  const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';
  const status = typeof req.query.status === 'string' ? req.query.status : 'Все';
  const genre = typeof req.query.genre === 'string' ? req.query.genre : 'Все';
  const sortBy = typeof req.query.sortBy === 'string' ? req.query.sortBy : 'popularity';
  const category = typeof req.query.category === 'string' ? req.query.category : 'all';

  const cacheKey = `${page}_${limit}_${search}_${status}_${genre}_${sortBy}_${category}`;
  const cached = catalogCache[cacheKey];
  if (cached && Date.now() - cached.ts < 300_000) {
    res.json(cached.data);
    return;
  }

  let shikiStatus: string | undefined;
  if (status === 'Онгоинг' || category === 'ongoing') shikiStatus = 'ongoing';
  else if (status === 'Вышел') shikiStatus = 'released';
  else if (status === 'Анонс') shikiStatus = 'anons';

  let shikiOrder = 'popularity';
  if (sortBy === 'rating' || category === 'season') shikiOrder = 'ranked';
  else if (sortBy === 'year') shikiOrder = 'aired_on';

  const shikiGenre = genre !== 'Все' ? GENRE_NAME_TO_SHIKIMORI_ID[genre] : undefined;

  let remoteAnimes: any[] = [];
  if (search && page === 1 && !shikiStatus && !shikiGenre) {
    try {
      remoteAnimes = await performHybridRussianSearch(search, limit);
    } catch {
      remoteAnimes = searchLocalCatalogMatches(search);
    }
  } else {
    try {
      remoteAnimes = await queryShikimoriGraphQL({
        page,
        limit,
        search: search || undefined,
        status: shikiStatus,
        genre: shikiGenre,
        order: shikiOrder,
      });
      if (search && remoteAnimes.length === 0) {
        remoteAnimes = await queryShikimoriRestSearch(search, limit);
      }
    } catch (e) {
      console.warn('Shikimori GraphQL catalog fallback:', e);
      try {
        if (search) {
          remoteAnimes = await queryShikimoriRestSearch(search, limit);
        } else {
          remoteAnimes = await queryAniListGraphQL({
            page,
            perPage: limit,
            search: undefined,
            sort: sortBy === 'rating' ? 'SCORE_DESC' : sortBy === 'year' ? 'START_DATE_DESC' : 'POPULARITY_DESC',
          });
        }
      } catch {
        remoteAnimes = [];
      }
    }
  }

  let combined = remoteAnimes;

  // On page 1 with no search/genre/status filters, merge curated featured picks first (deduplicated)
  if (page === 1 && !search && genre === 'Все' && status === 'Все' && category === 'all') {
    const seenShiki = new Set(animeCatalog.map((a) => String(a.shikimoriId)));
    const extra = remoteAnimes.filter((a) => !seenShiki.has(String(a.shikimoriId)));
    combined = [...animeCatalog, ...extra];
  } else if (remoteAnimes.length === 0) {
    // Offline/rate-limit safety fallback to local curated catalog filtered locally
    let local = [...animeCatalog];
    if (search) {
      local = searchLocalCatalogMatches(search);
    }
    if (status !== 'Все') local = local.filter((a) => a.status === status);
    if (genre !== 'Все') local = local.filter((a) => a.genres.includes(genre));
    combined = local;
  }

  const payload = {
    total: 15000,
    page,
    limit,
    hasMore: remoteAnimes.length >= Math.min(limit, 15),
    animes: combined,
  };

  catalogCache[cacheKey] = { ts: Date.now(), data: payload };
  res.json(payload);
});

// Single anime endpoint
app.get('/api/anime/:id', (req, res) => {
  const anime = animeCatalog.find((a) => a.id === req.params.id || a.shikimoriId === req.params.id);
  if (!anime) {
    res.status(404).json({ error: 'Anime not found' });
    return;
  }
  res.json(anime);
});

// Airing schedule endpoint
app.get('/api/anime-schedule', async (_req, res) => {
  const fallbackSchedule = [
    {
      id: 's1',
      dayOfWeek: 1,
      dayName: 'Понедельник',
      time: '19:30',
      title: 'Блич: Тысячелетняя кровавая война — Конфликт',
      episodeNumber: 14,
      animeId: 'bleach-sennen',
      poster: animeCatalog.find((a) => a.id === 'bleach-sennen')?.poster || animeCatalog[0].poster,
      status: 'Вышел',
    },
    {
      id: 's2',
      dayOfWeek: 2,
      dayName: 'Вторник',
      time: '18:00',
      title: 'О моём перерождении в слизь',
      episodeNumber: 24,
      animeId: 'slime',
      poster: animeCatalog.find((a) => a.id === 'slime')?.poster || animeCatalog[1].poster,
      status: 'В базе',
    },
    {
      id: 's3',
      dayOfWeek: 3,
      dayName: 'Среда',
      time: '20:00',
      title: 'Дандадан',
      episodeNumber: 12,
      animeId: 'dandadan',
      poster: animeCatalog.find((a) => a.id === 'dandadan')?.poster || animeCatalog[2].poster,
      status: 'В базе',
    },
    {
      id: 's4',
      dayOfWeek: 5,
      dayName: 'Пятница',
      time: '21:30',
      title: 'Магическая битва',
      episodeNumber: 24,
      animeId: 'jujutsu',
      poster: animeCatalog.find((a) => a.id === 'jujutsu')?.poster || animeCatalog[3].poster,
      status: 'В базе',
    },
    {
      id: 's5',
      dayOfWeek: 7,
      dayName: 'Воскресенье',
      time: '09:30',
      title: 'Ван-Пис',
      episodeNumber: 1123,
      animeId: 'onepiece',
      poster: animeCatalog.find((a) => a.id === 'onepiece')?.poster || animeCatalog[4].poster,
      status: 'Онгоинг',
    },
  ];

  res.json({ schedule: fallbackSchedule });
});

// ============================================================================
// Google & Apple OAuth Authentication (Popup Flow + Verified Session)
// ============================================================================
const oauthStateStore = new Map<string, { provider: 'google' | 'apple'; createdAt: number }>();
const oauthExchangeStore = new Map<string, { user: any; token: string; createdAt: number }>();
let appleJwksCache: { ts: number; keys: any[] } | null = null;

function getAppBaseUrl(req: express.Request): string {
  const envUrl = (process.env.APP_URL || '').trim();
  if (envUrl && envUrl !== 'MY_APP_URL') {
    try {
      const parsed = new URL(envUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.origin;
      }
    } catch {
      // fall through to host header
    }
  }
  const forwardedHost = typeof req.headers['x-forwarded-host'] === 'string' ? req.headers['x-forwarded-host'].split(',')[0].trim() : '';
  const host = forwardedHost || req.headers.host || `localhost:${PORT}`;
  const isLocal = host.startsWith('localhost') || host.startsWith('127.0.0.1');
  const proto =
    typeof req.headers['x-forwarded-proto'] === 'string'
      ? req.headers['x-forwarded-proto'].split(',')[0].trim()
      : isLocal
      ? 'http'
      : 'https';
  return `${proto}://${host}`;
}

function cleanupAuthStores() {
  const now = Date.now();
  for (const [k, v] of oauthStateStore.entries()) {
    if (now - v.createdAt > 10 * 60_000) oauthStateStore.delete(k);
  }
  for (const [k, v] of oauthExchangeStore.entries()) {
    if (now - v.createdAt > 90_000) oauthExchangeStore.delete(k);
  }
}

function verifySameOriginMutation(req: express.Request): boolean {
  if (req.headers['x-requested-with'] === 'MB-UNIVERSE') return true;
  const origin = req.headers.origin;
  if (typeof origin === 'string' && isAllowedCorsOrigin(origin)) return true;
  const host = (typeof req.headers['x-forwarded-host'] === 'string' ? req.headers['x-forwarded-host'].split(',')[0].trim() : '') || req.headers.host;
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

function renderPopupResultHtml(payload: { type: 'OAUTH_AUTH_SUCCESS' | 'OAUTH_AUTH_ERROR'; provider: 'google' | 'apple'; exchangeCode?: string; errorCode?: string }) {
  const serialized = JSON.stringify(payload).replace(/</g, '\\u003c');
  const titleText = payload.type === 'OAUTH_AUTH_SUCCESS' ? 'Вход выполнен! Закрытие окна...' : 'Не удалось завершить вход';
  return `<!DOCTYPE html>
<html lang="ru">
<head>
  <meta charset="utf-8" />
  <title>MB UNIVERSE — Авторизация</title>
  <style>
    body { margin:0; font-family: system-ui, sans-serif; background:#0b0c12; color:#fff; display:flex; align-items:center; justify-content:center; min-height:100vh; text-align:center; padding:24px; }
    .box { max-width:340px; padding:24px; border-radius:20px; background:#141625; border:1px solid rgba(255,255,255,0.1); }
    p { font-size:14px; color:#cbd5e1; margin:8px 0 0; }
  </style>
</head>
<body>
  <div class="box">
    <h3>${titleText}</h3>
    <p>Окно закроется автоматически.</p>
  </div>
  <script>
    (function() {
      var data = ${serialized};
      if (window.opener) {
        window.opener.postMessage(data, '*');
        setTimeout(function() { window.close(); }, 150);
      } else {
        window.location.href = '/';
      }
    })();
  </script>
</body>
</html>`;
}

async function verifyAppleIdToken(idToken: string, expectedAudience: string): Promise<{ sub: string; email?: string }> {
  const parts = idToken.split('.');
  if (parts.length !== 3) throw new Error('Invalid Apple ID token format');
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8'));
  const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));

  if (!appleJwksCache || Date.now() - appleJwksCache.ts > 3600_000) {
    const jwksRes = await fetch('https://appleid.apple.com/auth/keys', {
      signal: AbortSignal.timeout(4000),
    });
    if (!jwksRes.ok) throw new Error('Failed to fetch Apple public keys');
    const jwksJson = await jwksRes.json();
    appleJwksCache = { ts: Date.now(), keys: Array.isArray(jwksJson?.keys) ? jwksJson.keys : [] };
  }

  const jwk = appleJwksCache.keys.find((k: any) => k.kid === header.kid && k.alg === header.alg);
  if (!jwk) throw new Error('Apple signing key not found');

  const publicKey = crypto.createPublicKey({ key: jwk, format: 'jwk' });
  const verified = crypto.verify(
    'RSA-SHA256',
    Buffer.from(`${headerB64}.${payloadB64}`),
    publicKey,
    Buffer.from(sigB64, 'base64url')
  );
  if (!verified) throw new Error('Invalid Apple ID token signature');

  if (payload.iss !== 'https://appleid.apple.com') throw new Error('Invalid Apple token issuer');
  if (payload.aud !== expectedAudience) throw new Error('Invalid Apple token audience');
  if (!payload.exp || Number(payload.exp) < Math.floor(Date.now() / 1000)) throw new Error('Apple token expired');

  return { sub: String(payload.sub || ''), email: typeof payload.email === 'string' ? payload.email : undefined };
}

// Account keys and VIP enrichment are handled via top-level persistent store helpers.

// ============================================================================
// Username + Password Registration & Login (Persistent + 7-Digit Unique ID)
// ============================================================================
app.post('/api/auth/register', (req, res) => {
  if (!verifySameOriginMutation(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (rawName.length < 2 || rawName.length > 32) {
    res.status(400).json({ error: 'Имя должно содержать от 2 до 32 символов.' });
    return;
  }
  if (password.length < 4 || password.length > 64) {
    res.status(400).json({ error: 'Пароль должен содержать от 4 до 64 символов.' });
    return;
  }

  const usernameKey = normalizeUsernameKey(rawName);
  if (accountsByUsernameMap.has(usernameKey)) {
    res.status(409).json({ error: 'Аккаунт с таким именем уже существует. Нажмите «Войти».' });
    return;
  }

  const userId = generateUnique7DigitId();
  const accountKey = `user:${usernameKey}`;
  const { salt, hash } = hashUserPassword(password);
  const avatar = `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(rawName)}`;
  const record: StoredAccountRecord = {
    accountKey,
    userId,
    name: rawName,
    usernameKey,
    passwordSalt: salt,
    passwordHash: hash,
    avatar,
    createdAt: new Date().toISOString(),
    level: 1,
  };

  accountsByUsernameMap.set(usernameKey, record);
  accountKeyByUserIdMap.set(userId, accountKey);
  userIdByAccountKeyMap.set(accountKey, userId);
  saveVipStore();

  const user = enrichUserWithVip({
    userId,
    name: record.name,
    email: '',
    avatar: record.avatar,
    provider: 'local',
    accountKey: record.accountKey,
    level: record.level,
  });

  const sessionToken = signSessionToken(user);
  setSessionCookie(res, sessionToken);
  res.json({ user, token: sessionToken });
});

app.post('/api/auth/login', (req, res) => {
  if (!verifySameOriginMutation(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const rawName = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!rawName || !password) {
    res.status(400).json({ error: 'Введите имя и пароль.' });
    return;
  }

  const usernameKey = normalizeUsernameKey(rawName);
  const record = accountsByUsernameMap.get(usernameKey);
  if (!record || !verifyPasswordHash(password, record.passwordSalt, record.passwordHash)) {
    res.status(401).json({ error: 'Неверное имя пользователя или пароль.' });
    return;
  }

  const user = enrichUserWithVip({
    userId: record.userId,
    name: record.name,
    email: '',
    avatar: record.avatar,
    provider: 'local',
    accountKey: record.accountKey,
    level: record.level,
  });

  const sessionToken = signSessionToken(user);
  setSessionCookie(res, sessionToken);
  res.json({ user, token: sessionToken });
});

app.get('/api/auth/providers', (req, res) => {
  const baseUrl = getAppBaseUrl(req);
  res.json({
    google: false,
    apple: false,
    googleCallbackUrl: `${baseUrl}/auth/google/callback`,
    appleCallbackUrl: `${baseUrl}/auth/apple/callback`,
  });
});

// ============================================================================
// Admin Panel Endpoints (Protected by Admin Passcode -> Grant/Revoke VIP by 7-Digit ID)
// ============================================================================
app.post('/api/admin/login', (req, res) => {
  if (!verifySameOriginMutation(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const password = typeof req.body?.password === 'string' ? req.body.password.trim() : '';
  if (!password || !verifyAdminPassword(password)) {
    res.status(401).json({ error: 'Неверный пароль администратора.' });
    return;
  }

  const adminToken = signAdminToken();
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ ok: true, adminToken });
});

app.get('/api/admin/users', requireAdminAuth, (req, res) => {
  const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
  const users = Array.from(accountsByUsernameMap.values())
    .map((acc) => {
      const vip = isAccountVipActive(acc.accountKey);
      const active = Boolean(vip);
      const remainingDays =
        active && vip
          ? Math.max(1, Math.ceil((Date.parse(vip.expiresAt) - Date.now()) / (24 * 60 * 60 * 1000)))
          : 0;
      return {
        userId: acc.userId,
        name: acc.name,
        isPremium: active,
        remainingDays,
        premiumExpiresAt: active ? vip?.expiresAt : null,
        favoritesCount: (favoritesByAccountMap.get(acc.accountKey) || []).length,
        historyCount: (historyByAccountMap.get(acc.accountKey) || []).length,
        createdAt: acc.createdAt,
      };
    })
    .filter((u) => !q || u.userId.includes(q) || u.name.toLowerCase().includes(q))
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ users });
});

app.post('/api/admin/vip/grant', requireAdminAuth, (req, res) => {
  if (!verifySameOriginMutation(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const userId = String(req.body?.userId || '').trim();
  const days = Math.max(1, Math.min(3650, parseInt(String(req.body?.days || '30'), 10) || 30));

  if (!/^\d{7}$/.test(userId)) {
    res.status(400).json({ error: 'Введите корректный 7-значный ID пользователя.' });
    return;
  }

  const accountKey = accountKeyByUserIdMap.get(userId);
  if (!accountKey) {
    res.status(404).json({ error: `Пользователь с ID ${userId} не найден.` });
    return;
  }

  const now = Date.now();
  const existingVip = isAccountVipActive(accountKey);
  const baseStart = existingVip ? Math.max(now, Date.parse(existingVip.expiresAt)) : now;
  const expiresAt = new Date(baseStart + days * 24 * 60 * 60 * 1000).toISOString();

  vipByAccountMap.set(accountKey, {
    plan: days === 30 ? '30days' : 'admin',
    activatedAt: new Date(now).toISOString(),
    expiresAt,
  });
  saveVipStore();

  const stored = Array.from(accountsByUsernameMap.values()).find((a) => a.accountKey === accountKey);
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({
    ok: true,
    userId,
    name: stored?.name || accountKey,
    days,
    expiresAt,
    message: `VIP на ${days} дн. успешно выдан пользователю ${stored?.name || ''} (ID: ${userId}).`,
  });
});

app.post('/api/admin/vip/revoke', requireAdminAuth, (req, res) => {
  if (!verifySameOriginMutation(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const userId = String(req.body?.userId || '').trim();
  if (!/^\d{7}$/.test(userId)) {
    res.status(400).json({ error: 'Введите корректный 7-значный ID пользователя.' });
    return;
  }

  const accountKey = accountKeyByUserIdMap.get(userId);
  if (!accountKey) {
    res.status(404).json({ error: `Пользователь с ID ${userId} не найден.` });
    return;
  }

  vipByAccountMap.delete(accountKey);
  saveVipStore();

  const stored = Array.from(accountsByUsernameMap.values()).find((a) => a.accountKey === accountKey);
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({
    ok: true,
    userId,
    message: `VIP снят с пользователя ${stored?.name || ''} (ID: ${userId}).`,
  });
});

app.get('/api/auth/google/url', (req, res) => {
  cleanupAuthStores();
  const baseUrl = getAppBaseUrl(req);
  const redirectUri = `${baseUrl}/auth/google/callback`;
  const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();

  if (!clientId || !clientSecret) {
    res.json({
      configured: false,
      url: null,
      error: 'Google OAuth не настроен. Добавьте GOOGLE_CLIENT_ID и GOOGLE_CLIENT_SECRET в Settings → Secrets.',
      missingVars: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
      callbackUrl: redirectUri,
    });
    return;
  }

  const state = crypto.randomBytes(24).toString('hex');
  oauthStateStore.set(state, { provider: 'google', createdAt: Date.now() });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  });

  res.json({ configured: true, url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}` });
});

app.get(['/auth/google/callback', '/auth/google/callback/'], async (req, res) => {
  cleanupAuthStores();
  const code = typeof req.query.code === 'string' ? req.query.code : '';
  const state = typeof req.query.state === 'string' ? req.query.state : '';

  const savedState = state ? oauthStateStore.get(state) : undefined;
  if (state) oauthStateStore.delete(state);

  if (!code || !savedState || savedState.provider !== 'google') {
    res.status(400).send(renderPopupResultHtml({ type: 'OAUTH_AUTH_ERROR', provider: 'google', errorCode: 'invalid_state' }));
    return;
  }

  const clientId = process.env.GOOGLE_CLIENT_ID?.trim() || '';
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim() || '';
  const redirectUri = `${getAppBaseUrl(req)}/auth/google/callback`;

  try {
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
      signal: AbortSignal.timeout(6000),
    });

    if (!tokenRes.ok) {
      res.status(400).send(renderPopupResultHtml({ type: 'OAUTH_AUTH_ERROR', provider: 'google', errorCode: 'token_exchange_failed' }));
      return;
    }

    const tokenJson = await tokenRes.json();
    const profileRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      signal: AbortSignal.timeout(5000),
    });

    if (!profileRes.ok) {
      res.status(400).send(renderPopupResultHtml({ type: 'OAUTH_AUTH_ERROR', provider: 'google', errorCode: 'profile_fetch_failed' }));
      return;
    }

    const profile = await profileRes.json();
    const email = String(profile.email || '');
    const displayName = String(profile.name || profile.given_name || (email ? email.split('@')[0] : 'Google User'));
    const accountKey = buildAccountKey('google', email, profile.id ? String(profile.id) : undefined);
    const user = enrichUserWithVip({
      name: displayName,
      email,
      avatar:
        typeof profile.picture === 'string' && profile.picture.startsWith('https://')
          ? profile.picture
          : `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(displayName)}`,
      provider: 'google',
      accountKey,
      level: 1,
    });

    const sessionToken = signSessionToken(user);
    setSessionCookie(res, sessionToken);
    const exchangeCode = crypto.randomBytes(24).toString('hex');
    oauthExchangeStore.set(exchangeCode, { user, token: sessionToken, createdAt: Date.now() });

    res.send(renderPopupResultHtml({ type: 'OAUTH_AUTH_SUCCESS', provider: 'google', exchangeCode }));
  } catch (err) {
    console.error('Google OAuth callback error:', err);
    res.status(500).send(renderPopupResultHtml({ type: 'OAUTH_AUTH_ERROR', provider: 'google', errorCode: 'server_error' }));
  }
});

app.get('/api/auth/apple/url', (req, res) => {
  cleanupAuthStores();
  const baseUrl = getAppBaseUrl(req);
  const redirectUri = `${baseUrl}/auth/apple/callback`;
  const clientId = process.env.APPLE_CLIENT_ID?.trim();

  if (!clientId) {
    res.json({
      configured: false,
      url: null,
      error: 'Apple Sign In не настроен. Добавьте APPLE_CLIENT_ID (Services ID) в Settings → Secrets.',
      missingVars: ['APPLE_CLIENT_ID'],
      callbackUrl: redirectUri,
    });
    return;
  }

  const state = crypto.randomBytes(24).toString('hex');
  oauthStateStore.set(state, { provider: 'apple', createdAt: Date.now() });

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code id_token',
    response_mode: 'form_post',
    scope: 'name email',
    state,
  });

  res.json({ configured: true, url: `https://appleid.apple.com/auth/authorize?${params.toString()}` });
});

const handleAppleCallback = async (req: express.Request, res: express.Response) => {
  cleanupAuthStores();
  const payloadSource = req.method === 'POST' ? req.body || {} : req.query || {};
  const idToken = typeof payloadSource.id_token === 'string' ? payloadSource.id_token : '';
  const state = typeof payloadSource.state === 'string' ? payloadSource.state : '';

  const savedState = state ? oauthStateStore.get(state) : undefined;
  if (state) oauthStateStore.delete(state);

  const clientId = process.env.APPLE_CLIENT_ID?.trim() || '';
  if (!idToken || !clientId || !savedState || savedState.provider !== 'apple') {
    res.status(400).send(renderPopupResultHtml({ type: 'OAUTH_AUTH_ERROR', provider: 'apple', errorCode: 'invalid_state' }));
    return;
  }

  try {
    const claims = await verifyAppleIdToken(idToken, clientId);
    let parsedAppleName = '';
    if (typeof payloadSource.user === 'string') {
      try {
        const uObj = JSON.parse(payloadSource.user);
        const first = uObj?.name?.firstName ? String(uObj.name.firstName) : '';
        const last = uObj?.name?.lastName ? String(uObj.name.lastName) : '';
        parsedAppleName = `${first} ${last}`.trim();
      } catch {
        // ignore invalid user json
      }
    }

    const email = claims.email || '';
    const displayName = parsedAppleName || (email ? email.split('@')[0] : 'Apple ID');
    const accountKey = buildAccountKey('apple', email, claims.sub);
    const user = enrichUserWithVip({
      name: displayName,
      email,
      avatar: `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(claims.sub || displayName)}`,
      provider: 'apple',
      accountKey,
      level: 1,
    });

    const sessionToken = signSessionToken(user);
    setSessionCookie(res, sessionToken);
    const exchangeCode = crypto.randomBytes(24).toString('hex');
    oauthExchangeStore.set(exchangeCode, { user, token: sessionToken, createdAt: Date.now() });

    res.send(renderPopupResultHtml({ type: 'OAUTH_AUTH_SUCCESS', provider: 'apple', exchangeCode }));
  } catch (err) {
    console.error('Apple Sign-In callback error:', err);
    res.status(401).send(renderPopupResultHtml({ type: 'OAUTH_AUTH_ERROR', provider: 'apple', errorCode: 'invalid_apple_token' }));
  }
};

app.post(['/auth/apple/callback', '/auth/apple/callback/'], handleAppleCallback);
app.get(['/auth/apple/callback', '/auth/apple/callback/'], handleAppleCallback);

app.post('/api/auth/exchange', (req, res) => {
  if (!verifySameOriginMutation(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  cleanupAuthStores();
  const code = typeof req.body?.exchangeCode === 'string' ? req.body.exchangeCode : '';
  const record = code ? oauthExchangeStore.get(code) : undefined;
  if (code) oauthExchangeStore.delete(code);

  if (!record) {
    res.status(400).json({ error: 'Invalid or expired exchange code' });
    return;
  }

  const enriched = enrichUserWithVip(record.user);
  const refreshedToken = signSessionToken(enriched);
  setSessionCookie(res, refreshedToken);
  res.json({ user: enriched, token: refreshedToken });
});

app.get('/api/auth/me', (req, res) => {
  const user = getAuthenticatedUserFromRequest(req);
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ user });
});

app.get('/api/vip/status', (req, res) => {
  const user = getAuthenticatedUserFromRequest(req);
  res.setHeader('Cache-Control', 'private, no-store');
  res.json({
    authenticated: Boolean(user),
    isPremium: Boolean(user?.isPremium),
    premiumPlan: user?.premiumPlan || null,
    trialUsed: Boolean(user?.trialUsed),
    canDownload720: Boolean(user?.isPremium),
    expiresAt: user?.premiumExpiresAt || null,
    remainingDays: user?.remainingDays || 0,
  });
});

// VIP-only real watch statistics (requires verified active VIP session)
app.get('/api/vip/stats', (req, res) => {
  const sessionUser = getAuthenticatedUserFromRequest(req);
  if (!sessionUser) {
    res.status(401).json({ error: 'Сначала войдите в аккаунт.' });
    return;
  }
  if (!sessionUser.isPremium) {
    res.status(403).json({ error: 'Статистика просмотров доступна только с активной VIP-подпиской.' });
    return;
  }

  const accountKey =
    typeof sessionUser.accountKey === 'string' && sessionUser.accountKey
      ? sessionUser.accountKey
      : buildAccountKey(String(sessionUser.provider || 'email'), sessionUser.email);

  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ stats: formatWatchStats(accountKey) });
});

// User Library: Favorites & Watch History per account
app.get('/api/user/library', (req, res) => {
  const sessionUser = getAuthenticatedUserFromRequest(req);
  if (!sessionUser) {
    res.status(401).json({ error: 'Сначала войдите в аккаунт.' });
    return;
  }

  const accountKey =
    typeof sessionUser.accountKey === 'string' && sessionUser.accountKey
      ? sessionUser.accountKey
      : buildAccountKey(String(sessionUser.provider || 'email'), sessionUser.email);

  res.setHeader('Cache-Control', 'private, no-store');
  res.json({
    favorites: favoritesByAccountMap.get(accountKey) || [],
    history: historyByAccountMap.get(accountKey) || [],
  });
});

app.post('/api/user/favorites/toggle', (req, res) => {
  if (!verifySameOriginMutation(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const sessionUser = getAuthenticatedUserFromRequest(req);
  if (!sessionUser) {
    res.status(401).json({ error: 'Войдите в аккаунт, чтобы сохранять избранное.' });
    return;
  }

  const anime = req.body?.anime;
  if (!anime || typeof anime !== 'object' || typeof anime.id !== 'string' || typeof anime.title !== 'string') {
    res.status(400).json({ error: 'Некорректные данные аниме.' });
    return;
  }

  const accountKey =
    typeof sessionUser.accountKey === 'string' && sessionUser.accountKey
      ? sessionUser.accountKey
      : buildAccountKey(String(sessionUser.provider || 'email'), sessionUser.email);

  const sanitizedAnime = {
    id: String(anime.id).slice(0, 80),
    shikimoriId: typeof anime.shikimoriId === 'string' ? anime.shikimoriId.slice(0, 40) : undefined,
    title: String(anime.title).slice(0, 160),
    titleRomaji: typeof anime.titleRomaji === 'string' ? anime.titleRomaji.slice(0, 160) : undefined,
    poster: typeof anime.poster === 'string' && !anime.poster.startsWith('javascript:') ? anime.poster : '/api/img',
    backdrop: typeof anime.backdrop === 'string' && !anime.backdrop.startsWith('javascript:') ? anime.backdrop : undefined,
    rating: Number(anime.rating) || 8.0,
    year: Number(anime.year) || 2024,
    status: typeof anime.status === 'string' ? anime.status.slice(0, 40) : 'Вышел',
    type: typeof anime.type === 'string' ? anime.type.slice(0, 40) : 'ТВ Сериал',
    genres: Array.isArray(anime.genres) ? anime.genres.slice(0, 6).map(String) : [],
    episodesCount: Number(anime.episodesCount) || undefined,
    currentEpisodes: Number(anime.currentEpisodes) || undefined,
  };

  const currentList = favoritesByAccountMap.get(accountKey) || [];
  const existsIdx = currentList.findIndex(
    (item) =>
      item.id === sanitizedAnime.id ||
      (sanitizedAnime.shikimoriId && item.shikimoriId === sanitizedAnime.shikimoriId)
  );

  let nextList: any[];
  let isFavorite: boolean;
  if (existsIdx >= 0) {
    nextList = currentList.filter((_, idx) => idx !== existsIdx);
    isFavorite = false;
  } else {
    nextList = [sanitizedAnime, ...currentList].slice(0, 200);
    isFavorite = true;
  }

  favoritesByAccountMap.set(accountKey, nextList);
  saveVipStore();

  res.setHeader('Cache-Control', 'private, no-store');
  res.json({ isFavorite, favorites: nextList });
});

app.post('/api/user/watch/event', (req, res) => {
  if (!verifySameOriginMutation(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const sessionUser = getAuthenticatedUserFromRequest(req);
  if (!sessionUser) {
    res.status(401).json({ error: 'Требуется авторизация.' });
    return;
  }

  const anime = req.body?.anime;
  if (!anime || typeof anime !== 'object' || typeof anime.id !== 'string' || typeof anime.title !== 'string') {
    res.status(400).json({ error: 'Некорректные данные просмотра.' });
    return;
  }

  const episode = Math.max(1, Math.min(2000, parseInt(String(req.body?.episode || '1'), 10) || 1));
  const rawDelta = Number(req.body?.secondsDelta);
  const secondsDelta = Number.isFinite(rawDelta) ? Math.max(0, Math.min(60, Math.floor(rawDelta))) : 0;

  const accountKey =
    typeof sessionUser.accountKey === 'string' && sessionUser.accountKey
      ? sessionUser.accountKey
      : buildAccountKey(String(sessionUser.provider || 'email'), sessionUser.email);

  const animeKey =
    typeof anime.shikimoriId === 'string' && anime.shikimoriId
      ? `shiki_${anime.shikimoriId}`
      : String(anime.id).slice(0, 80);

  const nowIso = new Date().toISOString();
  const prevHistory = historyByAccountMap.get(accountKey) || [];
  const existingHist = prevHistory.find((h) => h.animeId === anime.id || (anime.shikimoriId && h.shikimoriId === anime.shikimoriId));
  const nextEntry = {
    animeId: String(anime.id).slice(0, 80),
    shikimoriId: typeof anime.shikimoriId === 'string' ? anime.shikimoriId.slice(0, 40) : undefined,
    title: String(anime.title).slice(0, 160),
    titleRomaji: typeof anime.titleRomaji === 'string' ? anime.titleRomaji.slice(0, 160) : undefined,
    poster: typeof anime.poster === 'string' && !anime.poster.startsWith('javascript:') ? anime.poster : '/api/img',
    backdrop: typeof anime.backdrop === 'string' && !anime.backdrop.startsWith('javascript:') ? anime.backdrop : undefined,
    rating: Number(anime.rating) || 8.0,
    year: Number(anime.year) || 2024,
    type: typeof anime.type === 'string' ? anime.type.slice(0, 40) : 'ТВ Сериал',
    genres: Array.isArray(anime.genres) ? anime.genres.slice(0, 6).map(String) : [],
    episode,
    secondsWatched: (existingHist?.episode === episode ? Number(existingHist?.secondsWatched || 0) : 0) + secondsDelta,
    watchedAt: nowIso,
  };

  const nextHistory = [
    nextEntry,
    ...prevHistory.filter(
      (h) => h.animeId !== nextEntry.animeId && (!nextEntry.shikimoriId || h.shikimoriId !== nextEntry.shikimoriId)
    ),
  ].slice(0, 120);
  historyByAccountMap.set(accountKey, nextHistory);

  const statsRec = statsByAccountMap.get(accountKey) || {
    totalSeconds: 0,
    watchedEpisodes: [],
    recentEvents: [],
  };
  statsRec.totalSeconds += secondsDelta;
  const epToken = `${animeKey}:ep:${episode}`;
  if (!statsRec.watchedEpisodes.includes(epToken)) {
    statsRec.watchedEpisodes.push(epToken);
  }
  const latest = statsRec.recentEvents[0];
  if (latest && latest.title === nextEntry.title && latest.episode === episode) {
    latest.seconds += secondsDelta;
    latest.timestamp = nowIso;
  } else {
    statsRec.recentEvents.unshift({
      title: nextEntry.title,
      episode,
      seconds: secondsDelta,
      timestamp: nowIso,
    });
    statsRec.recentEvents = statsRec.recentEvents.slice(0, 30);
  }
  statsByAccountMap.set(accountKey, statsRec);
  saveVipStore();

  res.setHeader('Cache-Control', 'private, no-store');
  res.json({
    ok: true,
    history: nextHistory,
    stats: sessionUser.isPremium ? formatWatchStats(accountKey) : undefined,
  });
});

app.delete('/api/user/history', (req, res) => {
  if (!verifySameOriginMutation(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }

  const sessionUser = getAuthenticatedUserFromRequest(req);
  if (!sessionUser) {
    res.status(401).json({ error: 'Требуется авторизация.' });
    return;
  }

  const accountKey =
    typeof sessionUser.accountKey === 'string' && sessionUser.accountKey
      ? sessionUser.accountKey
      : buildAccountKey(String(sessionUser.provider || 'email'), sessionUser.email);

  historyByAccountMap.set(accountKey, []);
  saveVipStore();
  res.json({ ok: true, history: [] });
});

// Self-activation of VIP disabled: VIP is activated by admin via user ID (@ken_wite, 300 Stars)
app.post('/api/vip/trial', (_req, res) => {
  res.status(403).json({
    error: 'Подписка VIP подключается через @ken_wite за 300 звёзд по вашему ID.',
  });
});

app.post('/api/vip/buy', (_req, res) => {
  res.status(403).json({
    error: 'Для покупки VIP (300 звёзд) отправьте ваш 7-значный ID в Telegram @ken_wite.',
  });
});

app.post('/api/auth/logout', (req, res) => {
  if (!verifySameOriginMutation(req)) {
    res.status(403).json({ error: 'Forbidden origin' });
    return;
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

async function startServer() {
  const isCompiledServer = (process.argv[1] || '').endsWith('server.cjs');
  if (process.env.NODE_ENV !== 'production' && !isCompiledServer) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MB UNIVERSE Server is running on port ${PORT}`);
    console.log(`Gemini API Key configured: ${Boolean(process.env.GEMINI_API_KEY)}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
});
