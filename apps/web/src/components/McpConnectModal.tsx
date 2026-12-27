'use client';
import { useState } from 'react';
import { Check, Copy, Plug, X } from 'lucide-react';
import { API_URL } from '@/lib/api';

export function McpConnectModal({
  token,
  onClose,
}: {
  token: string;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState<string | null>(null);

  const copy = (label: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopied(label);
    setTimeout(() => setCopied(null), 1500);
  };

  const mcpUrl = `${API_URL}/mcp`;
  const cursorConfig = JSON.stringify(
    {
      mcpServers: {
        'twiggy-genie': {
          url: mcpUrl,
          headers: { Authorization: `Bearer ${token}` },
        },
      },
    },
    null,
    2
  );

  const inspectorCmd = `npx @modelcontextprotocol/inspector --transport http --server-url ${mcpUrl} --header "Authorization: Bearer ${token}"`;

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#1c1612] rounded-2xl max-w-xl w-full p-6 shadow-2xl border border-stone-200 dark:border-[#342921] text-[#1f1612] dark:text-[#f6ede4] max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Plug className="w-5 h-5 text-twiggy-500" />
            <h2 className="text-lg font-bold">Connect Any MCP Client</h2>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-stone-100">
            <X className="w-5 h-5 text-stone-500" />
          </button>
        </div>

        <p className="text-xs text-stone-600 mb-4">
          Twiggy exposes a stateless Streamable HTTP MCP server at <code className="bg-stone-100 px-1.5 py-0.5 rounded">{mcpUrl}</code>. All 8 tools enforce your server-side diet, allergen, budget, and confirmationId guardrails.
        </p>

        <div className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold text-stone-700">Your Bearer Token</span>
              <button
                onClick={() => copy('token', token)}
                className="text-xs text-twiggy-600 flex items-center gap-1 hover:underline"
              >
                {copied === 'token' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied === 'token' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="bg-stone-900 text-emerald-300 text-[11px] p-3 rounded-xl overflow-x-auto">{token}</pre>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold text-stone-700">Cursor / Claude Desktop Config</span>
              <button
                onClick={() => copy('cursor', cursorConfig)}
                className="text-xs text-twiggy-600 flex items-center gap-1 hover:underline"
              >
                {copied === 'cursor' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied === 'cursor' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="bg-stone-900 text-stone-100 text-[11px] p-3 rounded-xl overflow-x-auto">{cursorConfig}</pre>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold text-stone-700">MCP Inspector CLI</span>
              <button
                onClick={() => copy('inspector', inspectorCmd)}
                className="text-xs text-twiggy-600 flex items-center gap-1 hover:underline"
              >
                {copied === 'inspector' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied === 'inspector' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="bg-stone-900 text-amber-200 text-[11px] p-3 rounded-xl overflow-x-auto whitespace-pre-wrap">{inspectorCmd}</pre>
          </div>
        </div>
      </div>
    </div>
  );
}
