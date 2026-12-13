import { Anime, VipWatchStats, WatchHistoryItem } from '../types';

const STATIC_STORE_KEY = 'mb_universe_static_store_v1';
const STATIC_SESSION_KEY = 'mb_universe_static_session_v1';
const API_BASE_KEY = 'mb_universe_api_base_v1';
const FALLBACK_POSTER = './fallback-poster.svg';

let cachedProbe: { base: string; mode: 'server' | 'worker' | 'unreachable'; ts: number } | null = null;

export function normalizeApiBase(raw?: string | null): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  try {
    const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProto);
    const host = parsed.hostname.toLowerCase();
    const isLocal = host === 'localhost' || host === '127.0.0.1';
    if (isLocal) {
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return '';
    } else if (parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.origin;
  } catch {
    return '';
  }
}

export function getConfiguredApiBase(): string {
  try {
    const saved = localStorage.getItem(API_BASE_KEY);
    if (saved) {
      const norm = normalizeApiBase(saved);
      if (norm) return norm;
    }
  } catch {
    // ignore storage access issues
  }
  const envBase = (import.meta as unknown as { env?: Record<string, string> })?.env?.VITE_API_BASE;
  return normalizeApiBase(envBase);
}

export function setConfiguredApiBase(rawUrl: string): string {
  const normalized = normalizeApiBase(rawUrl);
  cachedProbe = null;
  try {
    if (normalized) {
      localStorage.setItem(API_BASE_KEY, normalized);
    } else {
      localStorage.removeItem(API_BASE_KEY);
    }
  } catch {
    // ignore
  }
  return normalized;
}

export async function probeApiBase(
  rawUrl?: string
): Promise<'server' | 'worker' | 'unreachable'> {
  const base = normalizeApiBase(rawUrl ?? getConfiguredApiBase());
  if (!base) return 'unreachable';
  if (cachedProbe && cachedProbe.base === base && Date.now() - cachedProbe.ts < 120_000) {
    return cachedProbe.mode;
  }
  const fetcher = nativeFetchRef || window.fetch.bind(window);
  try {
    const res = await fetcher(`${base}/api/health`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) {
      cachedProbe = { base, mode: 'unreachable', ts: Date.now() };
      return 'unreachable';
    }
    const data = await res.json().catch(() => null);
    const mode: 'server' | 'worker' = data?.mode === 'worker' ? 'worker' : 'server';
    cachedProbe = { base, mode, ts: Date.now() };
    return mode;
  } catch {
    cachedProbe = { base, mode: 'unreachable', ts: Date.now() };
    return 'unreachable';
  }
}

function prefixRelativeApiUrls<T>(value: T, apiBase: string): T {
  if (!apiBase || value == null) return value;
  if (typeof value === 'string') {
    if (value.startsWith('/api/')) return `${apiBase}${value}` as unknown as T;
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => prefixRelativeApiUrls(item, apiBase)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = prefixRelativeApiUrls(v, apiBase);
    }
    return out as T;
  }
  return value;
}

export const CURATED_ANIME: Anime[] = [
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
    description:
      'Новая долгожданная глава путешествия Рудеуса Грейрата. Впереди — опаснейшие экспедиции, столкновения с древними божествами и судьбоносный выбор во имя спасения семьи.',
    studio: 'Studio Bind',
    episodesCount: 14,
    currentEpisodes: 14,
    shikimoriId: '59193',
    isOngoing: true,
    popularity: 100,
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
    description:
      '1890 год. Легендарная трансамериканская конная гонка «Стальной шар» от Сан-Диего до Нью-Йорка с призовым фондом 50 миллионов долларов.',
    studio: 'David Production',
    episodesCount: 12,
    currentEpisodes: 1,
    shikimoriId: '61469',
    isOngoing: true,
    popularity: 99,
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
    description:
      'Решающая фаза столкновения Общества Душ с армией Квинси во главе с Яхве. Ичиго Куросаки обретает истинную форму занпакто.',
    studio: 'Studio Pierrot',
    episodesCount: 14,
    currentEpisodes: 14,
    shikimoriId: '56784',
    isOngoing: false,
    popularity: 99,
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
    description:
      'Продолжение невероятных студенческих приключений Иори и его друзей в клубе дайвинга Peek-a-Boo.',
    studio: 'Zero-G',
    episodesCount: 12,
    currentEpisodes: 12,
    shikimoriId: '62542',
    isOngoing: false,
    popularity: 100,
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
    description:
      'Спустя два с половиной года тренировок с Дзирайей Наруто Удзумаки возвращается в Коноху, чтобы спасти Саскэ и защитить деревню от Акацуки.',
    studio: 'Studio Pierrot',
    episodesCount: 500,
    currentEpisodes: 500,
    shikimoriId: '1735',
    isOngoing: false,
    popularity: 100,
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
    description:
      'Эльфийская волшебница Фрирен после победы над Владыкой Демонов отправляется в новое путешествие, чтобы понять природу человеческих чувств.',
    studio: 'Madhouse',
    episodesCount: 28,
    currentEpisodes: 28,
    shikimoriId: '52991',
    isOngoing: false,
    popularity: 99,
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
    description:
      'Субару Нацуки попадает в фэнтезийный мир и обнаруживает способность возвращаться во времени назад в момент своей гибели.',
    studio: 'White Fox',
    episodesCount: 25,
    currentEpisodes: 25,
    shikimoriId: '31240',
    isOngoing: false,
    popularity: 97,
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
    description:
      'Монки Д. Луффи и его команда Пиратов Соломенной Шляпы бороздят Гранд Лайн в поисках легендарного сокровища «Ван-Пис».',
    studio: 'Toei Animation',
    episodesCount: 1125,
    currentEpisodes: 1122,
    shikimoriId: '21',
    isOngoing: true,
    popularity: 99,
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
    description:
      'Уставший офисный служащий Сасаки находит утешение в общении с загадочной девушкой Таямой позади круглосуточного супермаркета.',
    studio: 'Asahi Production',
    episodesCount: 12,
    currentEpisodes: 12,
    shikimoriId: '62076',
    isOngoing: false,
    popularity: 92,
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
    description:
      'Гениальный старшеклассник Лайт Ягами находит тетрадь бога смерти Рюка, позволяющую вершить судьбы одним росчерком пера.',
    studio: 'Madhouse',
    episodesCount: 37,
    currentEpisodes: 37,
    shikimoriId: '1535',
    isOngoing: false,
    popularity: 100,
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
    description:
      'Человечество укрылось за огромными каменными стенами от титанов. Когда стена пробита, Эрен Йегер клянется стереть всех гигантов с лица земли.',
    studio: 'Wit Studio',
    episodesCount: 25,
    currentEpisodes: 25,
    shikimoriId: '16498',
    isOngoing: false,
    popularity: 100,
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
    description:
      'Юдзи Итадори проглатывает палец Короля Проклятий Сукуны и поступает в Токийский магический колледж, чтобы защищать мир от тьмы.',
    studio: 'MAPPA',
    episodesCount: 24,
    currentEpisodes: 24,
    shikimoriId: '40748',
    isOngoing: false,
    popularity: 98,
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
    description:
      'Момо Аясэ верит в духов, а Окарун — в пришельцев. Невероятная встреча с обоими переворачивает их жизни с ног на голову!',
    studio: 'Science SARU',
    episodesCount: 12,
    currentEpisodes: 12,
    shikimoriId: '57334',
    isOngoing: false,
    popularity: 97,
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
    description:
      'Сон Джин-у, самый слабый охотник E-ранга, получает уникальную способность бесконечно повышать свой уровень силы.',
    studio: 'A-1 Pictures',
    episodesCount: 12,
    currentEpisodes: 12,
    shikimoriId: '52299',
    isOngoing: false,
    popularity: 95,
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
    description:
      'Обычный служащий перерождается в другом мире в виде слизи Римуру Темпеста и начинает строить страну монстров.',
    studio: '8bit',
    episodesCount: 24,
    currentEpisodes: 24,
    shikimoriId: '37430',
    isOngoing: false,
    popularity: 94,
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
    description:
      'Дэндзи — бедный парень, ставший гибридом Человека-бензопилы на службе Бюро общественной безопасности.',
    studio: 'MAPPA',
    episodesCount: 12,
    currentEpisodes: 12,
    shikimoriId: '44511',
    isOngoing: false,
    popularity: 99,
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
    description:
      'Тандзиро Камадо становится истребителем демонов, чтобы отомстить за гибель семьи и вернуть человеческий облик сестре Нэдзуко.',
    studio: 'ufotable',
    episodesCount: 26,
    currentEpisodes: 26,
    shikimoriId: '38000',
    isOngoing: false,
    popularity: 99,
  },
];

interface StaticAccountData {
  user: any;
  vip?: { plan: 'trial7' | '30days' | 'admin'; activatedAt: string; expiresAt: string };
  trialUsed?: boolean;
  favorites: Anime[];
  history: WatchHistoryItem[];
  stats: {
    totalSeconds: number;
    watchedEpisodes: string[];
    recentEvents: { title: string; episode: number; seconds: number; timestamp: string }[];
  };
}

function readStaticStore(): Record<string, StaticAccountData> {
  try {
    const raw = localStorage.getItem(STATIC_STORE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeStaticStore(store: Record<string, StaticAccountData>) {
  try {
    localStorage.setItem(STATIC_STORE_KEY, JSON.stringify(store));
  } catch {
    // ignore storage quota errors
  }
}

function getActiveAccountKey(): string | null {
  try {
    return localStorage.getItem(STATIC_SESSION_KEY);
  } catch {
    return null;
  }
}

function setActiveAccountKey(key: string | null) {
  try {
    if (key) localStorage.setItem(STATIC_SESSION_KEY, key);
    else localStorage.removeItem(STATIC_SESSION_KEY);
  } catch {
    // ignore
  }
}

function formatDurationRu(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0) return `${h} ч ${m} мин`;
  if (m > 0) return `${m} мин ${rem} сек`;
  return `${rem} сек`;
}

function formatStats(acc: StaticAccountData): VipWatchStats {
  const uniqueAnime = new Set(acc.stats.watchedEpisodes.map((t) => t.split(':ep:')[0]));
  return {
    episodesWatched: acc.stats.watchedEpisodes.length,
    totalSeconds: acc.stats.totalSeconds,
    totalHours: (acc.stats.totalSeconds / 3600).toFixed(1),
    formattedDuration: formatDurationRu(acc.stats.totalSeconds),
    uniqueTitles: uniqueAnime.size,
    recentEvents: acc.stats.recentEvents.slice(0, 15),
  };
}

function enrichStaticUser(acc: StaticAccountData) {
  const vip = acc.vip;
  const now = Date.now();
  const active = vip && Date.parse(vip.expiresAt) > now ? vip : undefined;
  const remainingDays = active ? Math.max(1, Math.ceil((Date.parse(active.expiresAt) - now) / 86400000)) : 0;
  return {
    ...acc.user,
    isPremium: Boolean(active),
    premiumPlan: active?.plan,
    premiumActivatedAt: active?.activatedAt || null,
    premiumExpiresAt: active?.expiresAt || null,
    remainingDays,
    trialUsed: Boolean(acc.trialUsed),
  };
}

const GENRE_RU_TO_EN: Record<string, string> = {
  Экшен: 'Action',
  Приключения: 'Adventure',
  Комедия: 'Comedy',
  Драма: 'Drama',
  Фэнтези: 'Fantasy',
  Романтика: 'Romance',
  Фантастика: 'Sci-Fi',
  Повседневность: 'Slice of Life',
  Сверхъестественное: 'Supernatural',
  Психологическое: 'Psychological',
  Триллер: 'Thriller',
};

const GENRE_EN_TO_RU: Record<string, string> = Object.fromEntries(
  Object.entries(GENRE_RU_TO_EN).map(([ru, en]) => [en, ru])
);

const anilistMemCache: Record<string, Anime[]> = {};

async function fetchPublicAnimeList(opts: {
  page?: number;
  perPage?: number;
  search?: string;
  sort?: string;
  status?: string;
  genre?: string;
}): Promise<Anime[]> {
  const cacheKey = JSON.stringify(opts);
  if (anilistMemCache[cacheKey]) return anilistMemCache[cacheKey];

  const gql = `
    query ($page: Int, $perPage: Int, $search: String, $sort: [MediaSort], $status: MediaStatus, $genre: String) {
      Page(page: $page, perPage: $perPage) {
        media(search: $search, type: ANIME, sort: $sort, status: $status, genre: $genre, isAdult: false) {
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

  try {
    const res = await (nativeFetchRef || window.fetch)('https://graphql.anilist.co', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        query: gql,
        variables: {
          page: opts.page || 1,
          perPage: opts.perPage || 30,
          search: opts.search || undefined,
          sort: [opts.sort || 'POPULARITY_DESC'],
          status: opts.status || undefined,
          genre: opts.genre || undefined,
        },
      }),
    });
    if (!res.ok) return [];
    const json = await res.json();
    const media = json?.data?.Page?.media || [];
    const mapped: Anime[] = media
      .filter((m: any) => Boolean(m.idMal))
      .map((m: any) => ({
        id: `shiki_${m.idMal}`,
        title: m.title?.english || m.title?.romaji || m.title?.native || 'Аниме',
        titleRomaji: m.title?.romaji || '',
        poster: m.coverImage?.extraLarge || m.coverImage?.large || FALLBACK_POSTER,
        backdrop: m.bannerImage || m.coverImage?.extraLarge || '',
        rating: m.averageScore ? Number((m.averageScore / 10).toFixed(1)) : 8.0,
        year: m.seasonYear || 2024,
        status: m.status === 'RELEASING' ? 'Онгоинг' : m.status === 'NOT_YET_RELEASED' ? 'Анонс' : 'Вышел',
        type: m.format === 'MOVIE' ? 'Фильм' : m.format === 'OVA' ? 'OVA' : 'ТВ Сериал',
        genres: (m.genres || []).slice(0, 4).map((g: string) => GENRE_EN_TO_RU[g] || g),
        description:
          (m.description || '').replace(/<[^>]+>/g, '').slice(0, 360) ||
          'Смотрите онлайн в HD качестве со всеми озвучками.',
        studio: m.studios?.nodes?.[0]?.name || 'Studio',
        episodesCount: m.episodes || 12,
        currentEpisodes: m.episodes || 12,
        shikimoriId: String(m.idMal),
        isOngoing: m.status === 'RELEASING',
        popularity: Math.min(99, Math.max(70, Number(m.averageScore) || 78)),
      }));
    anilistMemCache[cacheKey] = mapped;
    return mapped;
  } catch {
    return [];
  }
}

function shuffle<T>(arr: T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function jsonResponse(payload: any, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

let nativeFetchRef: typeof window.fetch | null = null;

async function handleStaticApi(urlStr: string, init?: RequestInit): Promise<Response> {
  const url = new URL(urlStr, window.location.origin);
  const path = url.pathname.replace(/^.*(?=\/api\/)/, '');
  const method = (init?.method || 'GET').toUpperCase();

  let body: any = {};
  if (typeof init?.body === 'string') {
    try {
      body = JSON.parse(init.body);
    } catch {
      body = {};
    }
  }

  // 1. Home feed (6 large rows)
  if (path === '/api/anime/home-feed') {
    const [p1, p2, topRes, ongoingRes] = await Promise.all([
      fetchPublicAnimeList({ page: 1 + Math.floor(Math.random() * 4), perPage: 35, sort: 'POPULARITY_DESC' }),
      fetchPublicAnimeList({ page: 5 + Math.floor(Math.random() * 8), perPage: 35, sort: 'POPULARITY_DESC' }),
      fetchPublicAnimeList({ page: 1 + Math.floor(Math.random() * 6), perPage: 35, sort: 'SCORE_DESC' }),
      fetchPublicAnimeList({ page: 1, perPage: 30, sort: 'POPULARITY_DESC', status: 'RELEASING' }),
    ]);

    const used = new Set<string>();
    const takeUnique = (pool: Anime[], count: number): Anime[] => {
      const res: Anime[] = [];
      for (const a of pool) {
        const k = String(a.shikimoriId || a.id);
        if (used.has(k)) continue;
        used.add(k);
        res.push(a);
        if (res.length >= count) break;
      }
      return res;
    };

    const allRemote = shuffle([...p1, ...p2, ...topRes, ...ongoingRes]);
    const localShuffled = shuffle(CURATED_ANIME);

    const featured = takeUnique(localShuffled, 6);
    const row1 = takeUnique([...shuffle(ongoingRes), ...localShuffled.filter((a) => a.isOngoing), ...allRemote], 22);
    const row2 = takeUnique([...shuffle(p1), ...localShuffled, ...allRemote], 22);
    const row3 = takeUnique([...shuffle(topRes), ...localShuffled, ...allRemote], 22);
    const row4 = takeUnique(
      [
        ...allRemote.filter((a) => a.genres?.some((g) => /Экшен|Фэнтези|Приключения/i.test(g))),
        ...allRemote,
        ...localShuffled,
      ],
      22
    );
    const row5 = takeUnique(
      [
        ...allRemote.filter((a) => a.genres?.some((g) => /Драма|Романтика|Комедия|Триллер/i.test(g))),
        ...allRemote,
        ...localShuffled,
      ],
      22
    );
    const row6 = takeUnique([...shuffle(p2), ...allRemote, ...localShuffled], 24);

    return jsonResponse({ featured, row1, row2, row3, row4, row5, row6 });
  }

  // 2. Catalog
  if (path === '/api/anime/catalog') {
    const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
    const limit = Math.min(50, Math.max(10, parseInt(url.searchParams.get('limit') || '30', 10) || 30));
    const search = (url.searchParams.get('search') || '').trim();
    const status = url.searchParams.get('status') || 'Все';
    const genre = url.searchParams.get('genre') || 'Все';
    const sortBy = url.searchParams.get('sortBy') || 'popularity';
    const category = url.searchParams.get('category') || 'all';

    const aniStatus = status === 'Онгоинг' || category === 'ongoing' ? 'RELEASING' : status === 'Вышел' ? 'FINISHED' : undefined;
    const aniSort = sortBy === 'rating' || category === 'season' ? 'SCORE_DESC' : sortBy === 'year' ? 'START_DATE_DESC' : 'POPULARITY_DESC';
    const aniGenre = genre !== 'Все' ? GENRE_RU_TO_EN[genre] : undefined;

    const remote = await fetchPublicAnimeList({
      page,
      perPage: limit,
      search: search || undefined,
      sort: aniSort,
      status: aniStatus,
      genre: aniGenre,
    });

    let combined = remote;
    if (page === 1 && !search && genre === 'Все' && status === 'Все' && category === 'all') {
      const seen = new Set(CURATED_ANIME.map((a) => String(a.shikimoriId)));
      combined = [...CURATED_ANIME, ...remote.filter((a) => !seen.has(String(a.shikimoriId)))];
    } else if (remote.length === 0) {
      combined = CURATED_ANIME.filter((a) => {
        if (search) {
          const q = search.toLowerCase();
          if (!a.title.toLowerCase().includes(q) && !(a.titleRomaji || '').toLowerCase().includes(q)) return false;
        }
        if (status !== 'Все' && a.status !== status) return false;
        if (genre !== 'Все' && !a.genres.includes(genre)) return false;
        return true;
      });
    }

    return jsonResponse({
      total: 15000,
      page,
      limit,
      hasMore: remote.length >= Math.min(limit, 12),
      animes: combined,
    });
  }

  // 3. External search (Russian + Romaji)
  if (path === '/api/anime/external-search') {
    const q = (url.searchParams.get('q') || '').trim();
    if (!q) return jsonResponse({ animes: [] });
    const normQ = q.toLowerCase().replace(/ё/g, 'е');
    const localMatches = CURATED_ANIME.filter((a) => {
      const hay = `${a.title} ${a.titleRomaji || ''} ${a.genres.join(' ')}`.toLowerCase().replace(/ё/g, 'е');
      return hay.includes(normQ);
    });
    let remote: Anime[] = [];
    try {
      const shRes = await (nativeFetchRef || window.fetch)(
        `https://shikimori.io/api/animes?search=${encodeURIComponent(q)}&limit=15&order=popularity&censored=true`
      );
      if (shRes.ok) {
        const arr = await shRes.json();
        if (Array.isArray(arr)) {
          remote = arr.map((it: any) => ({
            id: `shiki_${it.id}`,
            title: it.russian || it.name || 'Аниме',
            titleRomaji: it.name || '',
            poster: it.image?.original ? `https://shikimori.io${it.image.original}` : FALLBACK_POSTER,
            backdrop: it.image?.original ? `https://shikimori.io${it.image.original}` : FALLBACK_POSTER,
            rating: Number(it.score) || 7.8,
            year: it.aired_on ? Number(String(it.aired_on).slice(0, 4)) : 2024,
            status: it.status === 'ongoing' ? 'Онгоинг' : it.status === 'anons' ? 'Анонс' : 'Вышел',
            type: it.kind === 'movie' ? 'Фильм' : 'ТВ Сериал',
            genres: ['Аниме'],
            episodesCount: Number(it.episodes) || 12,
            currentEpisodes: Number(it.episodes_aired) || Number(it.episodes) || 12,
            shikimoriId: String(it.id),
            isOngoing: it.status === 'ongoing',
          }));
        }
      }
    } catch {
      // fallback to AniList if Shikimori CORS blocked
    }
    if (remote.length === 0 && !/[а-яА-ЯёЁ]/.test(q)) {
      remote = await fetchPublicAnimeList({ search: q, perPage: 15 });
    }
    const seen = new Set(localMatches.map((a) => a.shikimoriId));
    return jsonResponse({
      animes: [...localMatches, ...remote.filter((a) => !seen.has(a.shikimoriId))],
    });
  }

  // 4. Schedule
  if (path === '/api/anime-schedule') {
    const schedule = [
      { id: 's1', dayOfWeek: 1, dayName: 'Понедельник', time: '19:30', title: 'Блич: Тысячелетняя кровавая война — Конфликт', episodeNumber: 14, animeId: 'bleach-sennen', poster: CURATED_ANIME[2].poster, status: 'Вышел' },
      { id: 's2', dayOfWeek: 2, dayName: 'Вторник', time: '18:00', title: 'О моём перерождении в слизь', episodeNumber: 24, animeId: 'slime', poster: CURATED_ANIME[14].poster, status: 'Вышел' },
      { id: 's3', dayOfWeek: 3, dayName: 'Среда', time: '20:00', title: 'Дандадан', episodeNumber: 12, animeId: 'dandadan', poster: CURATED_ANIME[12].poster, status: 'Вышел' },
      { id: 's4', dayOfWeek: 5, dayName: 'Пятница', time: '21:30', title: 'Магическая битва', episodeNumber: 24, animeId: 'jujutsu', poster: CURATED_ANIME[11].poster, status: 'Вышел' },
      { id: 's5', dayOfWeek: 7, dayName: 'Воскресенье', time: '09:30', title: 'Ван-Пис', episodeNumber: 1123, animeId: 'onepiece', poster: CURATED_ANIME[7].poster, status: 'Онгоинг' },
    ];
    return jsonResponse({ schedule });
  }

  // 5. Hero GIF-video moments for GitHub Pages (direct verified MP4/GIF streams)
  if (path === '/api/anime/hero-gif') {
    const shikimoriId = (url.searchParams.get('shikimoriId') || '').trim();
    const romaji = (url.searchParams.get('romaji') || '').toLowerCase();
    const title = (url.searchParams.get('title') || '').toLowerCase();
    const index = Math.max(0, parseInt(url.searchParams.get('index') || '0', 10) || 0);

    type StaticClip = { mediaUrl: string; mediaType: 'video' | 'gif'; durationMs: number; source: string };
    const mk = (mediaUrl: string, durationMs: number): StaticClip => ({
      mediaUrl,
      mediaType: 'video',
      durationMs,
      source: 'tenor',
    });

    const STATIC_HERO_GIFS: Record<string, StaticClip[]> = {
      '59193': [
        mk('https://media.tenor.com/nlVhX6sy_IAAAAPo/mushoku-tensei-eris-greyrat.mp4', 6300),
        mk('https://media.tenor.com/kC75tykhMQMAAAPo/mushoku-tensei.mp4', 4800),
        mk('https://media.tenor.com/FRM3i0Iz9fYAAAPo/eris-greyrat.mp4', 6600),
        mk('https://media.tenor.com/CkwBYusYTVoAAAPo/orsted-mushoku-tensei.mp4', 5300),
      ],
      '61469': [
        mk('https://media.tenor.com/Q24Y_1uwvsYAAAPo/dio-brando-dio.mp4', 3800),
        mk('https://media.tenor.com/RshQTFk-IJwAAAPo/jotaro-kujo-vs-dio-brando-star-platinum-vs-the-world.mp4', 8900),
        mk('https://media.tenor.com/Xr-nuFld9JwAAAPo/jotaro-kujo-vs-dio-brando-star-platinum-vs-the-world.mp4', 4500),
        mk('https://media.tenor.com/tTb1b3QUqEYAAAPo/diobrando-dio.mp4', 3500),
      ],
      '56784': [
        mk('https://media.tenor.com/OuaICyRC8dYAAAPo/bleach-ichigo.mp4', 9500),
        mk('https://media.tenor.com/1BtOVtBU_h8AAAPo/byakuya-kuchiki-byakuya.mp4', 5800),
        mk('https://media.tenor.com/PSy8E4iOXwUAAAPo/ichigo-bleach.mp4', 4200),
        mk('https://media.tenor.com/FVKiPGSp-aQAAAPo/yhwach-ichigo.mp4', 3800),
      ],
      '62542': [
        mk('https://media.tenor.com/5mXu_lve3ZMAAAPo/kitahara-iori-grand-blue.mp4', 3500),
        mk('https://media.tenor.com/UABQMzWczcYAAAPo/grand-blue.mp4', 5300),
        mk('https://media.tenor.com/BQMUtflqcTsAAAPo/grand-blue-cheers.mp4', 5000),
        mk('https://media.tenor.com/pWzDTDmgLooAAAPo/grand-blue-anime.mp4', 4900),
      ],
      '1735': [
        mk('https://media.tenor.com/AU9bsIWuQBoAAAPo/naruto-sasuke.mp4', 8100),
        mk('https://media.tenor.com/e3pPjII-9B4AAAPo/naruto-sasuke.mp4', 8900),
        mk('https://media.tenor.com/tBEvb1WHyqMAAAPo/fighting-battle.mp4', 6300),
        mk('https://media.tenor.com/d4ggALZ2d-wAAAPo/uchiha-battle.mp4', 10000),
      ],
      '52991': [
        mk('https://media.tenor.com/MEVlEcJSVWQAAAPo/sousou-no-frieren-fern.mp4', 8300),
        mk('https://media.tenor.com/R9ribdNReNQAAAPo/frieren-sousou-no-frieren.mp4', 5500),
        mk('https://media.tenor.com/JoZnYPWaswwAAAPo/sousou-no-frieren-clone.mp4', 5300),
        mk('https://media.tenor.com/ZogoTW5-6x4AAAPo/frieren-sousou-no-frieren.mp4', 5000),
      ],
      '31240': [
        mk('https://media.tenor.com/65-uDXwQLYcAAAPo/reid-vs-julius-reid-astrea.mp4', 3600),
        mk('https://media.tenor.com/0Bq08sG3JN0AAAPo/julius-vs-reid-anime-fight.mp4', 10000),
        mk('https://media.tenor.com/JeGWvgaaMJ0AAAPo/rezero-rezero-fight.mp4', 7700),
        mk('https://media.tenor.com/fSKpvXBSFq4AAAPo/anime-rezero.mp4', 6100),
      ],
      '21': [
        mk('https://media.tenor.com/r3jf1SCoP_QAAAPo/wano-one-piece.mp4', 4400),
        mk('https://media.tenor.com/n4eRa9zMkAcAAAPo/luffy-luffy-wano.mp4', 9100),
        mk('https://media.tenor.com/OOK63q7JMDsAAAPo/one-piece-luffy-gear-5.mp4', 7800),
        mk('https://media.tenor.com/HaBS-FFbAAoAAAPo/luffy-luffy-gear-5.mp4', 6800),
      ],
      '62076': [
        mk('https://media.tenor.com/vfL5K3EOKjsAAAPo/smoking-behind-the-supermarket-with-you-super-no-ura-de-yani-suu-futari.mp4', 4200),
        mk('https://media.tenor.com/zTYOVs18trIAAAPo/smoking-behind-the-supermarket-yamada.mp4', 3500),
        mk('https://media.tenor.com/roYLOW2Tp0sAAAPo/yamada-tayama.mp4', 8000),
        mk('https://media.tenor.com/c-QDM9zEoeAAAAPo/yamada-sasaki.mp4', 6700),
      ],
      '1535': [
        mk('https://media.tenor.com/adObek4g7UkAAAPo/death-note-anime.mp4', 6500),
        mk('https://media.tenor.com/mSVmEbd3KMwAAAPo/death-note-anime.mp4', 6400),
        mk('https://media.tenor.com/ndltfsAueJQAAAPo/ryuk-death-note.mp4', 5400),
      ],
      '16498': [
        mk('https://media.tenor.com/K6guiGvDF9EAAAPo/levi-levi-ackerman.mp4', 8600),
        mk('https://media.tenor.com/p__PPry1CasAAAPo/aot-levi.mp4', 8500),
        mk('https://media.tenor.com/Y8d8shcrpj8AAAPo/levi-levi-ackerman.mp4', 7500),
        mk('https://media.tenor.com/N1Qb7LgVzX0AAAPo/aot-levi.mp4', 6300),
      ],
      '40748': [
        mk('https://media.tenor.com/4Sks7q4iU8UAAAPo/sukuna-jogo.mp4', 6500),
        mk('https://media.tenor.com/FA19H8FpClMAAAPo/reggie-megumi.mp4', 3600),
        mk('https://media.tenor.com/nQykMyTVXTIAAAPo/jujutsu-kaisen-gojo.mp4', 3500),
        mk('https://media.tenor.com/-I0E2FViCOsAAAPo/gojo-satoru.mp4', 3500),
      ],
      '57334': [
        mk('https://media.tenor.com/qtstWYa5V4AAAAPo/dandadan-okarun.mp4', 8000),
        mk('https://media.tenor.com/5NpcrljZD8AAAAPo/okarun-evil-eye.mp4', 7600),
        mk('https://media.tenor.com/K5W0EDpLPdAAAAPo/okarun-evil-eye.mp4', 7500),
        mk('https://media.tenor.com/vNnrUQ0YgdUAAAPo/okarun-evil-eye.mp4', 6600),
      ],
      '52299': [
        mk('https://media.tenor.com/xmuLEtMIrD8AAAPo/sung-jin-woo-jinwoo.mp4', 8000),
        mk('https://media.tenor.com/IVLl3Hv2ArQAAAPo/sung-jingwoo-vs-ant-king-sung-jinwoo-vs-beru.mp4', 7700),
        mk('https://media.tenor.com/inoUDT0j4qQAAAPo/solo-leveling-aura-anime.mp4', 7100),
        mk('https://media.tenor.com/NLKxUDW6IfsAAAPo/sung-jin-woo-jinwoo.mp4', 6400),
      ],
      '37430': [
        mk('https://media.tenor.com/BP3ScZX1CLcAAAPo/rimuru-rimuru-tempest.mp4', 9200),
        mk('https://media.tenor.com/lkZcD7y_4UIAAAPo/tensei-shitara-slime-datta-ken-rimuru-tempest.mp4', 8600),
        mk('https://media.tenor.com/IF_TzedA6NsAAAPo/rimuru-vs.mp4', 7900),
        mk('https://media.tenor.com/JwQ6NcY-22EAAAPo/luiggicar-gif-rimuru.mp4', 6200),
      ],
      '44511': [
        mk('https://media.tenor.com/JIDgQWu8l7UAAAPo/chainsaw-man-denji.mp4', 4500),
        mk('https://media.tenor.com/MRzeMeISoXQAAAPo/final-strike-yuji-vs-denji.mp4', 8800),
        mk('https://media.tenor.com/Z0r6Pl8Nq2gAAAPo/makima-denji.mp4', 6600),
        mk('https://media.tenor.com/K3Bs_W3C5rQAAAPo/chainsaw-man-denji.mp4', 5800),
      ],
      '38000': [
        mk('https://media.tenor.com/eQTisK6lZb8AAAPo/tanjiro-inosuke.mp4', 7300),
        mk('https://media.tenor.com/nk5FTsWRSc0AAAPo/tanjiro-kamado-transparent-world.mp4', 7500),
        mk('https://media.tenor.com/cE7qE7f43_YAAAPo/hand-demon-tanjiro-kamado.mp4', 5400),
        mk('https://media.tenor.com/vmpbViQZ3TIAAAPo/demon-slayer-akaza.mp4', 5300),
      ],
      '5114': [
        mk('https://media.tenor.com/m5i_0VgHcfgAAAPo/fullmetal-alchemist-edward-elric.mp4', 5600),
        mk('https://media.tenor.com/TqQBJWWitAYAAAPo/fullmetal-alchemist-edward-elric.mp4', 5000),
        mk('https://media.tenor.com/mo7Iv65XLikAAAPo/fullmetal-alchemist-bradley.mp4', 4100),
      ],
    };

    let items = STATIC_HERO_GIFS[shikimoriId];
    if (!items) {
      const hay = `${romaji} ${title}`;
      const matchers: [RegExp, string][] = [
        [/frieren|фрирен/, '52991'],
        [/jujutsu|магическ/, '40748'],
        [/titan|титан|shingeki/, '16498'],
        [/naruto|наруто/, '1735'],
        [/bleach|блич/, '56784'],
        [/solo leveling|поднятие уровня/, '52299'],
        [/demon slayer|kimetsu|клинок|истребитель/, '38000'],
        [/one piece|ван-пис|ванпис/, '21'],
        [/chainsaw|бензопил/, '44511'],
        [/mushoku|безработн/, '59193'],
        [/jojo|джоджо/, '61469'],
        [/re:zero|rezero|с нуля/, '31240'],
        [/slime|tensura|слиз/, '37430'],
        [/dandadan|дандадан/, '57334'],
        [/death note|тетрадь смерти/, '1535'],
        [/grand blue|необъятный/, '62542'],
        [/alchemist|алхимик/, '5114'],
      ];
      for (const [re, id] of matchers) {
        if (re.test(hay)) {
          items = STATIC_HERO_GIFS[id];
          break;
        }
      }
    }
    if (!items || items.length === 0) {
      items = [
        ...STATIC_HERO_GIFS['52991'].slice(0, 1),
        ...STATIC_HERO_GIFS['40748'].slice(0, 1),
        ...STATIC_HERO_GIFS['52299'].slice(0, 1),
        ...STATIC_HERO_GIFS['16498'].slice(0, 1),
      ];
    }

    const picked = items[index % items.length] || null;
    return jsonResponse({
      mediaUrl: picked?.mediaUrl || null,
      mediaType: picked?.mediaType || null,
      durationMs: picked?.durationMs || null,
      source: picked?.source || null,
      total: items.length,
      items,
    });
  }

  // 6. Accurate mainline Seasons lookup (Shikimori franchise sequel/prequel BFS + curated fallback)
  const seasonsMatch = path.match(/^\/api\/anime\/([^/]+)\/seasons$/);
  if (seasonsMatch) {
    const rawId = decodeURIComponent(seasonsMatch[1]).replace(/^shiki_/, '');
    if (/^\d+$/.test(rawId)) {
      try {
        const frRes = await (nativeFetchRef || window.fetch)(
          `https://shikimori.io/api/animes/${encodeURIComponent(rawId)}/franchise`
        );
        if (frRes.ok) {
          const fr = await frRes.json();
          const nodes: any[] = Array.isArray(fr?.nodes) ? fr.nodes : [];
          const links: any[] = Array.isArray(fr?.links) ? fr.links : [];
          const nodeMap = new Map<string, any>();
          for (const n of nodes) nodeMap.set(String(n.id), n);

          const adj = new Map<string, Set<string>>();
          for (const l of links) {
            const rel = String(l.relation || '').toLowerCase();
            if (rel !== 'sequel' && rel !== 'prequel') continue;
            const s = String(l.source_id || l.source);
            const t = String(l.target_id || l.target);
            if (!s || !t) continue;
            if (!adj.has(s)) adj.set(s, new Set());
            if (!adj.has(t)) adj.set(t, new Set());
            adj.get(s)!.add(t);
            adj.get(t)!.add(s);
          }

          const visited = new Set<string>();
          const queue: string[] = [rawId];
          visited.add(rawId);
          while (queue.length > 0) {
            const cur = queue.shift()!;
            for (const nxt of adj.get(cur) || []) {
              if (!visited.has(nxt)) {
                visited.add(nxt);
                queue.push(nxt);
              }
            }
          }

          const excludedKindRe = /(ona|ova|music|pv|cm|special)/i;
          const chainNodes = Array.from(visited)
            .map((id) => nodeMap.get(id))
            .filter((n) => n && (String(n.id) === rawId || !excludedKindRe.test(String(n.kind || ''))))
            .sort((a, b) => (Number(a.year) || 9999) - (Number(b.year) || 9999) || Number(a.id) - Number(b.id));

          if (chainNodes.length > 0) {
            let tvCount = 0;
            const seasons = chainNodes.map((n) => {
              const kindStr = String(n.kind || 'TV');
              const isMovie = /movie|фильм/i.test(kindStr);
              const isTvSpecial = /tv_special|спец/i.test(kindStr);
              let seasonLabel = kindStr;
              if (isMovie) seasonLabel = 'Фильм';
              else if (isTvSpecial) seasonLabel = 'Финал (Спецвыпуск)';
              else {
                tvCount += 1;
                seasonLabel = `${tvCount} сезон`;
              }
              return {
                id: `shiki_${n.id}`,
                shikimoriId: String(n.id),
                title: String(n.name || 'Сезон'),
                year: Number(n.year) || 2024,
                kind: isMovie ? 'Фильм' : 'ТВ Сериал',
                poster: n.image_url ? (String(n.image_url).startsWith('http') ? String(n.image_url) : `https://shikimori.io${n.image_url}`) : FALLBACK_POSTER,
                seasonLabel,
              };
            });
            return jsonResponse({ seasons });
          }
        }
      } catch {
        // fallback below
      }
    }

    const found = CURATED_ANIME.find((a) => a.shikimoriId === rawId);
    return jsonResponse({
      seasons: found
        ? [
            {
              id: `shiki_${rawId}`,
              shikimoriId: rawId,
              title: found.title,
              year: found.year,
              kind: found.type,
              poster: found.poster,
              seasonLabel: `${found.season || 1} сезон`,
            },
          ]
        : [],
    });
  }

  // 8. Static Account & VIP & Library Store (needed before player resolve so VIP status is checked)
  const store = readStaticStore();
  const activeKey = getActiveAccountKey();

  // 7. Player resolve (direct Kodik API metadata lookup; uses connected Worker/Server for VIP ad-free streams)
  if (path === '/api/player/resolve') {
    const shikimoriId = url.searchParams.get('shikimoriId') || '';
    const title = url.searchParams.get('title') || 'Аниме';
    const activeAcc = activeKey && store[activeKey] ? enrichStaticUser(store[activeKey]) : null;
    const isVipUser = Boolean(activeAcc?.isPremium);
    const apiBase = getConfiguredApiBase();

    if (isVipUser && apiBase) {
      try {
        const workerParams = new URLSearchParams(url.searchParams);
        workerParams.set('vip', '1');
        const wRes = await (nativeFetchRef || window.fetch)(
          `${apiBase}/api/player/resolve?${workerParams.toString()}`,
          {
            cache: 'no-store',
            signal: AbortSignal.timeout(8500),
          }
        );
        if (wRes.ok) {
          const wData = await wRes.json();
          const prefixed = prefixRelativeApiUrls(wData, apiBase);
          return jsonResponse({
            ...prefixed,
            isPremium: true,
          });
        }
      } catch {
        // fallback gracefully to standard Kodik metadata below
      }
    }

    let embedUrl = shikimoriId
      ? `https://kodikplayer.com/find-player?shikimoriID=${encodeURIComponent(shikimoriId)}`
      : `https://kodikplayer.com/find-player?title=${encodeURIComponent(title)}`;

    const foundMeta = CURATED_ANIME.find((a) => a.shikimoriId === shikimoriId);
    let totalEpisodes = foundMeta?.episodesCount || foundMeta?.currentEpisodes || 12;

    try {
      const apiParams = new URLSearchParams({ token: '447d179e875efe44217f20d1ee2146be' });
      if (shikimoriId) {
        apiParams.set('shikimoriID', shikimoriId);
        apiParams.set('url', 'https://shikimori.one');
      } else {
        apiParams.set('title', title);
      }
      const kRes = await (nativeFetchRef || window.fetch)(
        `https://kodik-api.com/get-player?${apiParams.toString()}`
      );
      if (kRes.ok) {
        const kJson = await kRes.json();
        if (typeof kJson?.link === 'string' && kJson.link) {
          embedUrl = kJson.link.startsWith('//') ? `https:${kJson.link}` : kJson.link;
        }
        if (Number(kJson?.total) > 0) {
          totalEpisodes = Number(kJson.total);
        }
      }
    } catch {
      // keep default embedUrl
    }

    return jsonResponse({
      isPremium: isVipUser,
      canDownload720: isVipUser,
      sources: [
        {
          id: 'main',
          name: 'HD Плеер (Все озвучки)',
          type: 'kodik',
          embedUrl,
          quality: '720p HD',
          isDefault: true,
          description: 'Плеер с выбором озвучек',
        },
      ],
      translations: [],
      episodes: Array.from({ length: Math.min(totalEpisodes, 1500) }, (_, idx) => ({
        number: idx + 1,
        title: `Серия ${idx + 1}`,
        duration: '24 мин',
      })),
    });
  }

  if (path === '/api/auth/register' && method === 'POST') {
    const name = String(body.name || '').trim().slice(0, 32);
    const password = String(body.password || '');
    if (name.length < 2) return jsonResponse({ error: 'Имя должно содержать от 2 символов.' }, 400);
    if (password.length < 4) return jsonResponse({ error: 'Пароль должен содержать от 4 символов.' }, 400);
    const accountKey = `user:${name.toLowerCase()}`;
    if (store[accountKey]) {
      return jsonResponse({ error: 'Аккаунт с таким именем уже существует. Нажмите «Войти».' }, 409);
    }
    const userId = String(1000000 + Math.floor(Math.random() * 9000000));
    store[accountKey] = {
      user: {
        userId,
        name,
        email: '',
        provider: 'local',
        accountKey,
        avatar: `https://api.dicebear.com/7.x/bottts/svg?seed=${encodeURIComponent(name)}`,
        level: 1,
      },
      favorites: [],
      history: [],
      stats: { totalSeconds: 0, watchedEpisodes: [], recentEvents: [] },
    };
    writeStaticStore(store);
    setActiveAccountKey(accountKey);
    return jsonResponse({ user: enrichStaticUser(store[accountKey]), token: accountKey });
  }

  if (path === '/api/auth/login' && method === 'POST') {
    const name = String(body.name || '').trim().slice(0, 32);
    const password = String(body.password || '');
    if (!name || password.length < 4) {
      return jsonResponse({ error: 'Введите корректные имя и пароль.' }, 400);
    }
    const accountKey = `user:${name.toLowerCase()}`;
    if (!store[accountKey]) {
      return jsonResponse({ error: 'Аккаунт не найден. Переключитесь на «Регистрация».' }, 401);
    }
    writeStaticStore(store);
    setActiveAccountKey(accountKey);
    return jsonResponse({ user: enrichStaticUser(store[accountKey]), token: accountKey });
  }

  if (path === '/api/auth/me') {
    if (!activeKey || !store[activeKey]) {
      return jsonResponse({ user: null });
    }
    return jsonResponse({ user: enrichStaticUser(store[activeKey]) });
  }

  if (path === '/api/auth/logout' && method === 'POST') {
    setActiveAccountKey(null);
    return jsonResponse({ ok: true });
  }

  // Protected static routes
  const account = activeKey ? store[activeKey] : undefined;

  if (path === '/api/user/library') {
    if (!account) return jsonResponse({ error: 'Сначала войдите в аккаунт.' }, 401);
    return jsonResponse({ favorites: account.favorites || [], history: account.history || [] });
  }

  if (path === '/api/user/favorites/toggle' && method === 'POST') {
    if (!account) return jsonResponse({ error: 'Войдите в аккаунт, чтобы сохранять избранное.' }, 401);
    const anime = body.anime;
    if (!anime?.id) return jsonResponse({ error: 'Некорректные данные.' }, 400);
    const idx = account.favorites.findIndex(
      (f) => f.id === anime.id || (anime.shikimoriId && f.shikimoriId === anime.shikimoriId)
    );
    let isFavorite = false;
    if (idx >= 0) {
      account.favorites.splice(idx, 1);
    } else {
      account.favorites.unshift(anime);
      isFavorite = true;
    }
    writeStaticStore(store);
    return jsonResponse({ isFavorite, favorites: account.favorites });
  }

  if (path === '/api/user/watch/event' && method === 'POST') {
    if (!account) return jsonResponse({ error: 'Требуется авторизация.' }, 401);
    const anime = body.anime;
    if (!anime?.id) return jsonResponse({ error: 'Некорректные данные.' }, 400);
    const episode = Math.max(1, Math.min(2000, parseInt(String(body.episode || '1'), 10) || 1));
    const secondsDelta = Math.max(0, Math.min(60, Math.floor(Number(body.secondsDelta) || 0)));
    const nowIso = new Date().toISOString();

    const prev = account.history.find(
      (h) => h.animeId === anime.id || (anime.shikimoriId && h.shikimoriId === anime.shikimoriId)
    );
    const entry: WatchHistoryItem = {
      animeId: anime.id,
      shikimoriId: anime.shikimoriId,
      title: anime.title,
      titleRomaji: anime.titleRomaji,
      poster: anime.poster,
      backdrop: anime.backdrop,
      rating: anime.rating || 8.0,
      year: anime.year || 2024,
      type: anime.type || 'ТВ Сериал',
      genres: anime.genres,
      episode,
      secondsWatched: (prev?.episode === episode ? prev.secondsWatched : 0) + secondsDelta,
      watchedAt: nowIso,
    };
    account.history = [
      entry,
      ...account.history.filter(
        (h) => h.animeId !== entry.animeId && (!entry.shikimoriId || h.shikimoriId !== entry.shikimoriId)
      ),
    ].slice(0, 120);

    account.stats.totalSeconds += secondsDelta;
    const epToken = `${anime.shikimoriId || anime.id}:ep:${episode}`;
    if (!account.stats.watchedEpisodes.includes(epToken)) {
      account.stats.watchedEpisodes.push(epToken);
    }
    const latest = account.stats.recentEvents[0];
    if (latest && latest.title === anime.title && latest.episode === episode) {
      latest.seconds += secondsDelta;
      latest.timestamp = nowIso;
    } else {
      account.stats.recentEvents.unshift({
        title: anime.title,
        episode,
        seconds: secondsDelta,
        timestamp: nowIso,
      });
      account.stats.recentEvents = account.stats.recentEvents.slice(0, 30);
    }
    writeStaticStore(store);

    const enriched = enrichStaticUser(account);
    return jsonResponse({
      ok: true,
      history: account.history,
      stats: enriched.isPremium ? formatStats(account) : undefined,
    });
  }

  if (path === '/api/user/history' && method === 'DELETE') {
    if (!account) return jsonResponse({ error: 'Требуется авторизация.' }, 401);
    account.history = [];
    writeStaticStore(store);
    return jsonResponse({ ok: true, history: [] });
  }

  // Admin Panel fallback in static hosting (SHA-256 passcode check, zero plaintext)
  if (path === '/api/admin/login' && method === 'POST') {
    const pass = String(body.password || '').trim();
    const expectedHash = '51e3861b6602953a7911fe3aa2f867f6d8316c94520666232dac530a5490d602';
    try {
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pass));
      const hex = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      if (hex !== expectedHash) {
        return jsonResponse({ error: 'Неверный пароль администратора.' }, 401);
      }
      const token = `static_adm_${expectedHash.slice(0, 16)}`;
      return jsonResponse({ ok: true, adminToken: token });
    } catch {
      return jsonResponse({ error: 'Ошибка проверки пароля.' }, 500);
    }
  }

  if (path.startsWith('/api/admin/')) {
    const authHeader =
      init?.headers && typeof (init.headers as Record<string, string>).Authorization === 'string'
        ? (init.headers as Record<string, string>).Authorization
        : init?.headers instanceof Headers
        ? init.headers.get('Authorization') || ''
        : '';
    const expectedStaticTok = 'Bearer static_adm_51e3861b6602953a';
    if (authHeader !== expectedStaticTok) {
      return jsonResponse({ error: 'Требуется вход администратора.' }, 401);
    }

    if (path === '/api/admin/users') {
      const q = (url.searchParams.get('q') || '').trim().toLowerCase();
      const users = Object.values(store)
        .map((acc) => {
          const enriched = enrichStaticUser(acc);
          return {
            userId: String(enriched.userId || ''),
            name: String(enriched.name || ''),
            isPremium: Boolean(enriched.isPremium),
            remainingDays: Number(enriched.remainingDays || 0),
            premiumExpiresAt: enriched.premiumExpiresAt || null,
            favoritesCount: (acc.favorites || []).length,
            historyCount: (acc.history || []).length,
            createdAt: new Date().toISOString(),
          };
        })
        .filter((u) => !q || u.userId.includes(q) || u.name.toLowerCase().includes(q));
      return jsonResponse({ users });
    }

    if (path === '/api/admin/vip/grant' && method === 'POST') {
      const targetId = String(body.userId || '').trim();
      const days = Math.max(1, Math.min(3650, parseInt(String(body.days || '30'), 10) || 30));
      if (!/^\d{7}$/.test(targetId)) {
        return jsonResponse({ error: 'Введите корректный 7-значный ID пользователя.' }, 400);
      }
      const entry = Object.entries(store).find(([, acc]) => String(acc.user?.userId || '') === targetId);
      if (!entry) {
        return jsonResponse({ error: `Пользователь с ID ${targetId} не найден.` }, 404);
      }
      const [, acc] = entry;
      const now = Date.now();
      const baseStart = acc.vip && Date.parse(acc.vip.expiresAt) > now ? Date.parse(acc.vip.expiresAt) : now;
      acc.vip = {
        plan: days === 30 ? '30days' : 'admin',
        activatedAt: new Date(now).toISOString(),
        expiresAt: new Date(baseStart + days * 24 * 60 * 60 * 1000).toISOString(),
      };
      writeStaticStore(store);
      return jsonResponse({
        ok: true,
        userId: targetId,
        message: `VIP на ${days} дн. успешно выдан пользователю ${acc.user?.name || ''} (ID: ${targetId}).`,
      });
    }

    if (path === '/api/admin/vip/revoke' && method === 'POST') {
      const targetId = String(body.userId || '').trim();
      if (!/^\d{7}$/.test(targetId)) {
        return jsonResponse({ error: 'Введите корректный 7-значный ID пользователя.' }, 400);
      }
      const entry = Object.entries(store).find(([, acc]) => String(acc.user?.userId || '') === targetId);
      if (!entry) {
        return jsonResponse({ error: `Пользователь с ID ${targetId} не найден.` }, 404);
      }
      const [, acc] = entry;
      delete acc.vip;
      writeStaticStore(store);
      return jsonResponse({
        ok: true,
        userId: targetId,
        message: `VIP снят с пользователя ${acc.user?.name || ''} (ID: ${targetId}).`,
      });
    }
  }

  if (path === '/api/vip/trial' || path === '/api/vip/buy') {
    return jsonResponse({ error: 'Покупка VIP (300 звёзд) доступна через Telegram @ken_wite по вашему ID.' }, 403);
  }

  if (path === '/api/vip/stats') {
    if (!account) return jsonResponse({ error: 'Сначала войдите в аккаунт.' }, 401);
    const enriched = enrichStaticUser(account);
    if (!enriched.isPremium) {
      return jsonResponse({ error: 'Статистика просмотров доступна только с активной VIP-подпиской.' }, 403);
    }
    return jsonResponse({ stats: formatStats(account) });
  }

  if (path === '/api/player/download-link' && method === 'POST') {
    if (!account) return jsonResponse({ error: 'Сначала войдите в аккаунт.' }, 401);
    const enriched = enrichStaticUser(account);
    if (!enriched.isPremium) {
      return jsonResponse({ error: 'Скачивание 720p доступно только с VIP-подпиской.' }, 403);
    }
    return jsonResponse({
      downloadUrl: '',
      message: 'Скачивание 720p доступно при подключённом сервере.',
    }, 400);
  }

  // AI Sensei / Recommend / Analyze local graceful responses in static hosting
  if (path === '/api/ai/recommend' && method === 'POST') {
    const mood = String(body.mood || '');
    const picks = shuffle(CURATED_ANIME).slice(0, 4).map((a) => ({
      title: a.title,
      titleRomaji: a.titleRomaji || '',
      year: a.year,
      rating: a.rating,
      genres: a.genres,
      whyWatch: a.description,
      matchReason: mood ? `Отлично подходит под настроение «${mood}»` : 'Высокий рейтинг и захватывающий сюжет',
      episodesCount: a.episodesCount || 12,
    }));
    return jsonResponse({ recommendations: picks });
  }

  if (path === '/api/ai/analyze' && method === 'POST') {
    const anime = body.anime || {};
    return jsonResponse({
      analysis: {
        spoilerFreePitch: anime.description || 'Захватывающий аниме-тайтл с яркими персонажами и сильной атмосферой.',
        keyStrengths: ['Проработанные персонажи', 'Качественная визуальная постановка', 'Запоминающийся саундтрек'],
        targetAudience: 'Любителям динамичных историй и глубокого сюжета',
        pacingNote: 'Сбалансированный темп повествования',
        verdict: `Рекомендуем к просмотру в MB UNIVERSE (${anime.rating || 8.5}/10).`,
      },
    });
  }

  if (path === '/api/ai/chat' && method === 'POST') {
    const q = String(body.message || '').toLowerCase();
    const matched = CURATED_ANIME.filter(
      (a) =>
        q.includes(a.title.toLowerCase().slice(0, 6)) ||
        a.genres.some((g) => q.includes(g.toLowerCase()))
    );
    const sample = (matched.length > 0 ? matched : shuffle(CURATED_ANIME)).slice(0, 3);
    return jsonResponse({
      reply:
        `Вот отличные варианты для просмотра прямо сейчас:\n\n` +
        sample.map((a) => `• **${a.title}** (${a.year}, ★ ${a.rating}) — ${a.description}`).join('\n\n'),
    });
  }

  return jsonResponse({ ok: true });
}

export function installStaticPagesFetchFallback() {
  if (typeof window === 'undefined' || nativeFetchRef !== null) return;
  const host = window.location.hostname || '';
  const isGitHubPages = host.endsWith('.github.io') || host.endsWith('.pages.dev');
  const isKnownBackendHost =
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host.endsWith('.run.app');

  if (isKnownBackendHost && !isGitHubPages) {
    return;
  }

  try {
    const curUrl = new URL(window.location.href);
    const serverParam = curUrl.searchParams.get('server');
    if (serverParam !== null) {
      setConfiguredApiBase(serverParam);
      curUrl.searchParams.delete('server');
      window.history.replaceState({}, '', curUrl.toString());
    }
  } catch {
    // ignore invalid query
  }

  const origFetch = window.fetch.bind(window);
  nativeFetchRef = origFetch;
  let staticHostDetected = isGitHubPages;

  const forwardToRemoteServer = async (
    apiBase: string,
    urlStr: string,
    init?: RequestInit
  ): Promise<Response | null> => {
    try {
      const parsed = new URL(urlStr, window.location.origin);
      const apiIdx = parsed.pathname.indexOf('/api/');
      if (apiIdx < 0) return null;
      const apiPathAndQuery = `${parsed.pathname.slice(apiIdx)}${parsed.search}`;
      const res = await origFetch(`${apiBase}${apiPathAndQuery}`, {
        ...init,
        credentials: 'include',
      });
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('application/json')) {
        const data = await res.json();
        const prefixed = prefixRelativeApiUrls(data, apiBase);
        return jsonResponse(prefixed, res.status);
      }
      return res;
    } catch {
      return null;
    }
  };

  const wrappedFetch = async (
    input: RequestInfo | URL,
    init?: RequestInit
  ): Promise<Response> => {
    const urlStr =
      typeof input === 'string'
        ? input
        : input instanceof Request
        ? input.url
        : String(input);
    const isApiCall = urlStr.startsWith('/api/') || urlStr.includes('/api/');

    if (!isApiCall) {
      return origFetch(input, init);
    }

    const apiBase = getConfiguredApiBase();
    if (apiBase && staticHostDetected) {
      const mode = await probeApiBase(apiBase);
      if (mode === 'server') {
        const remoteRes = await forwardToRemoteServer(apiBase, urlStr, init);
        if (remoteRes) return remoteRes;
      }
    }

    if (staticHostDetected) {
      return handleStaticApi(urlStr, init);
    }

    try {
      const res = await origFetch(input, init);
      const ct = (res.headers.get('content-type') || '').toLowerCase();
      if ((res.status === 404 || res.status === 405 || !ct.includes('application/json')) && !res.ok) {
        staticHostDetected = true;
        if (apiBase) {
          const mode = await probeApiBase(apiBase);
          if (mode === 'server') {
            const remoteRes = await forwardToRemoteServer(apiBase, urlStr, init);
            if (remoteRes) return remoteRes;
          }
        }
        return handleStaticApi(urlStr, init);
      }
      return res;
    } catch {
      staticHostDetected = true;
      if (apiBase) {
        const mode = await probeApiBase(apiBase);
        if (mode === 'server') {
          const remoteRes = await forwardToRemoteServer(apiBase, urlStr, init);
          if (remoteRes) return remoteRes;
        }
      }
      return handleStaticApi(urlStr, init);
    }
  };

  try {
    Object.defineProperty(window, 'fetch', {
      value: wrappedFetch,
      configurable: true,
      writable: true,
    });
  } catch {
    // Some browsers lock window.fetch as read-only; fail gracefully without breaking app startup
  }
}
