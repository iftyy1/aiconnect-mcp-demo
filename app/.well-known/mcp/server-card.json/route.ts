// Publishes the MCP Server Card for this app so clients using SEP-2127 discovery (including TensorPass
// `discoverMcpServer`) can locate the local Streamable HTTP MCP endpoint automatically.

import { SERVER_CARD_TYPE } from '@tensorpass/aiconnect';

export function GET(request: Request): Response {
  const endpoint = new URL('/api/mcp', request.url).href;
  const card = {
    name: 'aiconnect-mcp-demo/release-desk',
    title: 'Release Desk MCP Server',
    description: 'Inspect service releases, telemetry, and incidents, and execute approved rollbacks.',
    remotes: [
      {
        type: 'streamable-http',
        url: endpoint,
      },
    ],
  };

  return new Response(JSON.stringify(card, null, 2), {
    status: 200,
    headers: {
      'Content-Type': `${SERVER_CARD_TYPE}; charset=utf-8`,
      'Cache-Control': 'public, max-age=300',
    },
  });
}
