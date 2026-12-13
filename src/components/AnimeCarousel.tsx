import React, { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Star, Heart, MoreVertical, Play } from 'lucide-react';
import { Anime } from '../types';

interface AnimeCarouselProps {
  title: string;
  icon?: React.ReactNode;
  extraAction?: React.ReactNode;
  animes: Anime[];
  onSelectAnime: (anime: Anime) => void;
  onPlayAnime: (anime: Anime) => void;
  onToggleBookmark: (anime: Anime) => void;
  isBookmarked: (id: string) => boolean;
}

export const AnimeCarousel: React.FC<AnimeCarouselProps> = ({
  title,
  icon,
  extraAction,
  animes,
  onSelectAnime,
  onPlayAnime,
  onToggleBookmark,
  isBookmarked,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [startX, setStartX] = useState(0);
  const [scrollLeft, setScrollLeft] = useState(0);
  const [hasMoved, setHasMoved] = useState(false);

  const scroll = (direction: 'left' | 'right') => {
    if (scrollRef.current) {
      const step = Math.max(340, Math.round(scrollRef.current.clientWidth * 0.78));
      const scrollAmount = direction === 'left' ? -step : step;
      scrollRef.current.scrollBy({ left: scrollAmount, behavior: 'smooth' });
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (!scrollRef.current) return;
    setIsDragging(true);
    setHasMoved(false);
    setStartX(e.pageX - scrollRef.current.offsetLeft);
    setScrollLeft(scrollRef.current.scrollLeft);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging || !scrollRef.current) return;
    e.preventDefault();
    const x = e.pageX - scrollRef.current.offsetLeft;
    const walk = (x - startX) * 1.5;
    if (Math.abs(walk) > 5) {
      setHasMoved(true);
    }
    scrollRef.current.scrollLeft = scrollLeft - walk;
  };

  const handleMouseUpOrLeave = () => {
    setIsDragging(false);
  };

  return (
    <section className="py-5 sm:py-7 select-none">
      {/* Section Header with Carousel Arrows */}
      <div className="flex items-center justify-between gap-2 mb-4 px-1">
        <div className="flex items-center gap-2 min-w-0">
          {icon}
          <h2 className="text-lg sm:text-xl font-black text-white tracking-tight flex items-center gap-2 truncate">
            {title}
          </h2>
        </div>

        {/* Extra Action + Carousel Navigation Arrows (< >) */}
        <div className="flex items-center gap-2 flex-shrink-0">
          {extraAction}
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => scroll('left')}
              className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white flex items-center justify-center transition-colors border border-white/5 cursor-pointer active:scale-95"
              aria-label="Назад"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => scroll('right')}
              className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/15 text-slate-300 hover:text-white flex items-center justify-center transition-colors border border-white/5 cursor-pointer active:scale-95"
              aria-label="Вперед"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Horizontal Scroll Area with Touch + Mouse Drag support */}
      <div
        ref={scrollRef}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUpOrLeave}
        onMouseLeave={handleMouseUpOrLeave}
        className={`flex items-start gap-3 sm:gap-4 overflow-x-auto pb-3 pt-1 scroll-smooth no-scrollbar touch-pan-x ${
          isDragging ? 'cursor-grabbing' : 'cursor-grab'
        }`}
        style={{ scrollSnapType: isDragging ? 'none' : 'x mandatory' }}
      >
        {animes.map((anime) => {
          const bookmarked = isBookmarked(anime.id);

          const handleCardClick = () => {
            if (!hasMoved) {
              onSelectAnime(anime);
            }
          };

          return (
            <div
              key={anime.id}
              className="flex-shrink-0 w-36 sm:w-44 md:w-48 lg:w-52 group cursor-pointer snap-start"
              style={{ scrollSnapAlign: 'start' }}
            >
              {/* Card Poster Container */}
              <div
                onClick={handleCardClick}
                className="relative aspect-[3/4.3] w-full rounded-2xl overflow-hidden bg-[#161a29] border border-white/5 shadow-lg group-hover:shadow-purple-500/20 group-hover:border-purple-500/40 transition-all duration-300 group-hover:-translate-y-1"
              >
                <img
                  src={anime.poster || './fallback-poster.svg'}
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
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 pointer-events-none"
                  loading="lazy"
                />

                {/* Gradient Overlays */}
                <div className="absolute inset-0 bg-gradient-to-t from-[#0e111a] via-transparent to-black/30 opacity-70 group-hover:opacity-50 transition-opacity pointer-events-none" />

                {/* Top-Left Rating & Views Pill (matching screenshot: ★ 9.3 | 70 931) */}
                <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-md border border-white/15 text-[11px] font-bold text-white shadow-md pointer-events-none">
                  <span className="flex items-center gap-0.5 text-amber-400">
                    <Star className="w-3 h-3 fill-amber-400" />
                    <span>{anime.rating.toFixed(1)}</span>
                  </span>
                  {anime.viewsCount && (
                    <>
                      <span className="text-white/40">•</span>
                      <span className="text-slate-300 font-medium text-[10px]">
                        {anime.viewsCount}
                      </span>
                    </>
                  )}
                </div>

                {/* Top-Right Quick Action Buttons (...) and [+] */}
                <div className="absolute top-2.5 right-2.5 flex items-center gap-1 z-10">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleBookmark(anime);
                    }}
                    className={`w-7 h-7 rounded-full backdrop-blur-md flex items-center justify-center transition-all cursor-pointer ${
                      bookmarked
                        ? 'bg-rose-600 text-white shadow-md shadow-rose-600/50'
                        : 'bg-black/50 hover:bg-rose-600 text-white/90 border border-white/15'
                    }`}
                    title={bookmarked ? 'Убрать из избранного' : 'Добавить в избранное'}
                  >
                    <Heart className={`w-3.5 h-3.5 ${bookmarked ? 'fill-white' : ''}`} />
                  </button>

                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectAnime(anime);
                    }}
                    className="w-7 h-7 rounded-full bg-black/50 hover:bg-white/20 text-white/90 backdrop-blur-md border border-white/15 flex items-center justify-center transition-all cursor-pointer"
                    title="Подробнее"
                  >
                    <MoreVertical className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Center Hover Play Button */}
                <div
                  onClick={(e) => {
                    e.stopPropagation();
                    onPlayAnime(anime);
                  }}
                  className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity bg-black/35 backdrop-blur-[2px] cursor-pointer"
                  title="Смотреть прямо сейчас"
                >
                  <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-violet-600 to-purple-600 text-white flex items-center justify-center shadow-xl shadow-purple-600/50 transform scale-90 group-hover:scale-100 transition-transform">
                    <Play className="w-5 h-5 fill-white ml-0.5" />
                  </div>
                </div>

                {/* Bottom Overlay Pill: Status/Episodes */}
                <div className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-purple-600/90 backdrop-blur-xs text-[10px] font-black text-white shadow-sm pointer-events-none">
                  {anime.isOngoing ? `Онгоинг • ${anime.currentEpisodes || 1} сер.` : (anime.type || 'ТВ Сериал')}
                </div>
              </div>

              {/* Title and Subtitle Info */}
              <div className="mt-2.5 px-0.5">
                <h3
                  onClick={handleCardClick}
                  className="font-bold text-white text-xs sm:text-sm line-clamp-1 group-hover:text-purple-300 transition-colors"
                  title={anime.title}
                >
                  {anime.title}
                </h3>
                <p className="text-[11px] line-clamp-1 mt-0.5">
                  <span className="text-purple-400 font-semibold">{anime.year}</span>
                  <span className="text-slate-500"> • </span>
                  <span className="text-slate-400">{anime.type || 'ТВ Сериал'}</span>
                  {anime.currentEpisodes && (
                    <>
                      <span className="text-slate-500"> • </span>
                      <span className="text-slate-400">{anime.currentEpisodes} эп.</span>
                    </>
                  )}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
