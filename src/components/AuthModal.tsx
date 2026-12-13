import React, { useState, useEffect } from 'react';
import {
  X,
  User,
  Crown,
  ShieldCheck,
  Lock,
  Loader2,
  AlertCircle,
  RefreshCw,
  Copy,
  Check,
  KeyRound,
} from 'lucide-react';
import { UserProfile } from '../types';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentUser: UserProfile | null;
  isPremium: boolean;
  onSuccess: (user: UserProfile, token?: string) => void;
  onLogout: () => void;
  onOpenPremium: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  currentUser,
  isPremium,
  onSuccess,
  onLogout,
  onOpenPremium,
}) => {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      setAuthError(null);
      setLoading(false);
      setCopiedId(false);
      setPassword('');
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCopyId = () => {
    if (!currentUser?.userId) return;
    navigator.clipboard.writeText(currentUser.userId);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);

    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      setAuthError('Имя должно содержать минимум 2 символа.');
      return;
    }
    if (password.length < 4) {
      setAuthError('Пароль должен содержать минимум 4 символа.');
      return;
    }

    setLoading(true);
    try {
      const endpoint = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'MB-UNIVERSE',
        },
        body: JSON.stringify({ name: trimmedName, password }),
      });

      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.user) {
        setAuthError(data?.error || 'Не удалось выполнить вход. Проверьте имя и пароль.');
        setLoading(false);
        return;
      }

      localStorage.setItem('mb_universe_user', JSON.stringify(data.user));
      onSuccess(data.user, data.token);
      setLoading(false);
      setPassword('');
      onClose();
    } catch {
      setLoading(false);
      setAuthError('Сервер авторизации временно недоступен. Попробуйте ещё раз.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
      <div className="w-full max-w-md bg-[#111420] border border-white/10 rounded-3xl p-6 sm:p-7 relative shadow-2xl max-h-[92vh] overflow-y-auto">
        <button
          onClick={onClose}
          className="absolute top-5 right-5 p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-colors cursor-pointer"
          aria-label="Закрыть"
        >
          <X className="w-4 h-4" />
        </button>

        {currentUser ? (
          <div className="text-center py-3">
            <div
              className={`w-20 h-20 mx-auto rounded-3xl overflow-hidden shadow-xl mb-4 ring-4 ${
                isPremium ? 'ring-amber-400' : 'ring-purple-500/40'
              }`}
            >
              <img
                src={currentUser.avatar}
                alt={currentUser.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>

            <h3 className="text-xl font-black text-white flex items-center justify-center gap-2 flex-wrap">
              <span>{currentUser.name}</span>
              {isPremium && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-gradient-to-r from-amber-400 to-amber-600 text-slate-950 text-xs font-black uppercase tracking-wider shadow-md shadow-amber-500/30">
                  <Crown className="w-3.5 h-3.5 fill-slate-950" />
                  VIP
                </span>
              )}
            </h3>

            {/* 7-digit Account ID box */}
            <div className="mt-3 inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-purple-600/15 border border-purple-500/30">
              <span className="text-[11px] font-bold text-slate-400 uppercase">Ваш ID:</span>
              <span className="font-mono font-black text-sm text-purple-200 tracking-wider">
                {currentUser.userId || '-------'}
              </span>
              {currentUser.userId && (
                <button
                  type="button"
                  onClick={handleCopyId}
                  className="p-1 rounded-lg bg-white/10 hover:bg-white/20 text-purple-200 transition-colors cursor-pointer"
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

            <div className="my-5 p-3.5 rounded-2xl bg-white/5 border border-white/5 grid grid-cols-2 gap-2 text-center text-xs">
              <div>
                <span className="text-slate-400 block mb-1 text-[11px]">Подписка</span>
                <span className={`font-black text-xs sm:text-sm ${isPremium ? 'text-amber-400' : 'text-slate-200'}`}>
                  {isPremium
                    ? currentUser.remainingDays
                      ? `VIP (${currentUser.remainingDays} дн.)`
                      : 'VIP Активен'
                    : 'Стандарт'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block mb-1 text-[11px]">Статус</span>
                {isPremium ? (
                  <span className="text-amber-300 font-black flex items-center justify-center gap-1 text-xs">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" /> Без рекламы
                  </span>
                ) : (
                  <span className="text-slate-400 font-bold flex items-center justify-center gap-1 text-xs">
                    <Lock className="w-3 h-3" /> Базовый
                  </span>
                )}
              </div>
            </div>

            <button
              onClick={() => {
                onClose();
                onOpenPremium();
              }}
              className="w-full mb-2.5 py-3 rounded-xl bg-gradient-to-r from-amber-500 to-purple-600 hover:from-amber-400 hover:to-purple-500 text-white font-black text-xs shadow-lg shadow-purple-600/25 flex items-center justify-center gap-2 cursor-pointer"
            >
              <Crown className="w-4 h-4" />
              <span>
                {isPremium ? 'VIP и статистика просмотров' : 'Купить VIP — 300 звёзд'}
              </span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => onLogout()}
                className="py-2.5 px-3 rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 text-xs font-bold transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Сменить аккаунт</span>
              </button>
              <button
                onClick={() => {
                  onLogout();
                  onClose();
                }}
                className="py-2.5 px-3 rounded-xl bg-red-500/20 hover:bg-red-500/30 text-red-300 text-xs font-bold transition-colors cursor-pointer"
              >
                Выйти
              </button>
            </div>
          </div>
        ) : (
          <div>
            <div className="text-center mb-5">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-purple-600/20 text-purple-400 flex items-center justify-center mb-3">
                <User className="w-6 h-6" />
              </div>
              <h3 className="text-2xl font-black text-white">
                {mode === 'login' ? 'Вход в аккаунт' : 'Регистрация'}
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                {mode === 'login'
                  ? 'Введите имя и пароль — история, избранное и VIP сохраняются в вашем профиле'
                  : 'Создайте имя и пароль — вы получите уникальный 7-значный ID'}
              </p>
            </div>

            {/* Mode switcher */}
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-white/5 border border-white/10 mb-5">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setAuthError(null);
                }}
                className={`py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  mode === 'login'
                    ? 'bg-purple-600 text-white shadow-md'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Вход
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setAuthError(null);
                }}
                className={`py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  mode === 'register'
                    ? 'bg-purple-600 text-white shadow-md'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Регистрация
              </button>
            </div>

            {authError && (
              <div className="mb-4 p-3 rounded-2xl bg-red-500/15 border border-red-500/30 text-red-200 text-xs flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-400 flex-shrink-0 mt-0.5" />
                <span>{authError}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block mb-1.5">
                  Имя пользователя
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Например: Сатору Годжо"
                    autoComplete="username"
                    minLength={2}
                    maxLength={32}
                    className="w-full pl-10 pr-4 py-3 rounded-2xl bg-white/5 border border-white/10 text-white text-xs placeholder-slate-500 outline-none focus:border-purple-500 transition-colors"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block mb-1.5">
                  Пароль
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                  <input
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Минимум 4 символа"
                    autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                    minLength={4}
                    maxLength={64}
                    className="w-full pl-10 pr-4 py-3 rounded-2xl bg-white/5 border border-white/10 text-white text-xs placeholder-slate-500 outline-none focus:border-purple-500 transition-colors"
                    required
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-black text-xs shadow-lg shadow-purple-600/30 transition-all cursor-pointer disabled:opacity-60 flex items-center justify-center gap-2"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{mode === 'login' ? 'Войти в аккаунт' : 'Создать аккаунт'}</span>
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
};
