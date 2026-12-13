import React, { useState, useEffect, useCallback } from 'react';
import {
  X,
  Shield,
  Crown,
  Search,
  CheckCircle2,
  AlertCircle,
  Loader2,
  RefreshCw,
  Trash2,
  KeyRound,
  LogOut,
  Users,
  Eye,
  EyeOff,
  Server,
  Copy,
} from 'lucide-react';
import {
  getConfiguredApiBase,
  setConfiguredApiBase,
  probeApiBase,
} from '../services/staticPagesFallback';

interface AdminUserRow {
  userId: string;
  name: string;
  isPremium: boolean;
  remainingDays: number;
  premiumExpiresAt: string | null;
  favoritesCount: number;
  historyCount: number;
  createdAt: string;
}

interface AdminModalProps {
  isOpen: boolean;
  onClose: () => void;
  onVipUpdated?: () => void;
}

export const AdminModal: React.FC<AdminModalProps> = ({ isOpen, onClose, onVipUpdated }) => {
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const [targetUserId, setTargetUserId] = useState('');
  const [grantDays, setGrantDays] = useState('30');
  const [actionLoading, setActionLoading] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [showRelayBox, setShowRelayBox] = useState(false);
  const [relayInput, setRelayInput] = useState(() => getConfiguredApiBase());
  const [relaySaving, setRelaySaving] = useState(false);
  const [relayMsg, setRelayMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchUsers = useCallback(
    async (tokenOverride?: string, q = searchQuery) => {
      const tok = tokenOverride || adminToken;
      if (!tok) return;
      setLoadingUsers(true);
      try {
        const res = await fetch(`/api/admin/users?q=${encodeURIComponent(q.trim())}`, {
          headers: { Authorization: `Bearer ${tok}` },
          cache: 'no-store',
        });
        if (res.status === 401) {
          setAdminToken(null);
          return;
        }
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data?.users)) setUsers(data.users);
        }
      } catch {
        // ignore transient errors
      } finally {
        setLoadingUsers(false);
      }
    },
    [adminToken, searchQuery]
  );

  useEffect(() => {
    if (!isOpen) {
      setLoginError(null);
      setFeedback(null);
      setRelayMsg(null);
      setPassword('');
      return;
    }
    setRelayInput(getConfiguredApiBase());
    if (adminToken) {
      fetchUsers(adminToken, searchQuery);
    }
  }, [isOpen, adminToken, fetchUsers, searchQuery]);

  if (!isOpen) return null;

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    setLoginLoading(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'MB-UNIVERSE',
        },
        body: JSON.stringify({ password: password.trim() }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.adminToken) {
        setLoginError(data?.error || 'Неверный пароль администратора.');
        setLoginLoading(false);
        return;
      }
      setAdminToken(data.adminToken);
      setPassword('');
      setLoginLoading(false);
      fetchUsers(data.adminToken, '');
    } catch {
      setLoginError('Ошибка подключения к серверу.');
      setLoginLoading(false);
    }
  };

  const handleGrantVip = async (uid: string, daysVal: number) => {
    if (!adminToken) return;
    const cleanId = uid.trim();
    if (!/^\d{7}$/.test(cleanId)) {
      setFeedback({ type: 'error', text: 'Введите ровно 7 цифр ID пользователя.' });
      return;
    }

    setActionLoading(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/vip/grant', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'MB-UNIVERSE',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ userId: cleanId, days: daysVal }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setFeedback({ type: 'error', text: data?.error || 'Не удалось выдать VIP.' });
      } else {
        setFeedback({
          type: 'success',
          text: data?.message || `VIP на ${daysVal} дн. выдан для ID ${cleanId}!`,
        });
        setTargetUserId('');
        await fetchUsers(adminToken, searchQuery);
        onVipUpdated?.();
      }
    } catch {
      setFeedback({ type: 'error', text: 'Ошибка сети при выдаче VIP.' });
    } finally {
      setActionLoading(false);
    }
  };

  const handleRevokeVip = async (uid: string) => {
    if (!adminToken) return;
    setActionLoading(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/admin/vip/revoke', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'MB-UNIVERSE',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ userId: uid }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        setFeedback({ type: 'error', text: data?.error || 'Не удалось снять VIP.' });
      } else {
        setFeedback({ type: 'success', text: data?.message || `VIP снят с ID ${uid}.` });
        await fetchUsers(adminToken, searchQuery);
        onVipUpdated?.();
      }
    } catch {
      setFeedback({ type: 'error', text: 'Ошибка сети при снятии VIP.' });
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/85 backdrop-blur-md">
      <div className="w-full max-w-2xl bg-[#111420] border border-white/10 rounded-3xl p-5 sm:p-7 relative shadow-2xl max-h-[92vh] flex flex-col">
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-colors cursor-pointer"
          aria-label="Закрыть"
        >
          <X className="w-4 h-4" />
        </button>

        {!adminToken ? (
          <div className="max-w-sm mx-auto w-full py-4">
            <div className="text-center mb-6">
              <div className="w-12 h-12 mx-auto rounded-2xl bg-amber-500/20 border border-amber-500/30 text-amber-400 flex items-center justify-center mb-3">
                <Shield className="w-6 h-6" />
              </div>
              <h3 className="text-xl font-black text-white">Вход админа</h3>
              <p className="text-xs text-slate-400 mt-1">
                Управление VIP-подписками пользователей по 7-значному ID
              </p>
            </div>

            {loginError && (
              <div className="mb-4 p-3 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-rose-400 flex-shrink-0" />
                <span>{loginError}</span>
              </div>
            )}

            <form onSubmit={handleAdminLogin} className="space-y-4">
              <div>
                <label className="text-[11px] font-bold text-slate-300 uppercase tracking-wider block mb-1.5">
                  Пароль администратора
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-3.5" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Введите пароль админа"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    autoFocus
                    className="w-full pl-10 pr-11 py-3 rounded-2xl bg-white/5 border border-white/10 text-white text-xs placeholder-slate-500 outline-none focus:border-amber-500 transition-colors"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-2 p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
                    aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loginLoading}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-black text-xs shadow-lg shadow-amber-500/25 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {loginLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Войти в админ-панель</span>
              </button>
            </form>
          </div>
        ) : (
          <div className="flex flex-col min-h-0 space-y-4 overflow-y-auto pr-1">
            {/* Header */}
            <div className="flex items-center justify-between gap-3 pr-8">
              <div className="flex items-center gap-2.5">
                <div className="p-2.5 rounded-xl bg-amber-500/20 border border-amber-500/30 text-amber-400">
                  <Shield className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-black text-white">Админ-панель VIP</h3>
                  <p className="text-[11px] text-slate-400">
                    Выдача и снятие VIP-подписок по 7-значному ID
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setAdminToken(null)}
                className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Выйти</span>
              </button>
            </div>

            {/* Grant VIP by 7-digit ID form */}
            <div className="p-4 rounded-2xl bg-[#16192a] border border-amber-500/30 space-y-3">
              <div className="text-xs font-black text-amber-300 flex items-center gap-1.5">
                <Crown className="w-4 h-4" />
                <span>Выдать VIP по ID</span>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={7}
                  value={targetUserId}
                  onChange={(e) => setTargetUserId(e.target.value.replace(/\D/g, '').slice(0, 7))}
                  placeholder="7-значный ID (например: 4829103)"
                  className="flex-1 px-3.5 py-2.5 rounded-xl bg-black/30 border border-white/10 text-white font-mono text-xs placeholder-slate-500 outline-none focus:border-amber-400"
                />

                <select
                  value={grantDays}
                  onChange={(e) => setGrantDays(e.target.value)}
                  className="px-3 py-2.5 rounded-xl bg-black/30 border border-white/10 text-white text-xs font-bold outline-none focus:border-amber-400 cursor-pointer"
                >
                  <option value="7" className="bg-[#111420]">7 дней</option>
                  <option value="30" className="bg-[#111420]">30 дней (300★)</option>
                  <option value="90" className="bg-[#111420]">90 дней</option>
                  <option value="365" className="bg-[#111420]">365 дней</option>
                </select>

                <button
                  type="button"
                  disabled={actionLoading}
                  onClick={() => handleGrantVip(targetUserId, Number(grantDays) || 30)}
                  className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-black text-xs shadow-md flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                >
                  {actionLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Crown className="w-4 h-4 fill-slate-950" />
                  )}
                  <span>Выдать VIP</span>
                </button>
              </div>

              {feedback && (
                <div
                  className={`p-2.5 rounded-xl text-xs font-bold flex items-center gap-2 border ${
                    feedback.type === 'success'
                      ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                      : 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                  }`}
                >
                  {feedback.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  )}
                  <span>{feedback.text}</span>
                </div>
              )}
            </div>

            {/* GitHub Pages Ad-Free VIP Server / Worker Bridge */}
            <div className="rounded-2xl bg-white/5 border border-white/10 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowRelayBox((v) => !v)}
                className="w-full px-4 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-white/5 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Server className="w-4 h-4 text-purple-400 flex-shrink-0" />
                  <span className="text-xs font-bold text-slate-200 truncate">
                    GitHub Pages: Сервер / Worker для VIP без рекламы
                  </span>
                </div>
                <span className="text-[11px] font-bold text-purple-300 flex-shrink-0">
                  {getConfiguredApiBase() ? 'Настроен' : showRelayBox ? 'Скрыть' : 'Настроить'}
                </span>
              </button>

              {showRelayBox && (
                <div className="px-4 pb-4 pt-2 border-t border-white/10 space-y-2.5">
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Чтобы на GitHub Pages VIP-плеер работал без рекламы, вставьте адрес бесплатного Cloudflare Worker или вашего сервера.
                  </p>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <input
                      type="url"
                      value={relayInput}
                      onChange={(e) => setRelayInput(e.target.value)}
                      placeholder="https://mb-vip.your-name.workers.dev"
                      className="flex-1 px-3 py-2 rounded-xl bg-black/30 border border-white/10 text-white text-xs placeholder-slate-500 outline-none focus:border-purple-400"
                    />
                    <button
                      type="button"
                      disabled={relaySaving}
                      onClick={async () => {
                        setRelayMsg(null);
                        const saved = setConfiguredApiBase(relayInput);
                        if (!saved) {
                          setRelayMsg({
                            type: 'error',
                            text: 'Введите корректный HTTPS адрес (или оставьте пустым и нажмите «Сбросить»).',
                          });
                          return;
                        }
                        setRelaySaving(true);
                        const mode = await probeApiBase(saved);
                        setRelaySaving(false);
                        if (mode === 'unreachable') {
                          setRelayMsg({
                            type: 'error',
                            text: 'Адрес сохранён, но сервер не отвечает. Проверьте URL или деплой.',
                          });
                          return;
                        }
                        setRelayInput(saved);
                        setRelayMsg({
                          type: 'success',
                          text:
                            mode === 'worker'
                              ? 'Worker подключён! VIP-плеер работает без рекламы.'
                              : 'Сервер подключён! Работают VIP без рекламы, 720p и общая база.',
                        });
                        if (mode === 'server') {
                          fetchUsers(adminToken || undefined, searchQuery);
                        }
                        onVipUpdated?.();
                      }}
                      className="px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs cursor-pointer disabled:opacity-60 whitespace-nowrap"
                    >
                      {relaySaving ? 'Проверка...' : 'Подключить'}
                    </button>
                    {getConfiguredApiBase() && (
                      <button
                        type="button"
                        onClick={() => {
                          setConfiguredApiBase('');
                          setRelayInput('');
                          setRelayMsg({ type: 'success', text: 'Адрес сброшен.' });
                          onVipUpdated?.();
                        }}
                        className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-slate-200 font-bold text-xs cursor-pointer"
                      >
                        Сбросить
                      </button>
                    )}
                  </div>

                  {getConfiguredApiBase() && (
                    <button
                      type="button"
                      onClick={() => {
                        const shareUrl = `${window.location.origin}${window.location.pathname}?server=${encodeURIComponent(
                          getConfiguredApiBase()
                        )}`;
                        navigator.clipboard?.writeText(shareUrl).catch(() => {});
                        setRelayMsg({
                          type: 'success',
                          text: 'Ссылка со встроенным сервером скопирована! Откройте её или отправьте пользователям.',
                        });
                      }}
                      className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-300 hover:text-amber-200 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      <span>Скопировать готовую ссылку с этим сервером (?server=...)</span>
                    </button>
                  )}

                  {relayMsg && (
                    <div
                      className={`p-2 rounded-xl text-[11px] font-bold border ${
                        relayMsg.type === 'success'
                          ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                          : 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                      }`}
                    >
                      {relayMsg.text}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Accounts Search & List */}
            <div className="flex items-center justify-between gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Поиск аккаунта по ID или имени..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-white/5 border border-white/10 text-white text-xs placeholder-slate-500 outline-none focus:border-purple-500"
                />
              </div>
              <button
                type="button"
                onClick={() => fetchUsers(adminToken, searchQuery)}
                className="p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 cursor-pointer"
                title="Обновить список"
              >
                <RefreshCw className={`w-4 h-4 ${loadingUsers ? 'animate-spin' : ''}`} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1 min-h-[180px]">
              {loadingUsers && users.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400">
                  <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-purple-400" />
                  Загрузка аккаунтов...
                </div>
              ) : users.length === 0 ? (
                <div className="py-10 text-center text-xs text-slate-400 bg-white/5 rounded-2xl border border-white/5">
                  <Users className="w-7 h-7 mx-auto mb-2 text-slate-600" />
                  Зарегистрированных аккаунтов пока не найдено
                </div>
              ) : (
                users.map((u) => (
                  <div
                    key={u.userId}
                    className="p-3 rounded-2xl bg-white/5 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-black text-sm text-white truncate">{u.name}</span>
                        <button
                          type="button"
                          onClick={() => setTargetUserId(u.userId)}
                          className="px-2 py-0.5 rounded-md bg-purple-600/20 border border-purple-500/30 text-purple-200 font-mono text-[11px] font-bold hover:bg-purple-600/35 cursor-pointer"
                          title="Подставить ID"
                        >
                          ID: {u.userId}
                        </button>
                        {u.isPremium ? (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 text-[10px] font-black">
                            VIP • {u.remainingDays} дн.
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-md bg-white/10 text-slate-400 text-[10px] font-bold">
                            Обычный
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1">
                        Избранное: {u.favoritesCount} • История: {u.historyCount}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <button
                        type="button"
                        disabled={actionLoading}
                        onClick={() => handleGrantVip(u.userId, 30)}
                        className="px-3 py-1.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-[11px] cursor-pointer disabled:opacity-50"
                      >
                        +30 дн. VIP
                      </button>
                      {u.isPremium && (
                        <button
                          type="button"
                          disabled={actionLoading}
                          onClick={() => handleRevokeVip(u.userId)}
                          className="p-1.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 cursor-pointer disabled:opacity-50"
                          title="Снять VIP"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
