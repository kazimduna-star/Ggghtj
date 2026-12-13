import React, { useState, useRef, useEffect } from 'react';
import { Sparkles, Send, X, Bot, User, Trash2, Loader2, ArrowRight } from 'lucide-react';
import { Anime, ChatMessage } from '../types';

interface AiSenseiModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentAnime?: Anime | null;
  onSelectAnimeByName?: (title: string) => void;
}

const QUICK_QUESTIONS = [
  'Посоветуй аниме похожее на «Магическую битву»',
  'Что посмотреть на вечер с красивой рисовкой?',
  'В каком порядке смотреть франшизу Fate?',
  'Топ 5 лучших психологических триллеров',
];

export const AiSenseiModal: React.FC<AiSenseiModalProps> = ({
  isOpen,
  onClose,
  currentAnime,
  onSelectAnimeByName,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: currentAnime
        ? `Приветствую! Я **Сенсей MB UNIVERSE**. Мы сейчас смотрим **«${currentAnime.title}»**. Задай любой вопрос: о сюжете, персонажах, хронологии или посоветовать похожее!`
        : 'Привет! Я **Сенсей MB UNIVERSE** — твой персональный AI-гид по миру аниме. Расскажи, что ты любишь или какое у тебя настроение, и я подберу идеальный тайтл!',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, isOpen]);

  // When currentAnime changes and modal opens
  useEffect(() => {
    if (currentAnime && isOpen) {
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.content.includes(currentAnime.title)) return prev;
        return [
          ...prev,
          {
            id: String(Date.now()),
            role: 'assistant',
            content: `Переключились на тайтл: **«${currentAnime.title}»** (${currentAnime.year} г., студия ${currentAnime.studio || 'N/A'}). Хочешь узнать краткий обзор без спойлеров или почему его стоит посмотреть?`,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          },
        ];
      });
    }
  }, [currentAnime, isOpen]);

  const handleSendMessage = async (textToSend?: string) => {
    const query = textToSend || input;
    if (!query.trim() || loading) return;

    const userMsg: ChatMessage = {
      id: String(Date.now()),
      role: 'user',
      content: query.trim(),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);
    setErrorMsg(null);

    try {
      const historyPayload = messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        content: m.content,
      }));

      const res = await fetch('/api/ai/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: query.trim(),
          history: historyPayload,
          currentAnime: currentAnime || undefined,
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Ошибка при обращении к AI-помощнику');
      }

      const botMsg: ChatMessage = {
        id: String(Date.now() + 1),
        role: 'assistant',
        content: data.reply || 'Сенсей ответил, но ответ пуст.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => [...prev, botMsg]);
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || 'Сбой связи с сервером AI');
      setMessages((prev) => [
        ...prev,
        {
          id: String(Date.now() + 2),
          role: 'assistant',
          content: `⚠️ Не удалось связаться с AI-ассистентом (${err.message}). Попробуйте ещё раз чуть позже.`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const clearHistory = () => {
    setMessages([
      {
        id: 'welcome',
        role: 'assistant',
        content: 'История очищена. О чём побеседуем, семпай?',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/85 backdrop-blur-md">
      <div className="relative w-full max-w-2xl bg-[#111420] border border-purple-500/20 rounded-3xl overflow-hidden shadow-2xl flex flex-col h-[90vh] max-h-[750px]">
        {/* Modal Header */}
        <div className="px-5 py-4 bg-gradient-to-r from-purple-950/40 via-indigo-950/30 to-[#111420] border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-purple-600 to-indigo-500 flex items-center justify-center shadow-lg shadow-purple-500/20">
              <Sparkles className="w-5 h-5 text-white animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-black text-white text-base">AI Сенсей MB UNIVERSE</h3>
                <span className="px-2 py-0.5 rounded-full bg-purple-500/20 border border-purple-500/30 text-[10px] font-extrabold text-purple-300">
                  AI
                </span>
              </div>
              <p className="text-xs text-slate-400">
                {currentAnime ? `Фокус на: ${currentAnime.title}` : 'Умный ассистент и гид по тайтлам'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={clearHistory}
              title="Очистить диалог"
              className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <button
              onClick={onClose}
              className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Messages List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <div
                key={msg.id}
                className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
              >
                {!isUser && (
                  <div className="w-8 h-8 rounded-xl bg-purple-600/30 border border-purple-500/40 flex items-center justify-center flex-shrink-0 text-purple-300">
                    <Bot className="w-4 h-4" />
                  </div>
                )}
                <div
                  className={`max-w-[82%] sm:max-w-[75%] rounded-2xl p-4 text-sm leading-relaxed ${
                    isUser
                      ? 'bg-purple-600 text-white rounded-br-xs shadow-md shadow-purple-600/20'
                      : 'bg-[#181c2b] border border-white/5 text-slate-200 rounded-bl-xs'
                  }`}
                >
                  <div className="whitespace-pre-wrap font-sans">
                    {msg.content}
                  </div>
                  <div
                    className={`text-[10px] mt-1.5 ${
                      isUser ? 'text-purple-200' : 'text-slate-500'
                    }`}
                  >
                    {msg.timestamp}
                  </div>
                </div>
                {isUser && (
                  <div className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center flex-shrink-0 text-slate-300">
                    <User className="w-4 h-4" />
                  </div>
                )}
              </div>
            );
          })}

          {loading && (
            <div className="flex gap-3 items-center">
              <div className="w-8 h-8 rounded-xl bg-purple-600/30 border border-purple-500/40 flex items-center justify-center text-purple-300">
                <Bot className="w-4 h-4 animate-spin" />
              </div>
              <div className="bg-[#181c2b] border border-white/5 rounded-2xl px-4 py-3 text-xs text-slate-400 flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-purple-400" />
                Сенсей анализирует базу данных аниме...
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Quick Suggestion Chips */}
        <div className="px-4 py-2 border-t border-white/5 bg-[#0e1019] flex gap-2 overflow-x-auto no-scrollbar">
          {QUICK_QUESTIONS.map((q, idx) => (
            <button
              key={idx}
              onClick={() => handleSendMessage(q)}
              disabled={loading}
              className="flex-shrink-0 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-purple-600/20 border border-white/5 hover:border-purple-500/30 text-xs text-slate-300 hover:text-white transition-all flex items-center gap-1.5"
            >
              <span>{q}</span>
              <ArrowRight className="w-3 h-3 text-purple-400" />
            </button>
          ))}
        </div>

        {/* Input Bar */}
        <div className="p-4 bg-[#121624] border-t border-white/10">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Спросить Сенсея о любом аниме..."
              disabled={loading}
              className="flex-1 bg-white/5 border border-white/10 focus:border-purple-500 rounded-2xl px-4 py-3 text-sm text-white placeholder-slate-500 outline-none transition-colors"
            />
            <button
              type="submit"
              disabled={!input.trim() || loading}
              className="px-5 py-3 rounded-2xl bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 disabled:opacity-40 disabled:hover:from-purple-600 disabled:hover:to-indigo-600 text-white font-bold flex items-center gap-2 transition-all shadow-lg shadow-purple-600/20"
            >
              <Send className="w-4 h-4" />
              <span className="hidden sm:inline text-xs">Отправить</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
