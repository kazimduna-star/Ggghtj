import React, { useState } from 'react';
import {
  Crown,
  Check,
  CheckCircle2,
  ShieldCheck,
  Download,
  UserCheck,
  LogIn,
  CalendarClock,
  Hourglass,
  Loader2,
  BarChart3,
  Clock,
  Tv,
  Film,
  Lock,
  Send,
  Copy,
  Star,
} from 'lucide-react';
import { UserProfile, VipWatchStats } from '../types';

interface PremiumViewProps {
  currentUser?: UserProfile | null;
  isPremium?: boolean;
  expiresAt?: string | null;
  remainingDays?: number;
  watchStats?: VipWatchStats | null;
  loadingStats?: boolean;
  onRequireAuth?: () => void;
}

export const PremiumView: React.FC<PremiumViewProps> = ({
  currentUser = null,
  isPremium = false,
  expiresAt = null,
  remainingDays = 0,
  watchStats = null,
  loadingStats = false,
  onRequireAuth,
}) => {
  const [copiedId, setCopiedId] = useState(false);

  const perks = [
    {
      icon: ShieldCheck,
      text: 'Просмотр всех аниме полностью без рекламы',
    },
    {
      icon: Download,
      text: 'Скачивание видео в качестве 720p прямо на устройство',
    },
    {
      icon: BarChart3,
      text: 'Статистика просмотров в реальном времени: количество серий и часов',
    },
    {
      icon: Check,
      text: 'Синхронизация избранного, истории и VIP на любом устройстве',
    },
    {
      icon: Crown,
      text: 'Золотой значок VIP возле вашего имени в шапке и профиле',
    },
  ];

  const computedDays = React.useMemo(() => {
    if (!isPremium) return 0;
    if (typeof remainingDays === 'number' && remainingDays > 0) return remainingDays;
    if (expiresAt) {
      const diff = Date.parse(expiresAt) - Date.now();
      return diff > 0 ? Math.max(1, Math.ceil(diff / (24 * 60 * 60 * 1000))) : 0;
    }
    return 0;
  }, [isPremium, remainingDays, expiresAt]);

  const formattedExpiry = React.useMemo(() => {
    if (!isPremium || !expiresAt) return 'Не активна';
    const ts = Date.parse(expiresAt);
    if (Number.isNaN(ts)) return 'Не активна';
    return new Intl.DateTimeFormat('ru-RU', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  }, [isPremium, expiresAt]);

  const userIdStr = currentUser?.userId || '';
  const telegramBuyUrl = currentUser?.userId
    ? `https://t.me/ken_wite?text=${encodeURIComponent(
        `Привет! Хочу купить VIP на 30 дней (300 звёзд).\nМой ID: ${currentUser.userId}\nИмя: ${currentUser.name}`
      )}`
    : 'https://t.me/ken_wite';

  const handleCopyId = () => {
    if (!userIdStr) return;
    navigator.clipboard.writeText(userIdStr);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  return (
    <div className="max-w-3xl mx-auto py-6 sm:py-10 px-3 sm:px-4 space-y-6">
      {/* Header */}
      <div className="text-center space-y-2">
        <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-amber-500/15 border border-amber-500/30 text-amber-300 text-xs font-black uppercase tracking-wider">
          <Crown className="w-3.5 h-3.5" />
          <span>MB UNIVERSE VIP</span>
        </div>
        <h1 className="text-2xl sm:text-4xl font-black text-white tracking-tight">
          VIP-подписка
        </h1>
        <p className="text-xs sm:text-sm text-slate-400 max-w-lg mx-auto">
          Смотрите аниме без рекламы, скачивайте серии в 720p и отслеживайте статистику просмотров.
        </p>
      </div>

      {/* Account Requirement / Active Account Banner with 7-digit ID */}
      {!currentUser ? (
        <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/35 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-300 flex items-center justify-center flex-shrink-0">
              <LogIn className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-black text-white">
                Войдите в аккаунт для покупки VIP
              </div>
              <div className="text-xs text-amber-200/80">
                После входа вы получите личный 7-значный ID, по которому админ зачислит VIP.
              </div>
            </div>
          </div>
          <button
            onClick={() => onRequireAuth && onRequireAuth()}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs cursor-pointer whitespace-nowrap"
          >
            Войти / Создать аккаунт
          </button>
        </div>
      ) : (
        <div className="p-4 rounded-2xl bg-white/5 border border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5 text-slate-300 min-w-0 flex-wrap">
            <UserCheck className="w-4 h-4 text-purple-400 flex-shrink-0" />
            <span className="truncate">
              Аккаунт: <strong className="text-white">{currentUser.name}</strong>
            </span>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-purple-600/20 border border-purple-500/35 text-purple-200 font-mono font-black">
              <span>ID: {userIdStr || '-------'}</span>
              {userIdStr && (
                <button
                  type="button"
                  onClick={handleCopyId}
                  className="p-0.5 hover:text-white cursor-pointer"
                  title="Скопировать ID"
                >
                  {copiedId ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              )}
            </div>
          </div>

          <span
            className={`px-2.5 py-1 rounded-lg font-black text-[10px] uppercase flex-shrink-0 ${
              isPremium
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                : 'bg-white/10 text-slate-300'
            }`}
          >
            {isPremium ? 'VIP Активен' : 'Базовый аккаунт'}
          </span>
        </div>
      )}

      {/* Main VIP Card */}
      <div className="rounded-3xl bg-gradient-to-b from-[#1a1630] to-[#110e20] text-white shadow-2xl p-5 sm:p-7 border border-purple-500/30 space-y-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Статус подписки
            </span>
            <div className="flex items-center gap-2.5 mt-1 flex-wrap">
              <h2 className="text-xl sm:text-2xl font-black tracking-tight text-white">
                {isPremium ? 'VIP Активен' : 'VIP не активен'}
              </h2>
              {isPremium && (
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-emerald-500/20 border border-emerald-500/35 text-emerald-300 text-[11px] font-black uppercase">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Без рекламы • 720p</span>
                </span>
              )}
            </div>
          </div>

          <div
            className={`p-3.5 rounded-2xl border ${
              isPremium
                ? 'bg-amber-500/15 text-amber-400 border-amber-500/35'
                : 'bg-white/5 text-slate-400 border-white/10'
            }`}
          >
            <Crown className={`w-6 h-6 ${isPremium ? 'fill-amber-400/30' : ''}`} />
          </div>
        </div>

        {/* Status metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-1">
            <div className="flex items-center gap-1.5 text-slate-400 font-bold">
              <CalendarClock className="w-3.5 h-3.5 text-purple-400" />
              <span>Дата окончания VIP</span>
            </div>
            <div className="text-white font-bold text-sm">{formattedExpiry}</div>
          </div>

          <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-1">
            <div className="flex items-center gap-1.5 text-slate-400 font-bold">
              <Hourglass className="w-3.5 h-3.5 text-purple-400" />
              <span>Осталось дней</span>
            </div>
            <div className={`font-black text-sm ${isPremium ? 'text-emerald-400' : 'text-slate-300'}`}>
              {isPremium ? `${computedDays} дн.` : '0 дн.'}
            </div>
          </div>
        </div>

        {/* Telegram Stars Purchase Box (@ken_wite — 300 Stars) */}
        <div className="pt-4 border-t border-white/10 space-y-4">
          <div className="p-5 sm:p-6 rounded-2xl bg-gradient-to-br from-purple-600/25 via-indigo-900/30 to-sky-900/25 border border-amber-400/60 shadow-xl space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-amber-400 text-slate-950 text-[10px] font-black uppercase tracking-wider mb-2">
                  <Star className="w-3 h-3 fill-slate-950" />
                  <span>Telegram Stars</span>
                </span>
                <h3 className="text-lg sm:text-xl font-black text-white">
                  VIP-подписка на 30 дней
                </h3>
                <p className="text-xs text-slate-300 mt-1 max-w-md">
                  Без рекламы в плеере, скачивание видео 720p и подробная статистика просмотров.
                </p>
              </div>
              <div className="text-right">
                <div className="text-2xl sm:text-3xl font-black text-amber-300 flex items-center gap-1.5">
                  <Star className="w-6 h-6 fill-amber-400 text-amber-400" />
                  <span>300 звёзд</span>
                </div>
                <span className="text-[11px] text-slate-400 font-semibold">за 30 дней</span>
              </div>
            </div>

            {/* Step-by-step instructions with 7-digit ID */}
            <div className="p-3.5 rounded-xl bg-black/35 border border-white/10 text-xs text-slate-300 space-y-1.5">
              <div className="font-black text-white text-[11px] uppercase tracking-wider text-purple-300">
                Как подключить VIP:
              </div>
              <div>1. Войдите в аккаунт и скопируйте ваш 7-значный ID{userIdStr ? ` (${userIdStr})` : ''}.</div>
              <div>2. Нажмите кнопку ниже — откроется Telegram <strong className="text-sky-300">@ken_wite</strong>.</div>
              <div>3. Отправьте ваш ID и оплатите <strong className="text-amber-300">300 звёзд</strong> — админ зачислит VIP на ваш ID.</div>
            </div>

            {currentUser ? (
              <a
                href={telegramBuyUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full py-3.5 px-5 rounded-xl bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 hover:from-sky-400 hover:to-indigo-500 text-white font-black text-xs sm:text-sm flex items-center justify-center gap-2.5 shadow-lg shadow-sky-500/25 transition-all hover:scale-[1.01] active:scale-[0.99]"
              >
                <Send className="w-4 h-4" />
                <span>Купить VIP (300 звёзд) в @ken_wite</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={() => onRequireAuth && onRequireAuth()}
                className="w-full py-3.5 px-5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-black text-xs sm:text-sm flex items-center justify-center gap-2 shadow-lg cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>Войти, чтобы получить ID и купить VIP</span>
              </button>
            )}
          </div>
        </div>

        {/* Real-Time Watch Statistics Dashboard (VIP Feature) */}
        <div className="pt-4 border-t border-white/10 space-y-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-amber-300">
                <BarChart3 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-white font-black text-sm sm:text-base">
                  Статистика просмотров (в реальном времени)
                </h3>
                <p className="text-[11px] text-slate-400">
                  Учитываются реальные серии и время, проведённое за просмотром в плеере
                </p>
              </div>
            </div>

            {isPremium && (
              <span className="px-2.5 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[10px] font-black uppercase">
                ● Live
              </span>
            )}
          </div>

          {!isPremium ? (
            <div className="p-5 rounded-2xl bg-black/30 border border-white/10 text-center space-y-2">
              <Lock className="w-6 h-6 text-amber-400 mx-auto" />
              <p className="text-sm font-black text-white">
                Статистика доступна только с VIP
              </p>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                Подключите VIP за 300 звёзд через @ken_wite, чтобы видеть количество просмотренных серий и часов.
              </p>
            </div>
          ) : loadingStats && !watchStats ? (
            <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin text-purple-400" />
              <span>Загрузка реальной статистики...</span>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
                <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 text-center">
                  <Tv className="w-4 h-4 text-purple-400 mx-auto mb-1.5" />
                  <div className="text-lg sm:text-2xl font-black text-white tabular-nums">
                    {watchStats?.episodesWatched ?? 0}
                  </div>
                  <div className="text-[11px] text-slate-400 font-semibold">
                    Просмотрено серий
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 text-center">
                  <Clock className="w-4 h-4 text-amber-400 mx-auto mb-1.5" />
                  <div className="text-lg sm:text-2xl font-black text-amber-300 tabular-nums">
                    {watchStats?.totalHours ?? '0.0'} ч
                  </div>
                  <div className="text-[11px] text-slate-400 font-semibold truncate">
                    {watchStats?.formattedDuration || '0 сек'}
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 text-center">
                  <Film className="w-4 h-4 text-emerald-400 mx-auto mb-1.5" />
                  <div className="text-lg sm:text-2xl font-black text-white tabular-nums">
                    {watchStats?.uniqueTitles ?? 0}
                  </div>
                  <div className="text-[11px] text-slate-400 font-semibold">
                    Тайтлов начато
                  </div>
                </div>
              </div>

              {watchStats && watchStats.recentEvents.length > 0 ? (
                <div className="p-3.5 rounded-2xl bg-black/30 border border-white/10 space-y-2">
                  <div className="text-[11px] font-black uppercase tracking-wider text-slate-400">
                    Последние реальные события
                  </div>
                  <div className="space-y-1.5 max-h-48 overflow-y-auto no-scrollbar">
                    {watchStats.recentEvents.slice(0, 6).map((ev, i) => (
                      <div
                        key={`${ev.title}-${ev.episode}-${i}`}
                        className="flex items-center justify-between gap-2 text-xs py-1.5 border-b border-white/5 last:border-0"
                      >
                        <span className="text-white font-semibold truncate">
                          {ev.title}{' '}
                          <span className="text-purple-400 font-bold">• Серия {ev.episode}</span>
                        </span>
                        <span className="text-slate-400 text-[11px] flex-shrink-0 tabular-nums">
                          {ev.seconds >= 60
                            ? `${Math.floor(ev.seconds / 60)} мин`
                            : `${ev.seconds} сек`}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="p-3.5 rounded-2xl bg-black/25 border border-white/5 text-xs text-slate-400 text-center">
                  Откройте любую серию в плеере — статистика обновится автоматически в реальном времени.
                </div>
              )}
            </div>
          )}
        </div>

        {/* Perks List */}
        <div className="pt-4 border-t border-white/10 space-y-3">
          {perks.map((perk, idx) => {
            const Icon = perk.icon;
            return (
              <div key={idx} className="flex items-start gap-3 text-xs sm:text-sm font-semibold text-slate-200">
                <div className="w-5 h-5 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center flex-shrink-0 mt-0.5">
                  <Icon className="w-3 h-3" />
                </div>
                <span>{perk.text}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
