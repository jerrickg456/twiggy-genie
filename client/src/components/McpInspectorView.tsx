import { useEffect, useState } from 'react';
import { Check, Copy, Cpu, Key, Server, Terminal } from 'lucide-react';
import { API_BASE, api } from '../api';
import type { UserProfile } from '../types';

interface McpInspectorViewProps {
  user: UserProfile;
}

const MCP_TOOLS = [
  'search_restaurants',
  'get_menu',
  'add_to_cart',
  'view_cart',
  'preview_order',
  'place_order',
  'track_order',
  'cancel_order',
];

export function McpInspectorView({ user }: McpInspectorViewProps) {
  const [evalToken, setEvalToken] = useState('');
  const [copied, setCopied] = useState(false);
  const [clientTab, setClientTab] = useState<'cursor' | 'claude-code' | 'claude-desktop' | 'inspector'>('cursor');
  const [pool, setPool] = useState<
    Array<{
      model: string;
      available: boolean;
      cooldown_seconds: number;
      remaining_tokens: number | null;
      remaining_requests: number | null;
    }>
  >([]);

  useEffect(() => {
    api.health().then((res) => setPool(res.pool_status || [])).catch(() => {});
  }, []);

  const mcpUrl = `${API_BASE || window.location.origin}/mcp`;
  const tok = evalToken || '<YOUR_BEARER_TOKEN>';

  const generateEvalToken = async () => {
    const res = await api.createEvalToken({
      diet: user.diet,
      allergens: user.allergens,
      city: user.city,
      budget: user.budget,
    });
    setEvalToken(res.token);
  };

  const snippet = (() => {
    if (clientTab === 'claude-code') {
      return `claude mcp add --transport http twiggy-genie ${mcpUrl} \\\n  --header "Authorization: Bearer ${tok}"`;
    }
    if (clientTab === 'claude-desktop') {
      return JSON.stringify(
        {
          mcpServers: {
            'twiggy-genie': {
              command: 'npx',
              args: ['-y', 'mcp-remote', mcpUrl, '--header', `Authorization:Bearer ${tok}`],
            },
          },
        },
        null,
        2,
      );
    }
    if (clientTab === 'inspector') {
      return `npx @modelcontextprotocol/inspector\n\n# In Inspector UI:\n# Transport Type: Streamable HTTP\n# URL:            ${mcpUrl}\n# Header:         Authorization: Bearer ${tok}`;
    }
    return JSON.stringify(
      {
        mcpServers: {
          'twiggy-genie': {
            url: mcpUrl,
            headers: {
              Authorization: `Bearer ${tok}`,
            },
          },
        },
      },
      null,
      2,
    );
  })();

  const copyConfig = () => {
    navigator.clipboard.writeText(snippet);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="lg:col-span-7 rounded-2xl border border-zinc-200 bg-white p-5 space-y-4 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-xl bg-[#FF5200] text-white flex items-center justify-center">
              <Server className="h-4 w-4 text-white" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-[#1C1C1C]">Remote Streamable HTTP MCP Server</h2>
              <p className="text-xs text-[#686B78] font-mono">{mcpUrl}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={generateEvalToken}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF5200] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#E04800]"
          >
            <Key className="h-3.5 w-3.5" /> Mint Eval Bearer Token
          </button>
        </div>

        {evalToken && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs">
            <div className="font-medium text-emerald-900 mb-1">Fresh Eval Token Created (POST /api/eval/token)</div>
            <code className="block font-mono text-[11px] text-emerald-800 break-all">{evalToken}</code>
          </div>
        )}

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex rounded-lg bg-zinc-100 p-0.5 text-[11px]">
              {[
                { id: 'cursor', label: 'Cursor / HTTP' },
                { id: 'claude-code', label: 'Claude Code' },
                { id: 'claude-desktop', label: 'Claude Desktop' },
                { id: 'inspector', label: 'MCP Inspector' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setClientTab(t.id as typeof clientTab)}
                  className={`rounded-md px-2.5 py-1 font-medium transition ${
                    clientTab === t.id ? 'bg-white text-[#1C1C1C] shadow-2xs' : 'text-zinc-500 hover:text-zinc-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={copyConfig}
              className="inline-flex items-center gap-1 text-xs text-zinc-600 hover:text-zinc-950"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[#1BA672]" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-zinc-500 mb-1.5">
            <Terminal className="h-3 w-3" /> Works with Claude, Cursor, ChatGPT Connectors &amp; MCP Inspector
          </div>
          <pre className="rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 text-[11px] font-mono text-zinc-800 overflow-x-auto">
            {snippet}
          </pre>
        </div>

        <div>
          <h3 className="text-xs font-semibold text-zinc-900 mb-2">Registered MCP Tools (Zod Schemas)</h3>
          <div className="flex flex-wrap gap-1.5">
            {MCP_TOOLS.map((t) => (
              <code
                key={t}
                className="rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-mono text-zinc-800"
              >
                {t}
              </code>
            ))}
          </div>
        </div>
      </div>

      <div className="lg:col-span-5 rounded-2xl border border-zinc-200 bg-white p-5 space-y-4 shadow-2xs">
        <div className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-xl bg-[#FFF2EB] border border-[#FF5200]/20 flex items-center justify-center">
            <Cpu className="h-4 w-4 text-[#FF5200]" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-[#1C1C1C]">Backend Model Router</h2>
            <p className="text-xs text-[#686B78]">Server-side automatic failover on 429 rate limits</p>
          </div>
        </div>

        <div className="space-y-2">
          {pool.map((m) => (
            <div
              key={m.model}
              className="rounded-xl border border-zinc-200/80 bg-zinc-50/50 px-3.5 py-2.5 flex items-center justify-between"
            >
              <div>
                <code className="text-xs font-mono font-medium text-zinc-900">{m.model}</code>
                <div className="text-[11px] text-zinc-500 mt-0.5">
                  {m.remaining_tokens !== null
                    ? `${m.remaining_tokens.toLocaleString()} tok left`
                    : 'Ready on demand'}
                  {m.remaining_requests !== null ? ` · ${m.remaining_requests} req left` : ''}
                </div>
              </div>
              <span
                className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
                  m.available
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-amber-50 text-amber-700 border border-amber-200'
                }`}
              >
                {m.available ? 'Active' : `Cooldown ${m.cooldown_seconds}s`}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
