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
  { emoji: '🌶️', label: 'Spicy under ₹300', prompt: 'Order something spicy under 300 in 30 minutes' },
  { emoji: '🥘', label: 'Light & healthy', prompt: 'Find me a light healthy meal under 350' },
  { emoji: '🔥', label: 'Kuch teekha!', prompt: 'Kuch teekha veg 350 ke andar chahiye' },
  { emoji: '✨', label: 'Surprise me', prompt: 'Something nice' },
];

export function GenieApp() {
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
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<any>(null);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);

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
    if (token) {
      refreshWorkspace(token);
    }
  }, [token]);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  const handleAuth = (newToken: string, newUser: UserProfile) => {
    localStorage.setItem('twiggy_token', newToken);
    setToken(newToken);
    setUser(newUser);
    setMessages([]);
    setSessionId(undefined);
  };

  const handleLogout = () => {
    localStorage.removeItem('twiggy_token');
    setToken(null);
    setUser(null);
    setCart(EMPTY_CART);
    setOrders([]);
    setMessages([]);
  };

  const speakText = (text: string) => {
    if (!voiceEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const plain = text.replace(/\*\*/g, '').replace(/[_`#]/g, '').slice(0, 320);
      const utter = new SpeechSynthesisUtterance(plain);
      utter.lang = 'en-IN';
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore TTS errors
    }
  };

  const toggleVoiceInput = () => {
    if (typeof window === 'undefined') return;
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
            speakText(data.reply || streamedText);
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
      <div className="min-h-screen flex items-center justify-center bg-[#fdf8f3] text-[#8d7b6d] text-sm font-medium">
        Warming up the kitchen...
      </div>
    );
  }

  if (!token || !user) {
    return <AuthScreen onAuth={handleAuth} />;
  }

  const budgetPct = Math.min(100, Math.round((cart.totals.total / user.defaultBudget) * 100));
  const overBudget = cart.totals.total > user.defaultBudget;

  return (
    <div className="h-screen flex bg-[#fdf8f3] overflow-hidden">
      {/* === LEFT SIDEBAR === */}
      <aside className="hidden md:flex flex-col w-64 bg-white border-r border-[#efe5da] p-4 shrink-0">
        <div className="flex items-center gap-2.5 mb-6 px-1">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#fc5c24] to-[#e04812] text-white flex items-center justify-center shadow-md shadow-[#fc5c24]/25">
            <UtensilsCrossed className="w-5 h-5" />
          </div>
          <div>
            <div className="font-display font-semibold text-lg text-[#1f1612] leading-tight">
              Twiggy Genie
            </div>
            <div className="text-[11px] text-[#8d7b6d]">{user.city}</div>
          </div>
        </div>

        {/* Navigation */}
        <div className="space-y-1 mb-5">
          <button
            onClick={() => setTab('chat')}
            className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl text-sm font-semibold transition ${
              tab === 'chat'
                ? 'bg-[#fff1ea] text-[#d94612]'
                : 'text-[#6b5b4f] hover:bg-[#faf5ef]'
            }`}
          >
            <MessageSquare className="w-4 h-4" /> Ask Genie
          </button>
          <button
            onClick={() => setTab('browse')}
            className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl text-sm font-semibold transition ${
              tab === 'browse'
                ? 'bg-[#fff1ea] text-[#d94612]'
                : 'text-[#6b5b4f] hover:bg-[#faf5ef]'
            }`}
          >
            <Store className="w-4 h-4" /> Explore Food
          </button>
        </div>

        {/* Taste Profile Card */}
        <div className="rounded-2xl border border-[#efe5da] bg-[#fdf8f3] p-3.5 mb-5 text-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="font-bold text-[#1f1612] truncate">{user.name}</span>
            <button
              onClick={() => setShowProfileModal(true)}
              className="p-1.5 rounded-xl hover:bg-[#efe5da] text-[#7a685b] transition"
              title="Edit taste preferences"
            >
              <Settings className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5 mb-2">
            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-semibold capitalize text-[10px]">
              {user.diet}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-white border border-[#e6dace] text-[#5c4c41] text-[10px] font-medium">
              Up to ₹{user.defaultBudget}
            </span>
          </div>
          <div className="text-[11px] text-[#7a685b]">
            Avoiding:{' '}
            {user.allergens.length > 0 ? (
              <span className="text-rose-700 font-semibold capitalize">{user.allergens.join(', ')}</span>
            ) : (
              'Nothing'
            )}
          </div>
        </div>

        {/* Recent Orders */}
        <div className="flex-1 overflow-y-auto">
          <div className="text-[11px] font-semibold text-[#9e8b7c] uppercase tracking-wider mb-2 px-1">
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
                  className="w-full text-left p-3 rounded-2xl border border-[#efe5da] hover:border-[#fc5c24]/50 bg-white transition text-xs"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold text-[#1f1612] truncate">{o.restaurantName}</span>
                    <span className="text-[11px] font-bold text-[#fc5c24]">₹{o.totals.total}</span>
                  </div>
                  <div className="text-[11px] text-[#8d7b6d] mt-0.5 capitalize">
                    {o.status.toLowerCase().replace(/_/g, ' ')}
                  </div>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="pt-3 mt-2 border-t border-[#f0e7dd] space-y-1">
          <button
            onClick={() => setShowMcpModal(true)}
            className="w-full flex items-center gap-2 text-xs text-[#8d7b6d] hover:text-[#1f1612] px-2 py-1.5 rounded-xl hover:bg-[#faf5ef] transition"
          >
            <Plug className="w-3.5 h-3.5" /> Connect assistant
          </button>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-2 text-xs text-[#8d7b6d] hover:text-rose-600 px-2 py-1.5 rounded-xl hover:bg-rose-50/60 transition"
          >
            <LogOut className="w-3.5 h-3.5" /> Sign out
          </button>
        </div>
      </aside>

      {/* === CENTER MAIN PANE === */}
      <main className="flex-1 flex flex-col min-w-0">
        {/* Clean Warm Top Bar */}
        <header className="h-16 bg-white/85 backdrop-blur-md border-b border-[#efe5da] px-4 md:px-6 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="md:hidden font-display font-semibold text-lg text-[#fc5c24]">
              Twiggy Genie
            </span>
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-semibold text-[#5c4c41] bg-[#faf2e9] border border-[#efe2d4] px-3 py-1.5 rounded-full">
              <span>🍽️</span>
              {suggestions?.slot ?? 'Hungry?'} · Delivering in {user.city}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setVoiceEnabled((v) => !v)}
              title={voiceEnabled ? 'Turn off voice replies' : 'Turn on voice replies'}
              className={`p-2 rounded-xl border text-xs transition ${
                voiceEnabled
                  ? 'bg-[#fff1ea] border-[#fc5c24]/40 text-[#d94612]'
                  : 'border-[#e6dace] text-[#7a685b] hover:bg-[#faf5ef]'
              }`}
            >
              {voiceEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              onClick={() => setTab(tab === 'chat' ? 'browse' : 'chat')}
              className="md:hidden px-3 py-1.5 rounded-xl border border-[#e6dace] text-xs font-semibold text-[#1f1612]"
            >
              {tab === 'chat' ? 'Explore' : 'Chat'}
            </button>
            <button
              onClick={() => setShowProfileModal(true)}
              className="md:hidden p-2 rounded-xl border border-[#e6dace] text-[#7a685b]"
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
                <div className="max-w-2xl mx-auto pt-4 md:pt-8">
                  <div className="relative rounded-[2rem] overflow-hidden mb-7 shadow-[0_18px_45px_-20px_rgba(78,36,12,0.28)] border border-[#efe5da]">
                    <img
                      src="/images/comfort-spread.jpg"
                      alt="Indian snacks, samosas, filter coffee, and gulab jamun"
                      className="w-full h-48 md:h-56 object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#1f120b]/85 via-[#2a170d]/35 to-transparent flex flex-col justify-end p-6 md:p-8 text-white">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold bg-white/20 backdrop-blur-sm w-fit px-3 py-1 rounded-full mb-2.5">
                        <Sparkles className="w-3.5 h-3.5 text-amber-200" />
                        {suggestions?.slot ?? 'Freshly cooked'} picks
                      </span>
                      <h2 className="font-display text-2xl md:text-3xl font-semibold leading-tight">
                        {suggestions?.greeting ?? 'What are you craving today?'}
                      </h2>
                      <p className="text-sm text-white/85 mt-1">
                        Tell Genie your mood, spice level, or budget — we’ll find the tastiest match in seconds.
                      </p>
                    </div>
                  </div>

                  {suggestions?.usual && (
                    <button
                      onClick={() => sendMessage('Order my usual')}
                      className="w-full mb-4 p-4 rounded-2xl bg-gradient-to-r from-[#fc5c24] to-[#e44b15] text-white shadow-md shadow-[#fc5c24]/25 hover:brightness-105 active:scale-[0.99] transition flex items-center justify-between text-left"
                    >
                      <div>
                        <div className="text-xs font-semibold text-white/85 uppercase tracking-wider">
                          Order again in one tap
                        </div>
                        <div className="font-display text-lg font-semibold mt-0.5">
                          Your usual from {suggestions.usual.restaurantName}
                        </div>
                      </div>
                      <span className="text-2xl">🔁</span>
                    </button>
                  )}

                  <div className="grid grid-cols-2 gap-3">
                    {QUICK_CRAVINGS.map((c) => (
                      <button
                        key={c.label}
                        onClick={() => sendMessage(c.prompt)}
                        className="group p-4 rounded-2xl bg-white border border-[#ece2d8] hover:border-[#fc5c24]/60 hover:shadow-md transition text-left"
                      >
                        <span className="text-2xl block mb-1.5 group-hover:scale-110 transition-transform w-fit">
                          {c.emoji}
                        </span>
                        <div className="font-semibold text-sm text-[#1f1612]">{c.label}</div>
                        <div className="text-[11px] text-[#8d7b6d] mt-0.5 line-clamp-1">
                          {c.prompt}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  <div className={`max-w-[88%] lg:max-w-[75%] ${m.role === 'user' ? '' : 'w-full'}`}>
                    <div
                      className={`rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                        m.role === 'user'
                          ? 'bg-[#1f1612] text-white rounded-br-sm shadow-sm'
                          : 'bg-white border border-[#ece2d8] text-[#2a1f19] rounded-bl-sm shadow-sm'
                      }`}
                    >
                      {m.text || (sending && m.role === 'assistant' ? 'Looking up tasty options...' : '')}
                    </div>

                    {m.role === 'assistant' && m.traces && m.traces.length > 0 && (
                      <ToolTraceList traces={m.traces} />
                    )}

                    {m.role === 'assistant' && m.preview && !m.order && (
                      <div className="mt-2.5 rounded-2xl border-2 border-[#fbd5c4] bg-gradient-to-br from-[#fff8f4] to-white p-4 space-y-3 shadow-sm">
                        <div className="flex items-center justify-between">
                          <span className="font-display font-semibold text-base text-[#1f1612]">
                            {m.preview.restaurantName}
                          </span>
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#d94612] bg-[#fff0e8] px-2.5 py-1 rounded-full">
                            <Clock className="w-3 h-3" /> {m.preview.etaMin} min
                          </span>
                        </div>
                        <div className="text-xs text-[#5c4c41] space-y-1.5">
                          {m.preview.items.map((it) => (
                            <div key={it.id} className="flex justify-between">
                              <span className="font-medium">
                                {it.qty}× {it.name}
                              </span>
                              <span>₹{it.lineTotal}</span>
                            </div>
                          ))}
                          <div className="border-t border-[#f0e3d6] pt-2 flex justify-between text-[#8d7b6d]">
                            <span>Delivery, packaging &amp; GST</span>
                            <span>
                              ₹
                              {m.preview.totals.deliveryFee +
                                m.preview.totals.platformFee +
                                m.preview.totals.gst}
                            </span>
                          </div>
                          <div className="flex justify-between font-bold text-[#1f1612] text-sm">
                            <span>To Pay</span>
                            <span>₹{m.preview.totals.total}</span>
                          </div>
                        </div>

                        {m.preview.needsExtraConfirmation && (
                          <div className="flex items-start gap-2 p-2.5 rounded-xl bg-amber-100/80 text-amber-900 text-xs">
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
                          className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-[0.99] text-white text-sm font-semibold flex items-center justify-center gap-2 transition shadow-sm disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          {m.preview.needsExtraConfirmation
                            ? `Yes, Place Big Order · ₹${m.preview.totals.total}`
                            : `Place Order · ₹${m.preview.totals.total}`}
                        </button>
                      </div>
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
              ))}
              <div ref={chatBottomRef} />
            </div>

            {/* Inviting Chat Composer */}
            <div className="p-3 md:p-4 bg-white border-t border-[#efe5da] shrink-0">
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
                      ? 'bg-rose-500 border-rose-500 text-white animate-pulse'
                      : 'border-[#e6dace] text-[#6b5b4f] hover:bg-[#faf5ef]'
                  }`}
                >
                  {listening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
                </button>
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  disabled={sending}
                  placeholder="Craving biryani, dosa, or something spicy under ₹300?"
                  className="flex-1 px-4 py-3 rounded-2xl border border-[#e6dace] bg-[#fdfaf7] text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#fc5c24]/40 focus:border-[#fc5c24] transition"
                />
                <button
                  type="submit"
                  disabled={sending || !input.trim()}
                  className="p-3 rounded-2xl bg-[#fc5c24] hover:bg-[#e44b15] text-white transition disabled:opacity-40 shrink-0 shadow-sm shadow-[#fc5c24]/25"
                >
                  <Send className="w-5 h-5" />
                </button>
              </form>
            </div>
          </>
        )}
      </main>

      {/* === RIGHT LIVE BAG PANEL === */}
      <aside className="hidden lg:flex flex-col w-80 bg-white border-l border-[#efe5da] shrink-0">
        <div className="h-16 px-5 border-b border-[#efe5da] flex items-center justify-between">
          <div className="flex items-center gap-2 font-display font-semibold text-base text-[#1f1612]">
            <ShoppingBag className="w-4 h-4 text-[#fc5c24]" />
            Your Bag
            {cart.itemCount > 0 && (
              <span className="font-sans px-2 py-0.5 rounded-full bg-[#fff0e8] text-[#d94612] text-xs font-bold">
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
            <div className="text-center py-20 text-[#9e8b7c] text-sm">
              <div className="text-4xl mb-3 animate-float-slow">🥡</div>
              <p className="font-semibold text-[#5c4c41]">Your bag is empty</p>
              <p className="text-xs mt-1 max-w-[180px] mx-auto">
                Tell Genie what sounds tasty or pick dishes from Explore.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="pb-3 border-b border-[#f2e9df]">
                <div className="font-display font-semibold text-base text-[#1f1612]">
                  {cart.restaurantName}
                </div>
                <div className="text-xs text-[#7a685b] flex items-center gap-1.5 mt-0.5">
                  <Clock className="w-3.5 h-3.5 text-[#fc5c24]" /> Fresh in ~{cart.etaMin} min
                </div>
              </div>

              <div className="space-y-3">
                {cart.items.map((item) => (
                  <div key={item.id} className="flex items-start justify-between gap-2 text-sm">
                    <div className="min-w-0">
                      <div className="font-semibold text-[#1f1612] truncate">{item.name}</div>
                      <div className="text-xs text-[#8d7b6d]">₹{item.unitPrice} each</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0 bg-[#faf4ee] rounded-xl p-0.5 border border-[#ece2d8]">
                      <button
                        onClick={() => handleCartQty(item.id, item.qty - 1)}
                        className="w-6 h-6 rounded-lg flex items-center justify-center hover:bg-white text-[#5c4c41] transition"
                      >
                        <Minus className="w-3 h-3" />
                      </button>
                      <span className="w-5 text-center text-xs font-bold text-[#1f1612]">
                        {item.qty}
                      </span>
                      <button
                        onClick={() => handleCartQty(item.id, item.qty + 1)}
                        className="w-6 h-6 rounded-lg flex items-center justify-center hover:bg-white text-[#5c4c41] transition"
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
                  className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] flex items-start gap-1.5"
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {cart.items.length > 0 && (
          <div className="p-5 border-t border-[#efe5da] bg-[#fdfaf7] space-y-3.5">
            <div>
              <div className="flex justify-between text-[11px] mb-1">
                <span className="text-[#8d7b6d]">Meal budget</span>
                <span className={overBudget ? 'text-rose-600 font-semibold' : 'text-[#5c4c41] font-semibold'}>
                  ₹{cart.totals.total} / ₹{user.defaultBudget}
                </span>
              </div>
              <div className="h-1.5 bg-[#ece2d8] rounded-full overflow-hidden">
                <div
                  style={{ width: `${budgetPct}%` }}
                  className={`h-full rounded-full transition-all ${overBudget ? 'bg-rose-500' : 'bg-emerald-500'}`}
                />
              </div>
            </div>

            <div className="text-xs space-y-1.5 text-[#6b5b4f]">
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
              <div className="flex justify-between font-bold text-sm text-[#1f1612] pt-2 border-t border-[#e8ddd2]">
                <span>To Pay</span>
                <span>₹{cart.totals.total}</span>
              </div>
            </div>

            <button
              onClick={handleManualPreview}
              className="w-full py-3 rounded-2xl bg-[#fc5c24] hover:bg-[#e44b15] active:scale-[0.99] text-white font-semibold text-sm transition shadow-md shadow-[#fc5c24]/25"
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
