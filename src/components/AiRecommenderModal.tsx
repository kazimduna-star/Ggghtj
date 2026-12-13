import React, { useState } from 'react';
import { Sparkles, X, Star, Calendar, ArrowRight, Loader2, Compass, CheckCircle2 } from 'lucide-react';
import { AiRecommendation } from '../types';

interface AiRecommenderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectTitle: (title: string) => void;
}

const MOODS = [
  'Эпичные сражения',
  'Уютное и расслабляющее',
  'Тёмное фэнтези',
  'Романтика и слёзы',
  'Умный детектив / майндгеймс',
  'Искромётная комедия',
  'Киберпанк и фантастика',
];

const POPULAR_GENRES = [
  'Экшен',
  'Фэнтези',
  'Драма',
  'Комедия',
  'Сверхъестественное',
  'Приключения',
  'Психологическое',
  'Романтика',
];

export const AiRecommenderModal: React.FC<AiRecommenderModalProps> = ({
  isOpen,
  onClose,
  onSelectTitle,
}) => {
  const [selectedMood, setSelectedMood] = useState<string>('Эпичные сражения');
  const [selectedGenres, setSelectedGenres] = useState<string[]>(['Экшен', 'Фэнтези']);
  const [customPrompt, setCustomPrompt] = useState('');
  const [loading, setLoading] = useState(false);
  const [recommendations, setRecommendations] = useState<AiRecommendation[]>([]);
  const [error, setError] = useState<string | null>(null);

  const toggleGenre = (genre: string) => {
    setSelectedGenres((prev) =>
      prev.includes(genre) ? prev.filter((g) => g !== genre) : [...prev, genre]
    );
  };

  const handleGenerate = async () => {
    setLoading(true);
    setError(null);

    try {
      const res = await fetch('/api/ai/recommend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: customPrompt.trim() || undefined,
          mood: selectedMood,
          preferredGenres: selectedGenres,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Ошибка генерации рекомендаций');
      }

      setRecommendations(data.recommendations || []);
    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Не удалось получить рекомендации');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md overflow-y-auto">
      <div className="relative w-full max-w-3xl bg-[#111420] border border-purple-500/30 rounded-3xl overflow-hidden my-8 shadow-2xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-6 bg-gradient-to-r from-purple-900/30 via-indigo-900/20 to-[#111420] border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-purple-600 to-pink-500 flex items-center justify-center shadow-lg shadow-purple-600/20">
              <Compass className="w-5 h-5 text-white" />
            </div>
            <div>
              <h3 className="font-black text-white text-lg flex items-center gap-2">
                Умный AI-Подборщик
                <span className="px-2 py-0.5 rounded-full bg-purple-500/20 border border-purple-500/30 text-[10px] font-extrabold text-purple-300">
                  AI
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                Персональная нейро-рекомендация на основе ваших вкусов и настроения
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          {/* Mood Selector */}
          <div>
            <label className="text-xs font-black uppercase tracking-wider text-purple-400 block mb-2.5">
              1. Выберите настроение
            </label>
            <div className="flex flex-wrap gap-2">
              {MOODS.map((m) => (
                <button
                  key={m}
                  onClick={() => setSelectedMood(m)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
                    selectedMood === m
                      ? 'bg-purple-600 text-white shadow-md shadow-purple-600/30'
                      : 'bg-white/5 hover:bg-white/10 text-slate-300 border border-white/5'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          {/* Genre Selector */}
          <div>
            <label className="text-xs font-black uppercase tracking-wider text-purple-400 block mb-2.5">
              2. Любимые жанры
            </label>
            <div className="flex flex-wrap gap-2">
              {POPULAR_GENRES.map((g) => {
                const active = selectedGenres.includes(g);
                return (
                  <button
                    key={g}
                    onClick={() => toggleGenre(g)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all ${
                      active
                        ? 'bg-indigo-600/30 border border-indigo-500 text-indigo-200'
                        : 'bg-white/5 hover:bg-white/10 text-slate-400 border border-white/5'
                    }`}
                  >
                    {active && <CheckCircle2 className="w-3 h-3 text-indigo-400" />}
                    <span>{g}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Optional Prompt */}
          <div>
            <label className="text-xs font-black uppercase tracking-wider text-purple-400 block mb-2">
              3. Особые пожелания или примеры (необязательно)
            </label>
            <input
              type="text"
              value={customPrompt}
              onChange={(e) => setCustomPrompt(e.target.value)}
              placeholder="Например: 'Хочу что-то вроде Дороро, но с романтической линией'"
              className="w-full bg-white/5 border border-white/10 focus:border-purple-500 rounded-2xl px-4 py-3 text-xs text-white placeholder-slate-500 outline-none transition-colors"
            />
          </div>

          {/* Submit Button */}
          <button
            onClick={handleGenerate}
            disabled={loading}
            className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-purple-600 via-indigo-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white font-extrabold text-sm flex items-center justify-center gap-2 shadow-xl shadow-purple-600/25 transition-all disabled:opacity-50"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Анализ каталога и подбор тайтлов...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                <span>Сгенерировать подборку</span>
              </>
            )}
          </button>

          {error && (
            <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-300 text-xs">
              {error}
            </div>
          )}

          {/* Results */}
          {recommendations.length > 0 && (
            <div className="space-y-4 pt-4 border-t border-white/10">
              <h4 className="text-sm font-black text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-400" />
                Рекомендовано Сенсеем:
              </h4>

              <div className="grid gap-3 sm:grid-cols-2">
                {recommendations.map((rec, idx) => (
                  <div
                    key={idx}
                    onClick={() => {
                      onSelectTitle(rec.title);
                      onClose();
                    }}
                    className="p-4 rounded-2xl bg-[#171b29] hover:bg-[#1d2233] border border-white/5 hover:border-purple-500/40 cursor-pointer transition-all flex flex-col justify-between group"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2 mb-2">
                        <h5 className="font-extrabold text-sm text-white group-hover:text-purple-300 transition-colors">
                          {rec.title}
                        </h5>
                        <span className="flex items-center gap-1 text-xs font-black text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded-lg">
                          <Star className="w-3 h-3 fill-amber-400" /> {rec.rating}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 italic mb-2">
                        {rec.titleRomaji} ({rec.year})
                      </p>
                      <p className="text-xs text-slate-300 line-clamp-3 mb-3">
                        {rec.whyWatch}
                      </p>
                    </div>

                    <div>
                      <div className="text-[11px] text-purple-300 bg-purple-950/40 border border-purple-500/20 p-2 rounded-xl mb-3">
                        ✨ {rec.matchReason}
                      </div>
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span className="text-[11px]">{rec.genres?.slice(0, 2).join(', ')}</span>
                        <span className="flex items-center gap-1 text-purple-400 font-bold group-hover:translate-x-1 transition-transform">
                          Смотреть в каталоге <ArrowRight className="w-3 h-3" />
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
