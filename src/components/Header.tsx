import React from 'react';
import {
  Flame,
  Compass,
  Calendar,
  Layers,
  Sparkles,
  Heart,
  Search,
  Moon,
  Sun,
  Menu,
  User,
  Crown,
} from 'lucide-react';
import { ViewTab, UserProfile } from '../types';
import { AnimeOnLogo } from './AnimeOnLogo';

interface HeaderProps {
  currentTab: ViewTab;
  onSelectTab: (tab: ViewTab) => void;
  onOpenSearch: () => void;
  onOpenAuth: () => void;
  onToggleDrawer: () => void;
  onOpenAiSensei: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  currentUser: UserProfile | null;
  isPremium?: boolean;
  favoritesCount: number;
}

export const Header: React.FC<HeaderProps> = ({
  currentTab,
  onSelectTab,
  onOpenSearch,
  onOpenAuth,
  onToggleDrawer,
  onOpenAiSensei,
  theme,
  onToggleTheme,
  currentUser,
  isPremium = false,
  favoritesCount,
}) => {
  const hasVip = Boolean(isPremium || currentUser?.isPremium);
  const isIosStandalone =
    typeof window !== 'undefined' &&
    Boolean((window.navigator as { standalone?: boolean }).standalone || window.matchMedia?.('(display-mode: standalone)').matches);
  const desktopTabs = [
    { id: 'home' as ViewTab, label: 'Главная', icon: Flame },
    { id: 'catalog' as ViewTab, label: 'Каталог', icon: Compass },
    { id: 'schedule' as ViewTab, label: 'Расписание', icon: Calendar },
    { id: 'collections' as ViewTab, label: 'Подборки', icon: Layers },
    { id: 'ai-finder' as ViewTab, label: 'AI Сенсей', icon: Sparkles, isAi: true },
    { id: 'premium' as ViewTab, label: 'VIP', icon: Crown, isPremium: true },
  ];

  return (
    <header
      className={`sticky top-0 z-40 bg-[#09090f] border-b border-white/5 px-3 sm:px-6 mobile-dark-top pb-2.5 sm:pb-3 transition-colors ${
        isIosStandalone ? 'ios-standalone-pt' : ''
      }`}
    >
      <div className="max-w-[1440px] mx-auto flex items-center justify-between gap-2 sm:gap-3">
        {/* Left: Brand Logo (MB UNIVERSE) */}
        <div
          onClick={() => onSelectTab('home')}
          className="cursor-pointer group flex items-center flex-shrink-0"
        >
          <AnimeOnLogo size="md" />
        </div>

        {/* Center: Desktop Navigation Bar */}
        <nav className="hidden lg:flex items-center gap-1 bg-white/5 p-1 rounded-2xl border border-white/5">
          {desktopTabs.map((t) => {
            const Icon = t.icon;
            const active = currentTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => onSelectTab(t.id)}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-purple-600 via-violet-600 to-indigo-600 text-white shadow-md shadow-purple-600/30'
                    : 'text-slate-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 ${
                    t.isAi
                      ? 'text-amber-400 animate-pulse'
                      : t.isPremium
                      ? 'text-amber-300'
                      : active
                      ? 'text-white'
                      : 'text-slate-400'
                  }`}
                />
                <span>{t.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Right: Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* AI Sensei Quick Button (Desktop) */}
          <button
            onClick={onOpenAiSensei}
            className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-purple-950/40 to-indigo-950/40 hover:from-purple-900/50 hover:to-indigo-900/50 border border-purple-500/30 text-purple-200 text-xs font-black transition-all cursor-pointer"
            title="AI Сенсей"
          >
            <Sparkles className="w-3.5 h-3.5 text-purple-400" />
            <span>AI Сенсей</span>
          </button>

          {/* Search Trigger (Desktop) */}
          <button
            onClick={onOpenSearch}
            className="hidden sm:flex items-center gap-2 p-2 sm:px-3 sm:py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white text-xs border border-white/5 transition-colors cursor-pointer"
            title="Поиск аниме"
          >
            <Search className="w-4 h-4 text-purple-400" />
            <span className="hidden xl:inline text-slate-400">Поиск аниме...</span>
          </button>

          {/* Favorites & Watch History */}
          <button
            onClick={() => onSelectTab('history')}
            className={`relative p-2.5 sm:p-2 rounded-xl transition-colors cursor-pointer ${
              currentTab === 'history'
                ? 'bg-rose-600 text-white shadow-md shadow-rose-600/30'
                : 'bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white'
            }`}
            title="Избранное и история просмотров"
            aria-label="Избранное и история просмотров"
          >
            <Heart className={`w-4 h-4 ${currentTab === 'history' ? 'fill-white' : ''}`} />
            {favoritesCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center shadow">
                {favoritesCount}
              </span>
            )}
          </button>

          {/* Theme Switcher */}
          <button
            onClick={onToggleTheme}
            className="hidden sm:flex p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white transition-colors cursor-pointer"
            title="Сменить тему"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-indigo-300" />
            )}
          </button>

          {/* User Profile / Auth Button (Desktop) */}
          {currentUser ? (
            <button
              onClick={onOpenAuth}
              className={`hidden sm:flex items-center gap-2 p-1 rounded-xl transition-colors cursor-pointer ${
                hasVip
                  ? 'bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/35'
                  : 'bg-white/5 hover:bg-white/10'
              }`}
            >
              <div className={`w-8 h-8 rounded-lg overflow-hidden ring-2 ${hasVip ? 'ring-amber-400' : 'ring-purple-500/40'}`}>
                <img
                  src={currentUser.avatar}
                  alt={currentUser.name}
                  className="w-full h-full object-cover"
                />
              </div>
              <span className="hidden md:flex items-center gap-1.5 text-xs font-bold text-white pr-2">
                <span className="max-w-[110px] truncate">{currentUser.name}</span>
                {hasVip && (
                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-md bg-gradient-to-r from-amber-400 to-amber-600 text-slate-950 text-[10px] font-black uppercase tracking-wider shadow-sm shadow-amber-500/30">
                    <Crown className="w-2.5 h-2.5 fill-slate-950" />
                    VIP
                  </span>
                )}
              </span>
            </button>
          ) : (
            <button
              onClick={onOpenAuth}
              className="hidden sm:flex px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-purple-600 via-violet-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white text-xs font-extrabold items-center gap-1.5 transition-all shadow-md shadow-purple-600/30 active:scale-95 cursor-pointer"
            >
              <User className="w-3.5 h-3.5" />
              <span>Войти</span>
            </button>
          )}

          {/* Hamburger Menu Button */}
          <button
            onClick={onToggleDrawer}
            className="p-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-white border border-white/10 transition-colors cursor-pointer active:scale-95 flex items-center justify-center"
            aria-label="Меню"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </div>
    </header>
  );
};
