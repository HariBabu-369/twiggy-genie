/**
 * Thin MCP Streamable HTTP client used by Genie Agent so the web agent
 * always calls the exact same /mcp endpoint with the user's bearer token.
 */
export interface McpToolCallResult {
  isError: boolean;
  data: Record<string, unknown>;
  rawText: string;
}

export class McpHttpClient {
  private reqId = 1;

  constructor(
    private readonly baseUrl: string,
    private readonly bearerToken: string
  ) {}

  async rpc(method: string, params?: Record<string, unknown>): Promise<any> {
    const id = this.reqId++;
    const response = await fetch(`${this.baseUrl}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: `Bearer ${this.bearerToken}`,
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id,
        method,
        ...(params ? { params } : {}),
      }),
    });

    if (!response.ok) {
      const errBody = await response.text();
      throw new Error(`MCP HTTP ${response.status}: ${errBody}`);
    }

    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('text/event-stream')) {
      const text = await response.text();
      const dataLines = text
        .split(/\r?\n/)
        .filter((l) => l.startsWith('data:'))
        .map((l) => l.slice(5).trim())
        .filter(Boolean);
      const last = dataLines[dataLines.length - 1];
      if (!last) throw new Error('Empty SSE response from MCP server');
      return JSON.parse(last);
    }

    return response.json();
  }

  async listTools(): Promise<Array<{ name: string; description: string; inputSchema: any }>> {
    const json = await this.rpc('tools/list');
    if (json.error) throw new Error(json.error.message || 'MCP listTools failed');
    return json.result?.tools ?? [];
  }

  async callTool(name: string, args: Record<string, unknown> = {}): Promise<McpToolCallResult> {
    const json = await this.rpc('tools/call', { name, arguments: args });
    if (json.error) {
      return {
        isError: true,
        data: { ok: false, errorCode: 'MCP_RPC_ERROR', message: json.error.message },
        rawText: JSON.stringify(json.error),
      };
    }

    const result = json.result ?? {};
    const rawText = result.content?.[0]?.text ?? '{}';
    let parsed: Record<string, unknown> = {};
    if (result.structuredContent && typeof result.structuredContent === 'object') {
      parsed = result.structuredContent;
    } else {
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = { text: rawText };
      }
    }

    return {
      isError: Boolean(result.isError),
      data: parsed,
      rawText,
    };
  }
}
