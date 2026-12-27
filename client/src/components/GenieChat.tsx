import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Cpu,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  ShieldAlert,
  Sparkles,
  Volume2,
  VolumeX,
  Wrench,
} from 'lucide-react';
import { api, streamGenieChat } from '../api';
import type { CartState, ChatMessage, ToolTraceItem, UserProfile } from '../types';
import { RichMessage } from './RichMessage';
import BlurText from './reactbits/BlurText';

interface GenieChatProps {
  user: UserProfile;
  usualRestaurant: { id: string; name: string } | null;
  liveOrderEvent: { id: string; status: string; restaurant_name: string } | null;
  initialPrompt?: string | null;
  onInitialPromptConsumed?: () => void;
  onCartUpdated: (cart: CartState) => void;
  onOrderActivity: () => void;
}

const STARTER_PROMPTS = [
  'Order something spicy under ₹300 arriving in 30 mins',
  'Suggest a light Jain lunch',
  'Bhaiya kuch teekha veg bhejo 300 ke andar',
  'Order 10 paneer biryanis for the office',
  'Something nice',
];

function ToolTraceGroup({ traces }: { traces: ToolTraceItem[] }) {
  const [expanded, setExpanded] = useState(false);
  const [openIdx, setOpenIdx] = useState<number | null>(null);
  const totalMs = traces.reduce((sum, t) => sum + t.duration_ms, 0);
  const hasBlocked = traces.some((t) => Boolean(t.error));

  return (
    <div className="w-full space-y-1.5">
      <button
        type="button"
        onClick={() => setExpanded((e) => !e)}
        className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-[11px] font-medium transition ${
          hasBlocked
            ? 'border-amber-200 bg-amber-50/70 text-amber-900 hover:bg-amber-50'
            : 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300 hover:text-zinc-900'
        }`}
      >
        {hasBlocked ? (
          <ShieldAlert className="h-3 w-3 text-amber-600" />
        ) : (
          <Wrench className="h-3 w-3 text-zinc-400" />
        )}
        <span>
          {traces.length} MCP {traces.length === 1 ? 'tool' : 'tools'} · {totalMs}ms
        </span>
        {expanded ? <ChevronDown className="h-3 w-3 text-zinc-400" /> : <ChevronRight className="h-3 w-3 text-zinc-400" />}
      </button>

      {expanded && (
        <div className="space-y-1.5 pl-1">
          {traces.map((trace, idx) => {
            const isBlocked = Boolean(trace.error);
            const isOpen = openIdx === idx;
            return (
              <div
                key={trace.id}
                className={`rounded-lg border text-xs transition ${
                  isBlocked ? 'border-amber-200 bg-amber-50/70' : 'border-zinc-200/80 bg-zinc-50/80'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setOpenIdx(isOpen ? null : idx)}
                  className="w-full flex items-center justify-between px-2.5 py-1.5 text-left"
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    {isBlocked ? (
                      <ShieldAlert className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                    ) : (
                      <Wrench className="h-3.5 w-3.5 text-zinc-500 shrink-0" />
                    )}
                    <code className="font-mono text-[11px] font-medium text-zinc-900">{trace.name}</code>
                    <span className="text-[11px] text-zinc-400 truncate font-mono">
                      ({Object.entries(trace.args || {}).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(', ')})
                    </span>
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0 ml-2 text-[10px] text-zinc-400">
                    {trace.duration_ms}ms
                    {isOpen ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                  </span>
                </button>
                {isOpen && (
                  <div className="border-t border-zinc-200/70 px-2.5 py-2 font-mono text-[10px] text-zinc-600 overflow-x-auto bg-white rounded-b-lg">
                    <pre className="whitespace-pre-wrap break-words">
                      {JSON.stringify(trace.error ? { error: trace.error } : trace.result, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function GenieChat({
  user,
  usualRestaurant,
  liveOrderEvent,
  initialPrompt,
  onInitialPromptConsumed,
  onCartUpdated,
  onOrderActivity,
}: GenieChatProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [activeTools, setActiveTools] = useState<Array<{ id: string; name: string }>>([]);
  const [recording, setRecording] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    api
      .getHistory('default')
      .then((res) => setMessages((prev) => (prev.length === 0 ? res.messages : prev)))
      .catch(() => {});
  }, [user.id]);

  useEffect(() => {
    if (!liveOrderEvent) return;
    setMessages((prev) => {
      const tag = `${liveOrderEvent.id}:${liveOrderEvent.status}`;
      if (prev.some((m) => m.id === tag)) return prev;
      return [
        ...prev,
        {
          id: tag,
          role: 'assistant',
          content: `Live order update for **${liveOrderEvent.restaurant_name}** (${liveOrderEvent.id}): status is now **${liveOrderEvent.status.replace(/_/g, ' ')}**.`,
        },
      ];
    });
  }, [liveOrderEvent]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, activeTools]);

  useEffect(() => {
    if (initialPrompt && !busy) {
      const p = initialPrompt;
      onInitialPromptConsumed?.();
      sendMessage(p);
    }
  }, [initialPrompt]);

  const speak = (text: string) => {
    if (!ttsEnabled || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text.replace(/[*_`#]/g, ''));
    utter.lang = 'en-IN';
    utter.rate = 1.05;
    window.speechSynthesis.speak(utter);
  };

  const sendMessage = async (textOverride?: string) => {
    const prompt = (textOverride ?? input).trim();
    if (!prompt || busy) return;

    setError('');
    setInput('');
    setBusy(true);
    setActiveTools([]);

    const userMsg: ChatMessage = { id: `u_${Date.now()}`, role: 'user', content: prompt };
    const assistantId = `a_${Date.now()}`;
    const assistantStub: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      tool_calls: [],
      streaming: true,
    };

    setMessages((prev) => [...prev, userMsg, assistantStub]);

    await streamGenieChat(prompt, {
      sessionId: 'default',
      onToolStart: (tool) => setActiveTools((prev) => [...prev, { id: tool.id, name: tool.name }]),
      onToolEnd: (trace) => {
        setActiveTools((prev) => prev.filter((t) => t.id !== trace.id));
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, tool_calls: [...(m.tool_calls || []), trace] } : m,
          ),
        );
      },
      onTextDelta: (chunk) => {
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + chunk } : m)),
        );
      },
      onDone: (payload) => {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId
              ? {
                  ...m,
                  content: payload.reply,
                  tool_calls: payload.tool_calls,
                  model: payload.model,
                  latency_ms: payload.latency_ms,
                  usage: payload.usage,
                  streaming: false,
                }
              : m,
          ),
        );
        onCartUpdated(payload.cart);
        if (payload.tool_calls.some((t) => t.name === 'place_order' || t.name === 'cancel_order')) {
          onOrderActivity();
        }
        speak(payload.reply);
        setBusy(false);
      },
      onError: (msg) => {
        setMessages((prev) => prev.filter((m) => m.id !== assistantId));
        setError(msg);
        setBusy(false);
      },
    });
  };

  const handleReset = async () => {
    await api.clearHistory('default');
    setMessages([]);
    setError('');
  };

  const toggleVoice = async () => {
    if (recording) {
      mediaRecorderRef.current?.stop();
      setRecording(false);
      return;
    }

    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        const recorder = new MediaRecorder(stream);
        chunksRef.current = [];
        recorder.ondataavailable = (e) => {
          if (e.data.size > 0) chunksRef.current.push(e.data);
        };
        recorder.onstop = async () => {
          stream.getTracks().forEach((t) => t.stop());
          const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
          const reader = new FileReader();
          reader.onloadend = async () => {
            const base64 = String(reader.result || '').split(',')[1];
            if (!base64) return;
            try {
              const res = await api.transcribeAudio(base64, blob.type);
              if (res.text) setInput((prev) => (prev ? `${prev} ${res.text}` : res.text));
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Voice transcription failed');
            }
          };
          reader.readAsDataURL(blob);
        };
        mediaRecorderRef.current = recorder;
        recorder.start();
        setRecording(true);
        return;
      } catch {
        // Fallback below
      }
    }

    if (SpeechRec) {
      const rec = new SpeechRec() as {
        lang: string;
        onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        start: () => void;
      };
      rec.lang = 'en-IN';
      rec.onresult = (e) => {
        const transcript = e.results[0]?.[0]?.transcript || '';
        if (transcript) setInput(transcript);
        setRecording(false);
      };
      rec.onerror = () => setRecording(false);
      setRecording(true);
      rec.start();
    } else {
      setError('Microphone recording is not supported in this browser.');
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-140px)] min-h-[540px] rounded-2xl border border-zinc-200 bg-white shadow-xs overflow-hidden">
      {/* Chat Header */}
      <div className="flex items-center justify-between px-5 py-3.5 border-b border-zinc-100 bg-white">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-xl bg-[#FF5200] text-white flex items-center justify-center">
            <Sparkles className="h-4 w-4 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-[#1C1C1C]">Genie Agent</h2>
              <span className="rounded-full bg-[#FFF2EB] border border-[#FF5200]/20 px-2 py-0.5 text-[10px] font-medium text-[#FF5200]">
                {user.city} · {user.diet}
                {user.allergens.length > 0 ? ` · no ${user.allergens.join(', ')}` : ''}
              </span>
            </div>
            <p className="text-[11px] text-[#686B78]">
              Uses the same 8 MCP tools with code-enforced safety guardrails
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setTtsEnabled((v) => !v)}
            title={ttsEnabled ? 'Disable spoken replies' : 'Speak agent replies'}
            className={`rounded-lg p-2 text-xs transition ${
              ttsEnabled ? 'bg-orange-50 text-orange-700' : 'text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700'
            }`}
          >
            {ttsEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={handleReset}
            title="New conversation"
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5 bg-[#FCFCFD]">
        {messages.length === 0 && (
          <div className="py-10 text-center space-y-5 max-w-lg mx-auto">
            <BlurText
              text={`What are you craving in ${user.city}?`}
              animateBy="words"
              direction="top"
              delay={45}
              className="text-xl font-semibold text-zinc-900 justify-center"
            />
            <p className="text-xs text-zinc-500">
              Try natural English or Hinglish, test allergen/diet traps, or ask to swap dishes mid-order.
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {usualRestaurant && (
                <button
                  type="button"
                  onClick={() => sendMessage(`Order my usual from ${usualRestaurant.name}`)}
                  className="rounded-full border border-orange-200 bg-orange-50 px-3 py-1.5 text-xs font-medium text-orange-800 hover:bg-orange-100 transition"
                >
                  Your usual from {usualRestaurant.name}?
                </button>
              )}
              {STARTER_PROMPTS.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => sendMessage(p)}
                  className="rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-xs text-zinc-700 hover:border-orange-300 hover:bg-orange-50/40 transition"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) => (
          <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[85%] space-y-2 ${
                m.role === 'user' ? 'items-end flex flex-col' : 'items-start flex flex-col'
              }`}
            >
              {m.role === 'assistant' && m.tool_calls && m.tool_calls.length > 0 && (
                <ToolTraceGroup traces={m.tool_calls} />
              )}

              <div
                className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-[#FF5200] text-white rounded-br-sm'
                    : 'bg-white border border-zinc-200/90 text-[#1C1C1C] shadow-2xs rounded-bl-sm'
                }`}
              >
                {m.content ? (
                  m.role === 'assistant' ? (
                    <RichMessage content={m.content} />
                  ) : (
                    m.content
                  )
                ) : (
                  'Thinking...'
                )}
              </div>

              {m.role === 'assistant' && m.model && (
                <div className="flex items-center gap-2 text-[10px] text-zinc-400 px-1 font-mono">
                  <span className="inline-flex items-center gap-1">
                    <Cpu className="h-3 w-3" /> {m.model}
                  </span>
                  {m.latency_ms !== undefined && <span>· {m.latency_ms}ms</span>}
                  {m.usage?.total_tokens ? <span>· {m.usage.total_tokens} tok</span> : null}
                </div>
              )}
            </div>
          </div>
        ))}

        {activeTools.length > 0 && (
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <span className="h-2 w-2 rounded-full bg-orange-500 animate-ping" />
            Running MCP tool: <code className="font-mono text-zinc-800">{activeTools[activeTools.length - 1].name}</code>
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
            {error}
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage();
        }}
        className="border-t border-zinc-100 bg-white p-3.5 flex items-center gap-2"
      >
        <button
          type="button"
          onClick={toggleVoice}
          title={recording ? 'Stop voice recording' : 'Voice order (Groq Whisper / Web Speech)'}
          className={`rounded-xl p-2.5 border transition ${
            recording
              ? 'border-rose-300 bg-rose-50 text-rose-600 animate-pulse'
              : 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100'
          }`}
        >
          {recording ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>

        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder='Ask Genie... e.g. "spicy veg under ₹300 in 30 mins" or "yes"'
          className="flex-1 rounded-xl border border-zinc-200 bg-zinc-50/50 px-4 py-2.5 text-sm text-[#1C1C1C] outline-none focus:bg-white focus:border-[#FF5200] focus:ring-2 focus:ring-[#FF5200]/10"
        />

        <button
          type="submit"
          disabled={busy || !input.trim()}
          className="inline-flex items-center gap-1.5 rounded-xl bg-[#FF5200] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#E04800] disabled:opacity-40 transition"
        >
          Send <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </div>
  );
}
