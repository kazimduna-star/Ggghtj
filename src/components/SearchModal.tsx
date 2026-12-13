import React, { useState, useMemo, useEffect } from 'react';
import { Search, X, Star, Bot, Globe, Loader2 } from 'lucide-react';
import { Anime } from '../types';

interface SearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSelectAnime: (anime: Anime) => void;
  localDataset: Anime[];
  onAskAi: (query: string) => void;
}

export const SearchModal: React.FC<SearchModalProps> = ({
  isOpen,
  onClose,
  onSelectAnime,
  localDataset,
  onAskAi,
}) => {
  const [query, setQuery] = useState('');
  const [externalResults, setExternalResults] = useState<Anime[]>([]);
  const [searchingExternal, setSearchingExternal] = useState(false);

  const localResults = useMemo(() => {
    if (!query.trim()) return localDataset.slice(0, 8);
    const q = query.toLowerCase();
    return localDataset.filter(
      (a) =>
        a.title.toLowerCase().includes(q) ||
        a.titleRomaji?.toLowerCase().includes(q) ||
        a.genres.some((g) => g.toLowerCase().includes(q)) ||
        a.studio?.toLowerCase().includes(q)
    );
  }, [query, localDataset]);

  useEffect(() => {
    if (!isOpen || query.trim().length < 2) {
      setExternalResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setSearchingExternal(true);
      try {
        const res = await fetch(`/api/anime/external-search?q=${encodeURIComponent(query.trim())}`);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data?.animes)) {
            setExternalResults(data.animes);
          }
        }
      } catch {
        // ignore external search failure
      } finally {
        setSearchingExternal(false);
      }
    }, 450);

    return () => clearTimeout(timer);
  }, [query, isOpen]);

  const combinedResults = useMemo(() => {
    const seen = new Set(localResults.map((a) => a.titleRomaji?.toLowerCase() || a.title.toLowerCase()));
    const extra = externalResults.filter(
      (ext) => !seen.has((ext.titleRomaji || ext.title).toLowerCase())
    );
    return [...localResults, ...extra];
  }, [localResults, externalResults]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center p-3 sm:p-6 safe-area-pt bg-black/85 backdrop-blur-md">
      <div className="w-full max-w-3xl bg-[#111420] border border-white/10 rounded-3xl overflow-hidden shadow-2xl max-h-[85vh] flex flex-col mt-4 sm:mt-12">
        {/* Search Input Bar */}
        <div className="p-4 sm:p-5 border-b border-white/5 flex items-center gap-3 bg-[#151926]">
          <Search className="w-5 h-5 text-purple-400 flex-shrink-0" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск аниме по каталогу..."
            className="w-full bg-transparent text-white text-sm sm:text-base outline-none placeholder-slate-500"
          />
          {searchingExternal && <Loader2 className="w-4 h-4 text-purple-400 animate-spin flex-shrink-0" />}
          {query && (
            <button
              onClick={() => setQuery('')}
              className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            onClick={onClose}
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* AI Quick prompt banner */}
        {query.trim().length > 2 && (
          <div className="px-4 py-3 bg-purple-950/30 border-b border-purple-500/20 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-purple-200">
              <Bot className="w-4 h-4 text-purple-400" />
              <span>Спросить AI Сенсея про «{query}»</span>
            </div>
            <button
              onClick={() => {
                onAskAi(`Расскажи подробно про аниме "${query}" и похожее на него`);
                onClose();
              }}
              className="px-3 py-1 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold transition-colors cursor-pointer"
            >
              Спросить AI
            </button>
          </div>
        )}

        {/* Results List */}
        <div className="p-4 overflow-y-auto flex-1 space-y-2">
          {combinedResults.length === 0 ? (
            <div className="text-center py-12 text-slate-400">
              <p className="text-sm mb-2">
                {searchingExternal
                  ? 'Поиск по каталогу аниме...'
                  : `По запросу «${query}» ничего не найдено.`}
              </p>
              {!searchingExternal && (
                <button
                  onClick={() => {
                    onAskAi(`Посоветуй аниме по запросу: ${query}`);
                    onClose();
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-purple-600 text-white text-xs font-bold cursor-pointer"
                >
                  <Bot className="w-4 h-4" /> Попросить AI Сенсея найти тайтлы
                </button>
              )}
            </div>
          ) : (
            combinedResults.map((anime) => (
              <div
                key={anime.id}
                onClick={() => {
                  onSelectAnime(anime);
                  onClose();
                }}
                className="flex items-center gap-4 p-3 rounded-2xl bg-white/5 hover:bg-purple-600/15 border border-white/5 hover:border-purple-500/30 cursor-pointer transition-all group"
              >
                <img
                  src={anime.poster || './fallback-poster.svg'}
                  alt={anime.title}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    const target = e.currentTarget as HTMLImageElement;
                    if (!target.dataset.fb) {
                      target.dataset.fb = '1';
                      target.src = './fallback-poster.svg';
                    }
                  }}
                  className="w-14 h-20 object-cover rounded-xl shadow group-hover:scale-105 transition-transform bg-[#151926]"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <h4 className="font-extrabold text-sm text-white group-hover:text-purple-300 transition-colors truncate">
                      {anime.title}
                    </h4>
                    <span className="flex items-center gap-1 text-[11px] font-black text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded">
                      <Star className="w-3 h-3 fill-amber-400" /> {anime.rating}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 truncate">
                    {anime.titleRomaji} • {anime.year} • {anime.type}
                  </p>
                  <div className="flex gap-1.5 mt-1.5">
                    {anime.genres.slice(0, 3).map((g) => (
                      <span
                        key={g}
                        className="text-[10px] px-2 py-0.5 rounded-md bg-white/5 text-slate-300"
                      >
                        {g}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
