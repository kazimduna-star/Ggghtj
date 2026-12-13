import React, { useState, useEffect } from 'react';
import {
  X,
  Play,
  Heart,
  Sparkles,
  Bot,
  Star,
  Layers,
  ChevronRight,
  Check,
  Share2,
  Calendar,
  Loader2,
} from 'lucide-react';
import { Anime, AiAnalysis, AnimeSeason } from '../types';

interface AnimeDetailsModalProps {
  anime: Anime | null;
  onClose: () => void;
  isBookmarked: boolean;
  onToggleBookmark: (anime: Anime) => void;
  onOpenPlayer: (anime: Anime) => void;
  onOpenAiSensei: (anime: Anime) => void;
}

export const AnimeDetailsModal: React.FC<AnimeDetailsModalProps> = ({
  anime,
  onClose,
  isBookmarked,
  onToggleBookmark,
  onOpenPlayer,
  onOpenAiSensei,
}) => {
  const [analysis, setAnalysis] = useState<AiAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [seasons, setSeasons] = useState<AnimeSeason[]>([]);
  const [seasonsLoading, setSeasonsLoading] = useState(false);

  const derivedShikimoriId =
    anime?.shikimoriId ||
    (anime?.id.startsWith('shiki_') ? anime.id.replace('shiki_', '') : '');

  useEffect(() => {
    setAnalysis(null);
    setAnalyzing(false);
  }, [anime?.id]);

  useEffect(() => {
    if (!anime || !derivedShikimoriId) {
      setSeasons([]);
      return;
    }
    let cancelled = false;
    setSeasonsLoading(true);
    fetch(`/api/anime/${encodeURIComponent(derivedShikimoriId)}/seasons`)
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled && Array.isArray(data?.seasons)) {
          setSeasons(data.seasons);
        }
      })
      .catch(() => {
        if (!cancelled) setSeasons([]);
      })
      .finally(() => {
        if (!cancelled) setSeasonsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [anime?.id, derivedShikimoriId]);

  if (!anime) return null;

  const handleRequestAiAnalysis = async () => {
    setAnalyzing(true);
    try {
      const res = await fetch('/api/ai/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ anime }),
      });
      const data = await res.json();
      if (data.analysis) {
        setAnalysis(data.analysis);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleShare = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSeasonWatch = (s: AnimeSeason) => {
    onOpenPlayer({
      ...anime,
      id: s.id,
      shikimoriId: s.shikimoriId,
      title: s.title,
      poster: s.poster || anime.poster,
      year: s.year || anime.year,
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/85 backdrop-blur-md overflow-y-auto">
      <div className="relative w-full max-w-4xl bg-[#111420] border border-white/10 rounded-3xl overflow-hidden my-6 shadow-2xl">
        {/* Backdrop Banner */}
        <div className="relative h-64 sm:h-80 w-full overflow-hidden">
          <img
            src={anime.backdrop || anime.poster}
            alt={anime.title}
            referrerPolicy="no-referrer"
            onError={(e) => {
              const target = e.currentTarget as HTMLImageElement;
              if (target.dataset.fb === '2') return;
              if (!target.dataset.fb && anime.poster && target.src !== anime.poster) {
                target.dataset.fb = '1';
                target.src = anime.poster;
              } else {
                target.dataset.fb = '2';
                target.src = './fallback-poster.svg';
              }
            }}
            className="w-full h-full object-cover brightness-50 scale-105"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#111420] via-[#111420]/60 to-transparent" />
          
          <button
            onClick={onClose}
            className="absolute top-4 right-4 p-2.5 rounded-full bg-black/60 hover:bg-black/80 text-white backdrop-blur-md transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>

          <button
            onClick={() => onOpenPlayer(anime)}
            className="absolute bottom-6 right-6 hidden sm:flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-gradient-to-r from-red-600 to-rose-600 hover:from-red-500 hover:to-rose-500 text-white font-black shadow-xl shadow-red-600/35 transition-all cursor-pointer group hover:scale-105"
          >
            <Play className="w-5 h-5 fill-white group-hover:scale-110 transition-transform" />
            <span>Смотреть онлайн</span>
            <span className="text-[11px] font-bold bg-white/20 px-2 py-0.5 rounded-lg ml-1">
              {anime.episodesCount ? `${anime.episodesCount} сер.` : 'HD'}
            </span>
          </button>
        </div>

        {/* Content Section */}
        <div className="relative px-5 sm:px-10 pb-10 -mt-24 sm:-mt-28">
          <div className="flex flex-col md:flex-row gap-6 items-start">
            {/* Poster Card */}
            <div className="flex-shrink-0 relative group">
              <img
                src={anime.poster}
                alt={anime.title}
                referrerPolicy="no-referrer"
                onError={(e) => {
                  const target = e.currentTarget as HTMLImageElement;
                  if (target.dataset.fb === '2') return;
                  if (!target.dataset.fb && anime.backdrop && target.src !== anime.backdrop) {
                    target.dataset.fb = '1';
                    target.src = anime.backdrop;
                  } else {
                    target.dataset.fb = '2';
                    target.src = './fallback-poster.svg';
                  }
                }}
                className="w-36 sm:w-56 aspect-[3/4] object-cover rounded-2xl shadow-2xl border border-white/10"
              />
              <button
                onClick={() => onOpenPlayer(anime)}
                className="sm:hidden absolute inset-0 bg-black/40 flex items-center justify-center rounded-2xl cursor-pointer"
              >
                <div className="p-3 rounded-full bg-red-600 text-white shadow-lg shadow-red-600/50">
                  <Play className="w-6 h-6 fill-white" />
                </div>
              </button>
            </div>

            {/* Meta & Title */}
            <div className="flex-1 w-full">
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <span className="px-3 py-1 rounded-full bg-amber-500/20 border border-amber-500/30 text-amber-300 text-xs font-black flex items-center gap-1">
                  <Star className="w-3.5 h-3.5 fill-amber-400" /> {anime.rating}
                </span>
                <span className="px-3 py-1 rounded-full bg-white/5 border border-white/10 text-xs text-slate-300">
                  {anime.year} г.
                </span>
                <span className="px-3 py-1 rounded-full bg-purple-500/20 text-purple-300 text-xs font-bold">
                  {anime.type}
                </span>
                <span
                  className={`px-3 py-1 rounded-full text-xs font-bold ${
                    anime.status === 'Онгоинг'
                      ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                      : 'bg-white/5 text-slate-400'
                  }`}
                >
                  {anime.status}
                </span>
              </div>

              <h2 className="text-2xl sm:text-3xl font-black text-white leading-tight">
                {anime.title}
              </h2>
              {anime.titleRomaji && (
                <p className="text-sm text-slate-400 mt-1 font-medium">
                  {anime.titleRomaji}
                </p>
              )}

              {/* Action Buttons */}
              <div className="flex flex-wrap gap-2.5 mt-5">
                <button
                  onClick={() => onOpenPlayer(anime)}
                  className="sm:hidden px-4 py-2.5 rounded-xl bg-purple-600 text-white text-xs font-bold flex items-center gap-2"
                >
                  <Play className="w-4 h-4 fill-white" /> Смотреть
                </button>

                <button
                  onClick={() => onToggleBookmark(anime)}
                  className={`px-4 py-2.5 rounded-xl border flex items-center gap-2 text-xs font-bold transition-all cursor-pointer ${
                    isBookmarked
                      ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                      : 'bg-white/5 hover:bg-white/10 border-white/10 text-slate-300'
                  }`}
                >
                  <Heart
                    className={`w-4 h-4 ${isBookmarked ? 'fill-rose-500 text-rose-500' : ''}`}
                  />
                  <span>{isBookmarked ? 'В избранном' : 'В избранное'}</span>
                </button>

                <button
                  onClick={() => onOpenAiSensei(anime)}
                  className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-purple-600/30 to-indigo-600/30 hover:from-purple-600/50 hover:to-indigo-600/50 border border-purple-500/40 text-purple-200 text-xs font-bold flex items-center gap-2 transition-all cursor-pointer"
                >
                  <Bot className="w-4 h-4 text-purple-400" />
                  <span>Спросить AI Сенсея</span>
                </button>

                <button
                  onClick={handleShare}
                  className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 transition-colors cursor-pointer"
                  title="Скопировать ссылку"
                >
                  {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Share2 className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          {/* Seasons & Watch Order Selector */}
          {(seasonsLoading || seasons.length > 0) && (
            <div className="mt-7 p-4 sm:p-5 rounded-2xl bg-[#151926] border border-white/10">
              <div className="flex items-center justify-between gap-2 mb-3">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-purple-400" />
                  <h4 className="font-extrabold text-sm text-white">
                    Сезоны и порядок просмотра
                  </h4>
                </div>
                {seasons.length > 0 && (
                  <span className="text-[11px] text-slate-400 font-semibold">
                    Найдено частей: {seasons.length}
                  </span>
                )}
              </div>

              {seasonsLoading && seasons.length === 0 ? (
                <div className="flex items-center gap-2 text-xs text-slate-400 py-2">
                  <Loader2 className="w-4 h-4 animate-spin text-purple-400" />
                  <span>Загрузка всех сезонов франшизы...</span>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {seasons.map((s) => {
                    const isCurrent = s.shikimoriId === derivedShikimoriId;
                    return (
                      <button
                        key={s.shikimoriId}
                        onClick={() => handleSeasonWatch(s)}
                        className={`flex items-center gap-3 p-2.5 rounded-xl border text-left transition-all cursor-pointer group ${
                          isCurrent
                            ? 'bg-purple-600/20 border-purple-500/50 shadow-md shadow-purple-600/10'
                            : 'bg-white/5 hover:bg-white/10 border-white/10 hover:border-purple-500/40'
                        }`}
                      >
                        <img
                          src={s.poster || './fallback-poster.svg'}
                          alt={s.title}
                          referrerPolicy="no-referrer"
                          onError={(e) => {
                            const target = e.currentTarget as HTMLImageElement;
                            if (!target.dataset.fb) {
                              target.dataset.fb = '1';
                              target.src = './fallback-poster.svg';
                            }
                          }}
                          className="w-11 h-14 object-cover rounded-lg flex-shrink-0 bg-[#0d101b]"
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5 mb-0.5">
                            <span
                              className={`text-[10px] font-black px-1.5 py-0.5 rounded ${
                                isCurrent
                                  ? 'bg-purple-600 text-white'
                                  : 'bg-white/10 text-purple-300'
                              }`}
                            >
                              {s.seasonLabel}
                            </span>
                            {s.year && (
                              <span className="text-[10px] text-slate-400 flex items-center gap-0.5">
                                <Calendar className="w-2.5 h-2.5" />
                                {s.year}
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-bold text-white line-clamp-1 group-hover:text-purple-300 transition-colors">
                            {s.title}
                          </p>
                        </div>
                        <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-purple-300 flex-shrink-0" />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* AI Analysis Card */}
          <div className="mt-8 p-5 rounded-2xl bg-gradient-to-r from-purple-950/30 via-indigo-950/20 to-[#151926] border border-purple-500/20">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-purple-400 animate-pulse" />
                <h4 className="font-extrabold text-sm text-white">
                  Умный AI-анализ сюжета
                </h4>
              </div>
              {!analysis && !analyzing && (
                <button
                  onClick={handleRequestAiAnalysis}
                  className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold transition-all shadow-md shadow-purple-600/20 cursor-pointer"
                >
                  Сделать AI анализ
                </button>
              )}
            </div>

            {analyzing && (
              <div className="flex items-center gap-2 text-xs text-purple-300 py-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>AI изучает сюжет, критику и отзывы...</span>
              </div>
            )}

            {analysis && (
              <div className="space-y-3 text-xs">
                <p className="text-slate-200 font-medium leading-relaxed">
                  💡 {analysis.spoilerFreePitch}
                </p>
                <div className="grid sm:grid-cols-2 gap-3 pt-2">
                  <div className="bg-black/30 p-3 rounded-xl border border-white/5">
                    <span className="text-purple-400 font-bold block mb-1">Ключевые плюсы:</span>
                    <ul className="space-y-1 text-slate-300">
                      {analysis.keyStrengths?.map((s, i) => (
                        <li key={i}>• {s}</li>
                      ))}
                    </ul>
                  </div>
                  <div className="bg-black/30 p-3 rounded-xl border border-white/5">
                    <span className="text-purple-400 font-bold block mb-1">Кому понравится:</span>
                    <p className="text-slate-300">{analysis.targetAudience}</p>
                    <span className="text-purple-400 font-bold block mt-2 mb-0.5">Темп:</span>
                    <p className="text-slate-300">{analysis.pacingNote}</p>
                  </div>
                </div>
                <div className="text-amber-300/90 font-semibold pt-1">
                  ✨ Вердикт: {analysis.verdict}
                </div>
              </div>
            )}

            {!analysis && !analyzing && (
              <p className="text-xs text-slate-400">
                Получите мгновенную выжимку без спойлеров, ключевые достоинства и совет, стоит ли начинать просмотр.
              </p>
            )}
          </div>

          {/* Plot and Metadata */}
          <div className="mt-8 pt-6 border-t border-white/10 space-y-5">
            <div>
              <h4 className="text-xs uppercase tracking-wider text-purple-400 font-black mb-2">
                Жанры
              </h4>
              <div className="flex flex-wrap gap-2">
                {anime.genres.map((g) => (
                  <span
                    key={g}
                    className="px-3 py-1 rounded-xl bg-white/5 border border-white/5 text-xs text-slate-300"
                  >
                    {g}
                  </span>
                ))}
              </div>
            </div>

            <div>
              <h4 className="text-xs uppercase tracking-wider text-purple-400 font-black mb-2">
                Сюжет
              </h4>
              <p className="text-sm text-slate-300 leading-relaxed">
                {anime.description || 'Описание отсутствует.'}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="bg-white/5 p-3.5 rounded-2xl border border-white/5">
                <span className="text-slate-400 block mb-1">Студия</span>
                <span className="font-extrabold text-white text-sm">
                  {anime.studio || 'Не указана'}
                </span>
              </div>
              <div className="bg-white/5 p-3.5 rounded-2xl border border-white/5">
                <span className="text-slate-400 block mb-1">Серии</span>
                <span className="font-extrabold text-white text-sm">
                  {anime.currentEpisodes || anime.episodesCount || '?'} / {anime.episodesCount || '?'}
                </span>
              </div>
              <div className="bg-white/5 p-3.5 rounded-2xl border border-white/5">
                <span className="text-slate-400 block mb-1">Год выпуска</span>
                <span className="font-extrabold text-white text-sm">{anime.year}</span>
              </div>
              <div className="bg-white/5 p-3.5 rounded-2xl border border-white/5">
                <span className="text-slate-400 block mb-1">Популярность</span>
                <span className="font-extrabold text-amber-400 text-sm">
                  {anime.popularity || 95}%
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
