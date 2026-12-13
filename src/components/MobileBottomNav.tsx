import React from 'react';
import { Home, Tv, Search, Calendar, LogIn, MessageSquareQuote } from 'lucide-react';
import { ViewTab } from '../types';

interface MobileBottomNavProps {
  currentTab: ViewTab;
  onSelectTab: (tab: ViewTab) => void;
  onOpenSearch: () => void;
  onOpenAuth: () => void;
  onOpenChat?: () => void;
  currentUser: any;
  isPremium?: boolean;
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  currentTab,
  onSelectTab,
  onOpenSearch,
  onOpenAuth,
  onOpenChat,
  currentUser,
  isPremium = false,
}) => {
  const hasVip = Boolean(isPremium || currentUser?.isPremium);
  return (
    <>
      {/* Floating Support / Community Chat Button (matching screenshot on bottom right) */}
      <div className="fixed bottom-20 right-4 z-40 lg:hidden">
        <button
          onClick={onOpenChat}
          className="w-12 h-12 rounded-2xl bg-[#17142b]/95 hover:bg-[#201c3d] text-purple-300 border border-purple-500/30 flex items-center justify-center shadow-xl shadow-purple-950/60 backdrop-blur-md active:scale-95 transition-all cursor-pointer"
          title="Связаться / AI Помощник"
          aria-label="Поддержка"
        >
          <MessageSquareQuote className="w-5 h-5 text-purple-300" />
        </button>
      </div>

      {/* Floating Dark Bottom Navigation Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 max-w-lg mx-auto px-3 pb-3 pt-1 select-none safe-area-pb lg:hidden">
        <div className="bg-[#0e0c1a]/95 backdrop-blur-xl border border-white/10 rounded-3xl px-2 py-1.5 flex items-center justify-between shadow-2xl shadow-black/90 relative">
          {/* 1. Главная */}
          <button
            onClick={() => onSelectTab('home')}
            className={`flex flex-col items-center gap-1 flex-1 py-1 transition-colors cursor-pointer ${
              currentTab === 'home'
                ? 'text-purple-400 font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Home className="w-5 h-5" />
            <span className="text-[10px] tracking-tight">Главная</span>
          </button>

          {/* 2. Каталог */}
          <button
            onClick={() => onSelectTab('catalog')}
            className={`flex flex-col items-center gap-1 flex-1 py-1 transition-colors cursor-pointer ${
              currentTab === 'catalog'
                ? 'text-purple-400 font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Tv className="w-5 h-5" />
            <span className="text-[10px] tracking-tight">Каталог</span>
          </button>

          {/* 3. Center Elevated Violet Search Button with Label (matching screenshot) */}
          <div className="flex-1 flex flex-col items-center -mt-6">
            <button
              onClick={onOpenSearch}
              className="w-13 h-13 rounded-full bg-gradient-to-tr from-violet-600 to-purple-500 text-white flex items-center justify-center shadow-[0_0_22px_rgba(168,85,247,0.6)] ring-4 ring-[#0b0a14] hover:scale-105 active:scale-95 transition-all cursor-pointer mb-0.5"
              aria-label="Поиск"
            >
              <Search className="w-5 h-5 stroke-[2.5]" />
            </button>
            <span className="text-[10px] text-slate-400 font-medium">Поиск</span>
          </div>

          {/* 4. Расписание */}
          <button
            onClick={() => onSelectTab('schedule')}
            className={`flex flex-col items-center gap-1 flex-1 py-1 transition-colors cursor-pointer ${
              currentTab === 'schedule'
                ? 'text-purple-400 font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Calendar className="w-5 h-5" />
            <span className="text-[10px] tracking-tight">Расписание</span>
          </button>

          {/* 5. Войти / Профиль */}
          <button
            onClick={onOpenAuth}
            className={`relative flex flex-col items-center gap-1 flex-1 py-1 transition-colors cursor-pointer ${
              currentUser
                ? 'text-purple-400 font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {hasVip && (
              <span className="absolute -top-0.5 right-2 px-1 py-0 rounded bg-amber-400 text-slate-950 text-[8px] font-black leading-tight uppercase">
                VIP
              </span>
            )}
            {currentUser ? (
              <div className={`w-5 h-5 rounded-full overflow-hidden ring-1 ${hasVip ? 'ring-amber-400' : 'ring-purple-400'}`}>
                <img src={currentUser.avatar} alt="User" className="w-full h-full object-cover" />
              </div>
            ) : (
              <LogIn className="w-5 h-5" />
            )}
            <span className="text-[10px] tracking-tight truncate max-w-[64px]">
              {currentUser ? currentUser.name : 'Войти'}
            </span>
          </button>
        </div>
      </nav>
    </>
  );
};
