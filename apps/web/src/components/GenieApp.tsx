'use client';
import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  Minus,
  Plug,
  Plus,
  Send,
  Settings,
  ShoppingBag,
  Sparkles,
  Square,
  Store,
  Trash2,
  UtensilsCrossed,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  API_URL,
  Cart,
  Order,
  OrderPreview,
  ToolTrace,
  UserProfile,
  apiFetch,
} from '@/lib/api';
import { AuthScreen } from './AuthScreen';
import { McpConnectModal } from './McpConnectModal';
import { OrderTrackerCard } from './OrderTrackerCard';
import { ProfileModal } from './ProfileModal';
import { RestaurantBrowser } from './RestaurantBrowser';
import { ThemeToggle } from './ThemeToggle';
import { TiltCard } from './TiltCard';
import { ToolTraceList } from './ToolTraceList';

interface ChatItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  traces?: ToolTrace[];
  preview?: OrderPreview | null;
  order?: Order | null;
}

const EMPTY_CART: Cart = {
  restaurantId: null,
  restaurantName: null,
  restaurantCity: null,
  restaurantIsOpen: null,
  items: [],
  totals: { subtotal: 0, deliveryFee: 0, platformFee: 0, gst: 0, tip: 0, total: 0 },
  itemCount: 0,
  etaMin: 0,
  maxPrepMin: 0,
  travelMin: 0,
  warnings: [],
};

const QUICK_CRAVINGS = [
  { emoji: '🌶️', label: 'Spicy under ₹300', prompt: 'Order something spicy under 300 in 30 minutes', accent: 'from-rose-500/15 to-orange-500/10' },
  { emoji: '🥘', label: 'Light & healthy', prompt: 'Find me a light healthy meal under 350', accent: 'from-emerald-500/15 to-teal-500/10' },
  { emoji: '🔥', label: 'Kuch teekha!', prompt: 'Kuch teekha veg 350 ke andar chahiye', accent: 'from-amber-500/15 to-orange-500/10' },
  { emoji: '✨', label: 'Surprise me', prompt: 'Something nice', accent: 'from-fuchsia-500/15 to-amber-500/10' },
];

export function GenieApp() {
  const [dark, setDark] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [booting, setBooting] = useState(true);
  const [tab, setTab] = useState<'chat' | 'browse'>('chat');

  const [cart, setCart] = useState<Cart>(EMPTY_CART);
  const [orders, setOrders] = useState<Order[]>([]);
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [sessionId, setSessionId] = useState<string | undefined>(undefined);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  const [suggestions, setSuggestions] = useState<{
    greeting: string;
    slot: string;
    chips: string[];
    usual: { restaurantName: string; prompt: string } | null;
  } | null>(null);

  const [showMcpModal, setShowMcpModal] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<any>(null);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  // Sync dark mode class on <html>
  useEffect(() => {
    const savedTheme = localStorage.getItem('twiggy_theme');
    if (savedTheme === 'dark') {
      setDark(true);
      document.documentElement.classList.add('dark');
    }
  }, []);

  const toggleDark = () => {
    setDark((prev) => {
      const next = !prev;
      if (next) {
        document.documentElement.classList.add('dark');
        localStorage.setItem('twiggy_theme', 'dark');
      } else {
        document.documentElement.classList.remove('dark');
        localStorage.setItem('twiggy_theme', 'light');
      }
      return next;
    });
  };

  useEffect(() => {
    const saved = localStorage.getItem('twiggy_token');
    if (!saved) {
      setBooting(false);
      return;
    }
    apiFetch<{ user: UserProfile }>('/api/me', { token: saved })
      .then((res) => {
        setToken(saved);
        setUser(res.user);
      })
      .catch(() => localStorage.removeItem('twiggy_token'))
      .finally(() => setBooting(false));
  }, []);

  const refreshWorkspace = async (activeToken: string) => {
    const [cartRes, ordersRes, suggRes] = await Promise.all([
      apiFetch<{ cart: Cart }>('/api/cart', { token: activeToken }).catch(() => ({ cart: EMPTY_CART })),
      apiFetch<{ orders: Order[] }>('/api/orders', { token: activeToken }).catch(() => ({ orders: [] })),
      apiFetch<any>('/api/suggestions', { token: activeToken }).catch(() => null),
    ]);
    setCart(cartRes.cart);
    setOrders(ordersRes.orders);
    if (suggRes) setSuggestions(suggRes);
  };

  useEffect(() => {
    if (token) refreshWorkspace(token);
  }, [token]);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  // Clean up speech on unmount
  useEffect(() => {
    return () => {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  const stopSpeaking = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    setSpeakingMsgId(null);
  };

  const speakText = (text: string, msgId?: string, force = false) => {
    if ((!voiceEnabled && !force) || typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const plain = text.replace(/\*\*/g, '').replace(/[_`#]/g, '').slice(0, 420);
      const utter = new SpeechSynthesisUtterance(plain);
      utter.lang = 'en-IN';
      utter.onstart = () => {
        setIsSpeaking(true);
        setSpeakingMsgId(msgId ?? null);
      };
      utter.onend = () => {
        setIsSpeaking(false);
        setSpeakingMsgId(null);
      };
      utter.onerror = () => {
        setIsSpeaking(false);
        setSpeakingMsgId(null);
      };
      setIsSpeaking(true);
      setSpeakingMsgId(msgId ?? null);
      window.speechSynthesis.speak(utter);
    } catch {
      setIsSpeaking(false);
      setSpeakingMsgId(null);
    }
  };

  const toggleVoiceReplies = () => {
    if (voiceEnabled) {
      stopSpeaking();
      setVoiceEnabled(false);
    } else {
      setVoiceEnabled(true);
    }
  };

  const handleAuth = (newToken: string, newUser: UserProfile) => {
    localStorage.setItem('twiggy_token', newToken);
    setToken(newToken);
    setUser(newUser);
    setMessages([]);
    setSessionId(undefined);
  };

  const handleLogout = () => {
    stopSpeaking();
    localStorage.removeItem('twiggy_token');
    setToken(null);
    setUser(null);
    setCart(EMPTY_CART);
    setOrders([]);
    setMessages([]);
  };

  const toggleVoiceInput = () => {
    if (typeof window === 'undefined') return;
    stopSpeaking();
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      alert('Voice ordering works best in Chrome or Edge.');
      return;
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const rec = new SpeechRec();
    rec.lang = 'en-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) {
        setInput(transcript);
        sendMessage(transcript);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const sendMessage = async (
    text: string,
    opts?: { confirmAction?: boolean; acknowledgeHighValue?: boolean }
  ) => {
    if (!token || !text.trim() || sending) return;
    stopSpeaking();
    setTab('chat');
    setSending(true);
    const trimmed = text.trim();
    if (!opts?.confirmAction) setInput('');

    const userMsgId = `u_${Date.now()}`;
    const assistantMsgId = `a_${Date.now() + 1}`;
    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: 'user', text: trimmed },
      { id: assistantMsgId, role: 'assistant', text: '', traces: [] },
    ]);

    try {
      const resp = await fetch(`${API_URL}/api/chat/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          sessionId,
          message: trimmed,
          confirmAction: opts?.confirmAction,
          acknowledgeHighValue: opts?.acknowledgeHighValue,
        }),
      });

      if (!resp.ok || !resp.body) {
        throw new Error(`Unable to reach Genie right now (${resp.status})`);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let currentTraces: ToolTrace[] = [];
      let streamedText = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const parts = buffer.split('\n\n');
        buffer = parts.pop() ?? '';

        for (const chunk of parts) {
          const eventLine = chunk.split('\n').find((l) => l.startsWith('event:'));
          const dataLine = chunk.split('\n').find((l) => l.startsWith('data:'));
          if (!eventLine || !dataLine) continue;

          const eventType = eventLine.slice(6).trim();
          let data: any = {};
          try {
            data = JSON.parse(dataLine.slice(5).trim());
          } catch {
            continue;
          }

          if (eventType === 'meta') {
            setSessionId(data.sessionId);
          } else if (eventType === 'tool_result') {
            const nextTrace: ToolTrace = {
              name: data.name,
              args: data.args ?? {},
              isError: Boolean(data.isError),
              summary: data.summary ?? '',
              durationMs: data.durationMs ?? 0,
            };
            const pendingIdx = currentTraces.findIndex(
              (t) => t.name === data.name && t.summary === 'Working...'
            );
            if (pendingIdx >= 0) {
              currentTraces = currentTraces.map((t, idx) =>
                idx === pendingIdx ? { ...nextTrace, args: t.args } : t
              );
            } else {
              currentTraces = [...currentTraces, nextTrace];
            }
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId ? { ...m, traces: currentTraces } : m
              )
            );
          } else if (eventType === 'tool_call') {
            currentTraces = [
              ...currentTraces,
              {
                name: data.name,
                args: data.args ?? {},
                isError: false,
                summary: 'Working...',
                durationMs: 0,
              },
            ];
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId ? { ...m, traces: currentTraces } : m
              )
            );
          } else if (eventType === 'cart_updated' && data.cart) {
            setCart(data.cart);
          } else if (eventType === 'confirmation_required') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId ? { ...m, preview: data as OrderPreview } : m
              )
            );
          } else if (eventType === 'order_created' && data.order) {
            setCart(EMPTY_CART);
            setOrders((prev) => [data.order as Order, ...prev]);
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId ? { ...m, order: data.order as Order } : m
              )
            );
          } else if (eventType === 'token' && data.text) {
            streamedText += data.text;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId ? { ...m, text: streamedText } : m
              )
            );
          } else if (eventType === 'done') {
            if (Array.isArray(data.toolCalls)) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === assistantMsgId
                    ? { ...m, traces: data.toolCalls, text: data.reply || streamedText }
                    : m
                )
              );
            }
            speakText(data.reply || streamedText, assistantMsgId);
          } else if (eventType === 'error') {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantMsgId
                  ? { ...m, text: `Oops: ${data.message || 'Something went wrong.'}` }
                  : m
              )
            );
          }
        }
      }
      refreshWorkspace(token);
    } catch (err: any) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantMsgId ? { ...m, text: `Connection hiccup: ${err.message}` } : m
        )
      );
    } finally {
      setSending(false);
    }
  };

  const handleCartQty = async (itemId: string, nextQty: number) => {
    if (!token) return;
    try {
      const res = await apiFetch<{ cart: Cart }>(`/api/cart/items/${itemId}`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({ qty: nextQty }),
      });
      setCart(res.cart);
    } catch (err: any) {
      alert(err.message);
    }
  };

  const handleClearCart = async () => {
    if (!token) return;
    const res = await apiFetch<{ cart: Cart }>('/api/cart', { method: 'DELETE', token });
    setCart(res.cart);
  };

  const handleManualPreview = async () => {
    if (!token) return;
    try {
      const preview = await apiFetch<OrderPreview>('/api/orders/preview', {
        method: 'POST',
        token,
        body: JSON.stringify({}),
      });
      setTab('chat');
      setMessages((prev) => [
        ...prev,
        {
          id: `pv_${Date.now()}`,
          role: 'assistant',
          text: `Your order from **${preview.restaurantName}** looks great! Here's the final bill before we send it to the kitchen.`,
          preview,
        },
      ]);
    } catch (err: any) {
      setTab('chat');
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          text: `Couldn't prepare checkout: ${err.message}`,
        },
      ]);
    }
  };

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#fdf8f3] dark:bg-[#120e0b] text-[#8d7b6d] text-sm font-medium">
        Warming up the kitchen...
      </div>
    );
  }

  if (!token || !user) {
    return <AuthScreen onAuth={handleAuth} dark={dark} onToggleDark={toggleDark} />;
  }

  const budgetPct = Math.min(100, Math.round((cart.totals.total / user.defaultBudget) * 100));
  const overBudget = cart.totals.total > user.defaultBudget;

  return (
    <div className="h-screen flex bg-[#fdf8f3] dark:bg-[#120e0b] overflow-hidden relative transition-colors">
      {/* Subtle warm ambient glow behind workspace */}
      <div className="pointer-events-none absolute top-[-120px] left-[25%] w-[520px] h-[340px] rounded-full bg-[#fc5c24]/10 dark:bg-[#fc5c24]/8 blur-3xl" />

      {/* === LEFT SIDEBAR === */}
      <aside className="hidden md:flex flex-col w-64 bg-white/95 dark:bg-[#19130f]/95 backdrop-blur-md border-r border-[#efe5da] dark:border-[#2d231c] p-4 shrink-0 z-10">
        <div className="flex items-center gap-2.5 mb-6 px-1">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#ff7b47] to-[#e04812] text-white flex items-center justify-center shadow-lg shadow-[#fc5c24]/30">
            <UtensilsCrossed className="w-5 h-5" />
          </div>
          <div>
            <div className="font-display font-semibold text-lg text-[#1f1612] dark:text-[#f8efe6] leading-tight">
              Twiggy Genie
            </div>
            <div className="text-[11px] text-[#8d7b6d] dark:text-[#a89483]">{user.city}</div>
          </div>
        </div>

        {/* Navigation */}
        <div className="space-y-1.5 mb-5">
          <button
            onClick={() => setTab('chat')}
            className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl text-sm font-semibold transition ${
              tab === 'chat'
                ? 'bg-gradient-to-r from-[#fff1ea] to-[#ffe6d8] dark:from-[#3d2115] dark:to-[#2e1a12] text-[#d94612] dark:text-[#ff9468] shadow-sm'
                : 'text-[#6b5b4f] dark:text-[#b7a595] hover:bg-[#faf5ef] dark:hover:bg-[#241c16]'
            }`}
          >
            <MessageSquare className="w-4 h-4" /> Ask Genie
          </button>
          <button
            onClick={() => setTab('browse')}
            className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl text-sm font-semibold transition ${
              tab === 'browse'
                ? 'bg-gradient-to-r from-[#fff1ea] to-[#ffe6d8] dark:from-[#3d2115] dark:to-[#2e1a12] text-[#d94612] dark:text-[#ff9468] shadow-sm'
                : 'text-[#6b5b4f] dark:text-[#b7a595] hover:bg-[#faf5ef] dark:hover:bg-[#241c16]'
            }`}
          >
            <Store className="w-4 h-4" /> Explore Food
          </button>
        </div>

        {/* Taste Profile Card */}
        <TiltCard
          maxTilt={4}
          className="rounded-2xl border border-[#efe5da] dark:border-[#342921] bg-gradient-to-br from-[#fdf8f3] to-[#f8efe5] dark:from-[#241c16] dark:to-[#1d1612] p-3.5 mb-5 text-xs shadow-sm"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="font-bold text-[#1f1612] dark:text-[#f8efe6] truncate">{user.name}</span>
            <button
              onClick={() => setShowProfileModal(true)}
              className="p-1.5 rounded-xl hover:bg-[#efe5da] dark:hover:bg-[#352a21] text-[#7a685b] dark:text-[#c7b4a4] transition"
              title="Edit taste preferences"
            >
              <Settings className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5 mb-2">
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 font-semibold capitalize text-[10px]">
              {user.diet}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-white dark:bg-[#17120e] border border-[#e6dace] dark:border-[#3c3027] text-[#5c4c41] dark:text-[#cfbcae] text-[10px] font-medium">
              Up to ₹{user.defaultBudget}
            </span>
          </div>
          <div className="text-[11px] text-[#7a685b] dark:text-[#a89483]">
            Avoiding:{' '}
            {user.allergens.length > 0 ? (
              <span className="text-rose-700 dark:text-rose-300 font-semibold capitalize">
                {user.allergens.join(', ')}
              </span>
            ) : (
              'Nothing'
            )}
          </div>
        </TiltCard>

        {/* Recent Orders */}
        <div className="flex-1 overflow-y-auto">
          <div className="text-[11px] font-semibold text-[#9e8b7c] dark:text-[#867567] uppercase tracking-wider mb-2 px-1">
            Past Orders
          </div>
          <div className="space-y-2">
            {orders.length === 0 ? (
              <p className="text-xs text-[#a39182] px-1">Your orders will appear here.</p>
            ) : (
              orders.slice(0, 6).map((o) => (
                <button
                  key={o.id}
                  onClick={() => {
                    setTab('chat');
                    setMessages((prev) => [
                      ...prev,
                      {
                        id: `tr_${Date.now()}`,
                        role: 'assistant',
                        text: `Here's the latest on your order from **${o.restaurantName}**:`,
                        order: o,
                      },
                    ]);
                  }}
                  className="w-full text-left p-3 rounded-2xl border border-[#efe5da] dark:border-[#32271f] hover:border-[#fc5c24]/50 bg-white dark:bg-[#1e1712] hover:-translate-y-0.5 transition text-xs shadow-sm"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold text-[#1f1612] dark:text-[#f6ede4] truncate">
                      {o.restaurantName}
                    </span>
                    <span className="text-[11px] font-bold text-[#fc5c24]">₹{o.totals.total}</span>
                  </div>
                  <div className="text-[11px] text-[#8d7b6d] dark:text-[#9f8c7c] mt-0.5 capitalize">
                    {o.status.toLowerCase().replace(/_/g, ' ')}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="pt-3 mt-2 border-t border-[#f0e7dd] dark:border-[#2d231c] space-y-1">
          <button
            onClick={() => setShowMcpModal(true)}
            className="w-full flex items-center gap-2 text-xs text-[#8d7b6d] hover:text-[#1f1612] dark:hover:text-white px-2 py-1.5 rounded-xl hover:bg-[#faf5ef] dark:hover:bg-[#241c16] transition"
          >
            <Plug className="w-3.5 h-3.5" /> Connect assistant
          </button>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-2 text-xs text-[#8d7b6d] hover:text-rose-600 dark:hover:text-rose-400 px-2 py-1.5 rounded-xl hover:bg-rose-50/60 dark:hover:bg-rose-950/40 transition"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign out
          </button>
        </div>
      </aside>

      {/* === CENTER MAIN PANE === */}
      <main className="flex-1 flex flex-col min-w-0 z-10">
        {/* Top Bar with Voice Controls & Dark Mode Toggle */}
        <header className="h-16 bg-white/85 dark:bg-[#19130f]/85 backdrop-blur-md border-b border-[#efe5da] dark:border-[#2d231c] px-4 md:px-6 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="md:hidden font-display font-semibold text-lg text-[#fc5c24]">
              Twiggy Genie
            </span>
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-[#5c4c41] dark:text-[#e1d2c5] bg-[#faf2e9] dark:bg-[#282019] border border-[#efe2d4] dark:border-[#3c3027] px-3 py-1.5 rounded-full truncate">
              <span>🍽️</span>
              {suggestions?.slot ?? 'Hungry?'} · Delivering in {user.city}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* DEDICATED STOP VOICE BUTTON when Genie is speaking */}
            {isSpeaking && (
              <button
                type="button"
                onClick={stopSpeaking}
                className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-lg shadow-rose-600/35 transition animate-pulse"
              >
                <span className="flex items-end gap-0.5 h-3">
                  <span className="w-0.5 h-3 bg-white rounded-full sound-bar" />
                  <span className="w-0.5 h-2 bg-white rounded-full sound-bar [animation-delay:0.15s]" />
                  <span className="w-0.5 h-3 bg-white rounded-full sound-bar [animation-delay:0.3s]" />
                </span>
                <Square className="w-3 h-3 fill-current" />
                Stop voice
              </button>
            )}

            {/* Auto-speak toggle */}
            <button
              onClick={toggleVoiceReplies}
              title={voiceEnabled ? 'Voice replies ON (click to mute)' : 'Voice replies OFF (click to enable)'}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold transition ${
                voiceEnabled
                  ? 'bg-[#fff1ea] dark:bg-[#492214] border-[#fc5c24]/50 text-[#d94612] dark:text-[#ff9870]'
                  : 'border-[#e6dace] dark:border-[#3c3027] bg-white dark:bg-[#241c16] text-[#7a685b] dark:text-[#bda999] hover:bg-[#faf5ef]'
              }`}
            >
              {voiceEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              <span className="hidden sm:inline">{voiceEnabled ? 'Voice On' : 'Muted'}</span>
            </button>

            <ThemeToggle dark={dark} onToggle={toggleDark} />

            <button
              onClick={() => setTab(tab === 'chat' ? 'browse' : 'chat')}
              className="md:hidden px-3 py-1.5 rounded-xl border border-[#e6dace] dark:border-[#3c3027] text-xs font-semibold text-[#1f1612] dark:text-white"
            >
              {tab === 'chat' ? 'Explore' : 'Chat'}
            </button>
            <button
              onClick={() => setShowProfileModal(true)}
              className="md:hidden p-2 rounded-xl border border-[#e6dace] dark:border-[#3c3027] text-[#7a685b] dark:text-[#cfbcae]"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </header>

        {tab === 'browse' ? (
          <RestaurantBrowser token={token} onCartUpdated={setCart} />
        ) : (
          <>
            {/* Chat Thread */}
            <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-4">
              {messages.length === 0 && (
                <div className="max-w-2xl mx-auto pt-3 md:pt-7">
                  <TiltCard
                    maxTilt={4}
                    className="relative rounded-[2rem] overflow-hidden mb-6 shadow-[0_22px_50px_-18px_rgba(78,36,12,0.35)] dark:shadow-[0_22px_55px_-18px_rgba(0,0,0,0.75)] border border-[#efe5da] dark:border-[#3b2f26]"
                  >
                    <img
                      src="/images/comfort-spread.jpg"
                      alt="Indian snacks, samosas, filter coffee, and gulab jamun"
                      className="w-full h-48 md:h-56 object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#160b06]/90 via-[#24130a]/40 to-transparent flex flex-col justify-end p-6 md:p-8 text-white">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold bg-white/20 backdrop-blur-md border border-white/25 w-fit px-3 py-1 rounded-full mb-2.5">
                        <Sparkles className="w-3.5 h-3.5 text-amber-200" />
                        {suggestions?.slot ?? 'Freshly cooked'} picks
                      </span>
                      <h2 className="font-display text-2xl md:text-3xl font-semibold leading-tight drop-shadow">
                        {suggestions?.greeting ?? 'What are you craving today?'}
                      </h2>
                      <p className="text-sm text-white/85 mt-1">
                        Tell Genie your mood, spice level, or budget — we’ll find the tastiest match in seconds.
                      </p>
                    </div>
                  </TiltCard>

                  {suggestions?.usual && (
                    <button
                      onClick={() => sendMessage('Order my usual')}
                      className="w-full mb-4 p-4 rounded-2xl bg-gradient-to-r from-[#ff713b] via-[#fc5c24] to-[#e44b15] text-white btn-3d flex items-center justify-between text-left"
                    >
                      <div>
                        <div className="text-xs font-semibold text-white/85 uppercase tracking-wider">
                          Order again in one tap
                        </div>
                        <div className="font-display text-lg font-semibold mt-0.5">
                          Your usual from {suggestions.usual.restaurantName}
                        </div>
                      </div>
                      <span className="text-2xl animate-float-slow">🔁</span>
                    </button>
                  )}

                  <div className="grid grid-cols-2 gap-3.5">
                    {QUICK_CRAVINGS.map((c) => (
                      <TiltCard
                        key={c.label}
                        asButton
                        maxTilt={8}
                        onClick={() => sendMessage(c.prompt)}
                        className={`p-4 rounded-2xl bg-gradient-to-br ${c.accent} bg-white dark:bg-[#1e1712] border border-[#ece2d8] dark:border-[#342921] hover:border-[#fc5c24]/60 shadow-sm hover:shadow-lg transition`}
                      >
                        <span className="text-3xl block mb-1.5 drop-shadow-sm">{c.emoji}</span>
                        <div className="font-semibold text-sm text-[#1f1612] dark:text-[#f8efe6]">
                          {c.label}
                        </div>
                        <div className="text-[11px] text-[#7a685b] dark:text-[#a89483] mt-0.5 line-clamp-1">
                          {c.prompt}
                        </div>
                      </TiltCard>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((m) => {
                const thisMsgSpeaking = isSpeaking && speakingMsgId === m.id;
                return (
                  <div
                    key={m.id}
                    className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div className={`max-w-[88%] lg:max-w-[75%] ${m.role === 'user' ? '' : 'w-full'}`}>
                      <div
                        className={`rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap shadow-sm ${
                          m.role === 'user'
                            ? 'bg-gradient-to-br from-[#2a1d17] to-[#1f1612] dark:from-[#fc5c24] dark:to-[#dc4712] text-white rounded-br-sm'
                            : 'bg-white dark:bg-[#1d1713] border border-[#ece2d8] dark:border-[#342921] text-[#2a1f19] dark:text-[#f3eae0] rounded-bl-sm'
                        }`}
                      >
                        {m.text ||
                          (sending && m.role === 'assistant' ? 'Looking up tasty options...' : '')}

                        {/* Inline Listen / Stop control on every assistant reply */}
                        {m.role === 'assistant' && m.text && (
                          <div className="mt-2 pt-2 border-t border-[#f3eae1] dark:border-[#2e241c] flex items-center justify-end">
                            {thisMsgSpeaking ? (
                              <button
                                type="button"
                                onClick={stopSpeaking}
                                className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300 hover:bg-rose-200 transition"
                              >
                                <Square className="w-2.5 h-2.5 fill-current" /> Stop reading
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => speakText(m.text, m.id, true)}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9e8b7c] hover:text-[#fc5c24] transition"
                              >
                                <Volume2 className="w-3 h-3" /> Listen
                              </button>
                            )}
                          </div>
                        )}
                      </div>

                      {m.role === 'assistant' && m.traces && m.traces.length > 0 && (
                        <ToolTraceList traces={m.traces} />
                      )}

                      {m.role === 'assistant' && m.preview && !m.order && (
                        <TiltCard
                          maxTilt={3}
                          className="mt-2.5 rounded-2xl border-2 border-[#fbd5c4] dark:border-[#6e311c] bg-gradient-to-br from-[#fff8f4] to-white dark:from-[#261812] dark:to-[#1d1713] p-4 space-y-3 shadow-lg"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-display font-semibold text-base text-[#1f1612] dark:text-[#f8efe6]">
                              {m.preview.restaurantName}
                            </span>
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#d94612] dark:text-[#ff9870] bg-[#fff0e8] dark:bg-[#492214] px-2.5 py-1 rounded-full">
                              <Clock className="w-3 h-3" /> {m.preview.etaMin} min
                            </span>
                          </div>
                          <div className="text-xs text-[#5c4c41] dark:text-[#d7c6b7] space-y-1.5">
                            {m.preview.items.map((it) => (
                              <div key={it.id} className="flex justify-between">
                                <span className="font-medium">
                                  {it.qty}× {it.name}
                                </span>
                                <span>₹{it.lineTotal}</span>
                              </div>
                            ))}
                            <div className="border-t border-[#f0e3d6] dark:border-[#3c2d23] pt-2 flex justify-between text-[#8d7b6d] dark:text-[#a89483]">
                              <span>Delivery, packaging &amp; GST</span>
                              <span>
                                ₹
                                {m.preview.totals.deliveryFee +
                                  m.preview.totals.platformFee +
                                  m.preview.totals.gst}
                              </span>
                            </div>
                            <div className="flex justify-between font-bold text-[#1f1612] dark:text-white text-sm">
                              <span>To Pay</span>
                              <span>₹{m.preview.totals.total}</span>
                            </div>
                          </div>

                          {m.preview.needsExtraConfirmation && (
                            <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-100/80 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 text-xs">
                              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                              <span>
                                Big feast! This order is above ₹2,000 — please confirm once more to place it.
                              </span>
                            </div>
                          )}

                          <button
                            type="button"
                            disabled={sending}
                            onClick={() =>
                              sendMessage(
                                m.preview!.needsExtraConfirmation
                                  ? 'Yes, I explicitly confirm this high-value order'
                                  : 'Yes, confirm and place order',
                                {
                                  confirmAction: true,
                                  acknowledgeHighValue: m.preview!.needsExtraConfirmation,
                                }
                              )
                            }
                            className="w-full py-3 rounded-xl bg-gradient-to-b from-emerald-500 to-emerald-600 text-white text-sm font-semibold flex items-center justify-center gap-2 btn-3d-green disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-4 h-4" />
                            {m.preview.needsExtraConfirmation
                              ? `Yes, Place Big Order · ₹${m.preview.totals.total}`
                              : `Place Order · ₹${m.preview.totals.total}`}
                          </button>
                        </TiltCard>
                      )}

                      {m.role === 'assistant' && m.order && (
                        <OrderTrackerCard
                          orderId={m.order.id}
                          token={token}
                          initialOrder={m.order}
                          onUpdated={(upd) =>
                            setOrders((prev) => prev.map((o) => (o.id === upd.id ? upd : o)))
                          }
                        />
                      )}
                    </div>
                  </div>
                );
              })}
              <div ref={chatBottomRef} />
            </div>

            {/* Composer */}
            <div className="p-3 md:p-4 bg-white/95 dark:bg-[#19130f]/95 backdrop-blur-md border-t border-[#efe5da] dark:border-[#2d231c] shrink-0">
              {isSpeaking && (
                <div className="max-w-4xl mx-auto mb-2 flex items-center justify-between px-3.5 py-2 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-xs">
                  <span className="inline-flex items-center gap-2 font-medium text-rose-700 dark:text-rose-200">
                    <span className="flex items-end gap-0.5 h-3">
                      <span className="w-0.5 h-3 bg-rose-500 rounded-full sound-bar" />
                      <span className="w-0.5 h-2 bg-rose-500 rounded-full sound-bar [animation-delay:0.15s]" />
                      <span className="w-0.5 h-3 bg-rose-500 rounded-full sound-bar [animation-delay:0.3s]" />
                    </span>
                    Genie is reading aloud...
                  </span>
                  <button
                    type="button"
                    onClick={stopSpeaking}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-600 hover:bg-rose-700 text-white font-bold transition shadow-sm"
                  >
                    <Square className="w-2.5 h-2.5 fill-current" /> Stop
                  </button>
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendMessage(input);
                }}
                className="flex items-center gap-2.5 max-w-4xl mx-auto"
              >
                <button
                  type="button"
                  onClick={toggleVoiceInput}
                  title="Order with your voice"
                  className={`p-3 rounded-2xl border transition shrink-0 ${
                    listening
                      ? 'bg-rose-500 border-rose-500 text-white animate-pulse shadow-lg shadow-rose-500/40'
                      : 'border-[#e6dace] dark:border-[#3c3027] bg-[#fdfaf7] dark:bg-[#241c16] text-[#6b5b4f] dark:text-[#cfbcae] hover:border-[#fc5c24]/60'
                  }`}
                >
                  {listening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                </button>
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  disabled={sending}
                  placeholder="Craving biryani, dosa, or something spicy under ₹300?"
                  className="flex-1 px-4 py-3 rounded-2xl border border-[#e6dace] dark:border-[#3c3027] bg-[#fdfaf7] dark:bg-[#241c16] text-sm dark:text-white focus:bg-white dark:focus:bg-[#2a211a] focus:outline-none focus:ring-2 focus:ring-[#fc5c24]/40 focus:border-[#fc5c24] transition"
                />
                <button
                  type="submit"
                  disabled={sending || !input.trim()}
                  className="p-3 rounded-2xl bg-gradient-to-b from-[#ff713b] to-[#fc5c24] text-white btn-3d disabled:opacity-40 disabled:shadow-none shrink-0"
                >
                  <Send className="w-5 h-5" />
                </button>
              </form>
            </div>
          </>
        )}
      </main>

      {/* === RIGHT LIVE BAG PANEL === */}
      <aside className="hidden lg:flex flex-col w-80 bg-white/95 dark:bg-[#19130f]/95 backdrop-blur-md border-l border-[#efe5da] dark:border-[#2d231c] shrink-0 z-10">
        <div className="h-16 px-5 border-b border-[#efe5da] dark:border-[#2d231c] flex items-center justify-between">
          <div className="flex items-center gap-2 font-display font-semibold text-base text-[#1f1612] dark:text-[#f8efe6]">
            <ShoppingBag className="w-4 h-4 text-[#fc5c24]" />
            Your Bag
            {cart.itemCount > 0 && (
              <span className="font-sans px-2 py-0.5 rounded-full bg-[#fff0e8] dark:bg-[#492214] text-[#d94612] dark:text-[#ff9870] text-xs font-bold">
                {cart.itemCount}
              </span>
            )}
          </div>
          {cart.itemCount > 0 && (
            <button
              onClick={handleClearCart}
              className="text-xs text-[#9e8b7c] hover:text-rose-600 flex items-center gap-1 transition"
            >
              <Trash2 className="w-3.5 h-3.5" /> Clear
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {cart.items.length === 0 ? (
            <div className="text-center py-20 text-[#9e8b7c] dark:text-[#8d7b6d] text-sm">
              <div className="text-5xl mb-3 animate-float-slow">🥡</div>
              <p className="font-semibold text-[#5c4c41] dark:text-[#cfbcae]">Your bag is empty</p>
              <p className="text-xs mt-1 max-w-[180px] mx-auto">
                Tell Genie what sounds tasty or pick dishes from Explore.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="pb-3 border-b border-[#f2e9df] dark:border-[#2d231c]">
                <div className="font-display font-semibold text-base text-[#1f1612] dark:text-[#f8efe6]">
                  {cart.restaurantName}
                </div>
                <div className="text-xs text-[#7a685b] dark:text-[#b7a595] flex items-center gap-1.5 mt-0.5">
                  <Clock className="w-3.5 h-3.5 text-[#fc5c24]" /> Fresh in ~{cart.etaMin} min
                </div>
              </div>

              <div className="space-y-3">
                {cart.items.map((item) => (
                  <div key={item.id} className="flex items-start justify-between gap-2 text-sm">
                    <div className="min-w-0">
                      <div className="font-semibold text-[#1f1612] dark:text-[#f8efe6] truncate">
                        {item.name}
                      </div>
                      <div className="text-xs text-[#8d7b6d] dark:text-[#a89483]">
                        ₹{item.unitPrice} each
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 bg-[#faf4ee] dark:bg-[#241c16] rounded-xl p-0.5 border border-[#ece2d8] dark:border-[#3c3027]">
                      <button
                        onClick={() => handleCartQty(item.id, item.qty - 1)}
                        className="w-6 h-6 rounded-lg flex items-center justify-center hover:bg-white dark:hover:bg-[#352a21] text-[#5c4c41] dark:text-[#e1d2c5] transition"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-5 text-center text-xs font-bold text-[#1f1612] dark:text-white">
                        {item.qty}
                      </span>
                      <button
                        onClick={() => handleCartQty(item.id, item.qty + 1)}
                        className="w-6 h-6 rounded-lg flex items-center justify-center hover:bg-white dark:hover:bg-[#352a21] text-[#5c4c41] dark:text-[#e1d2c5] transition"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {cart.warnings.map((w, i) => (
                <div
                  key={i}
                  className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-200 text-[11px] flex items-start gap-1.5"
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {cart.items.length > 0 && (
          <div className="p-5 border-t border-[#efe5da] dark:border-[#2d231c] bg-[#fdfaf7] dark:bg-[#16110e] space-y-3.5">
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[#8d7b6d] dark:text-[#a89483]">Meal budget</span>
                <span
                  className={
                    overBudget
                      ? 'text-rose-600 dark:text-rose-400 font-semibold'
                      : 'text-[#5c4c41] dark:text-[#e1d2c5] font-semibold'
                  }
                >
                  ₹{cart.totals.total} / ₹{user.defaultBudget}
                </span>
              </div>
              <div className="h-1.5 bg-[#ece2d8] dark:bg-[#342921] rounded-full overflow-hidden">
                <div
                  style={{ width: `${budgetPct}%` }}
                  className={`h-full rounded-full transition-all ${
                    overBudget ? 'bg-rose-500' : 'bg-gradient-to-r from-emerald-500 to-teal-400'
                  }`}
                />
              </div>
            </div>

            <div className="text-xs space-y-1.5 text-[#6b5b4f] dark:text-[#cfbcae]">
              <div className="flex justify-between">
                <span>Item total</span>
                <span>₹{cart.totals.subtotal}</span>
              </div>
              <div className="flex justify-between">
                <span>Delivery</span>
                <span>₹{cart.totals.deliveryFee}</span>
              </div>
              <div className="flex justify-between">
                <span>Packaging</span>
                <span>₹{cart.totals.platformFee}</span>
              </div>
              <div className="flex justify-between">
                <span>Taxes (GST 5%)</span>
                <span>₹{cart.totals.gst}</span>
              </div>
              <div className="flex justify-between font-bold text-sm text-[#1f1612] dark:text-white pt-2 border-t border-[#e8ddd2] dark:border-[#342921]">
                <span>To Pay</span>
                <span>₹{cart.totals.total}</span>
              </div>
            </div>

            <button
              onClick={handleManualPreview}
              className="w-full py-3 rounded-2xl bg-gradient-to-b from-[#ff713b] to-[#fc5c24] text-white font-semibold text-sm btn-3d"
            >
              Review &amp; Place Order
            </button>
          </div>
        )}
      </aside>

      {showMcpModal && <McpConnectModal token={token} onClose={() => setShowMcpModal(false)} />}
      {showProfileModal && (
        <ProfileModal
          user={user}
          token={token}
          onSaved={(updated) => {
            setUser(updated);
            refreshWorkspace(token);
          }}
          onClose={() => setShowProfileModal(false)}
        />
      )}
    </div>
  );
}
