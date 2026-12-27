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

  const claudeConfig = JSON.stringify(
    {
      mcpServers: {
        'twiggy-genie': {
          command: 'npx',
          args: [
            '-y',
            'mcp-remote',
            mcpUrl,
            '--header',
            `Authorization: Bearer ${token}`,
          ],
        },
      },
    },
    null,
    2
  );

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
            <h2 className="text-lg font-bold">Connect Any AI Assistant</h2>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-stone-100 dark:hover:bg-[#2d231c]">
            <X className="w-5 h-5 text-stone-500" />
          </button>
        </div>

        <p className="text-xs text-stone-600 dark:text-[#b7a595] mb-4">
          Connect your personal Twiggy account to Claude Desktop, Cursor, or MCP Inspector using{' '}
          <code className="bg-stone-100 dark:bg-[#2a2019] px-1.5 py-0.5 rounded">{mcpUrl}</code>.
        </p>

        <div className="space-y-4">
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold text-stone-700 dark:text-[#e1d2c5]">
                Your Bearer Token
              </span>
              <button
                onClick={() => copy('token', token)}
                className="text-xs text-twiggy-600 dark:text-orange-400 flex items-center gap-1 hover:underline"
              >
                {copied === 'token' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied === 'token' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="bg-stone-900 text-emerald-300 text-[11px] p-3 rounded-xl overflow-x-auto">{token}</pre>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold text-stone-700 dark:text-[#e1d2c5]">
                Claude Desktop Config (uses mcp-remote)
              </span>
              <button
                onClick={() => copy('claude', claudeConfig)}
                className="text-xs text-twiggy-600 dark:text-orange-400 flex items-center gap-1 hover:underline"
              >
                {copied === 'claude' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied === 'claude' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="bg-stone-900 text-stone-100 text-[11px] p-3 rounded-xl overflow-x-auto">{claudeConfig}</pre>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold text-stone-700 dark:text-[#e1d2c5]">
                Cursor Config (direct HTTP)
              </span>
              <button
                onClick={() => copy('cursor', cursorConfig)}
                className="text-xs text-twiggy-600 dark:text-orange-400 flex items-center gap-1 hover:underline"
              >
                {copied === 'cursor' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied === 'cursor' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <pre className="bg-stone-900 text-sky-200 text-[11px] p-3 rounded-xl overflow-x-auto">{cursorConfig}</pre>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs font-semibold text-stone-700 dark:text-[#e1d2c5]">
                MCP Inspector CLI
              </span>
              <button
                onClick={() => copy('inspector', inspectorCmd)}
                className="text-xs text-twiggy-600 dark:text-orange-400 flex items-center gap-1 hover:underline"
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
