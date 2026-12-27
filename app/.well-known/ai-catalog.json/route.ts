// Domain-wide AI Catalog (SEP-2127) pointing to this site's MCP Server Card.

import { AI_CATALOG_TYPE, SERVER_CARD_TYPE } from '@tensorpass/aiconnect';

export function GET(): Response {
  const catalog = {
    entries: [
      {
        type: SERVER_CARD_TYPE,
        url: '/.well-known/mcp/server-card.json',
      },
    ],
  };

  return new Response(JSON.stringify(catalog, null, 2), {
    status: 200,
    headers: {
      'Content-Type': `${AI_CATALOG_TYPE}; charset=utf-8`,
      'Cache-Control': 'public, max-age=300',
    },
  });
}
