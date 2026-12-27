import assert from 'node:assert/strict';
import test from 'node:test';
import { decideApproval, discoverMcpServer, McpToolSource } from '@tensorpass/aiconnect';
import { approvalPolicy } from '../../../lib/chatPolicy.ts';
import { getReleaseDeskState, resetReleaseStore } from '../../../lib/releases.ts';
import { GET as getAiCatalog } from '../../.well-known/ai-catalog.json/route.ts';
import { GET as getServerCard } from '../../.well-known/mcp/server-card.json/route.ts';
import { DELETE, GET, POST } from './route.ts';

const ORIGIN = 'http://localhost:3000';
const MCP_URL = `${ORIGIN}/api/mcp`;
let nextId = 1;

test.beforeEach(() => {
  resetReleaseStore();
});

async function rpc(method: string, params: Record<string, unknown> = {}) {
  const response = await POST(new Request(MCP_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: nextId++, method, params }),
  }));
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') ?? '', /^text\/event-stream/);
  assert.equal(response.headers.get('mcp-session-id'), null);
  const dataLine = (await response.text()).split('\n').find((line) => line.startsWith('data: '));
  assert.ok(dataLine, 'event stream carries a JSON-RPC payload');
  return JSON.parse(dataLine.slice('data: '.length)).result;
}

test('initialize returns release-desk server info without a session', async () => {
  const result = await rpc('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'test', version: '0.1.0' },
  });
  assert.equal(result.serverInfo.name, 'release-desk');
});

test('tools/list exposes all 3 tools with expected readOnlyHint annotations', async () => {
  const { tools } = await rpc('tools/list');
  const byName = new Map<string, { annotations?: Record<string, unknown> }>(
    tools.map((tool: { name: string; annotations?: Record<string, unknown> }) => [tool.name, tool]),
  );

  assert.deepEqual([...byName.keys()], ['list_services', 'inspect_release', 'trigger_rollback']);
  assert.equal(byName.get('list_services')?.annotations?.readOnlyHint, true);
  assert.equal(byName.get('inspect_release')?.annotations?.readOnlyHint, true);
  assert.equal(byName.get('trigger_rollback')?.annotations?.readOnlyHint, false);
  assert.equal(byName.get('trigger_rollback')?.annotations?.destructiveHint, true);
});

test('McpToolSource lists tools, runs read-only tools, enforces approval policy, and executes rollback', async () => {
  const source = new McpToolSource(MCP_URL, 'test-client', {
    fetch: (url, init) => POST(new Request(url, init)),
    announce: false,
  });

  const definitions = await source.listTools();
  assert.deepEqual(definitions.map((t) => t.name), ['list_services', 'inspect_release', 'trigger_rollback']);

  // Verify AI Connect approval policy: read-only tools run automatically; trigger_rollback asks for approval.
  const listDef = definitions.find((t) => t.name === 'list_services');
  const inspectDef = definitions.find((t) => t.name === 'inspect_release');
  const rollbackDef = definitions.find((t) => t.name === 'trigger_rollback');

  assert.equal(
    decideApproval({
      call: { id: '1', name: 'list_services', arguments: {} },
      tool: listDef,
      policy: approvalPolicy,
      approvedKinds: new Set(),
    }).verdict,
    'run',
  );
  assert.equal(
    decideApproval({
      call: { id: '2', name: 'inspect_release', arguments: { service: 'payments-api' } },
      tool: inspectDef,
      policy: approvalPolicy,
      approvedKinds: new Set(),
    }).verdict,
    'run',
  );
  assert.equal(
    decideApproval({
      call: {
        id: '3',
        name: 'trigger_rollback',
        arguments: { service: 'payments-api', reason: 'Revert error spike' },
      },
      tool: rollbackDef,
      policy: approvalPolicy,
      approvedKinds: new Set(),
    }).verdict,
    'ask',
  );

  // Execute read-only tools.
  const listJson = await source.callTool('list_services', { status: 'incident' });
  assert.equal(typeof listJson, 'string');
  assert.equal(JSON.parse(listJson as string).services[0].service, 'payments-api');

  const inspectJson = await source.callTool('inspect_release', { service: 'payments-api' });
  assert.equal(JSON.parse(inspectJson as string).currentVersion, 'v2.14.0');

  // Execute state-changing tool and verify live store mutates.
  const rollbackJson = await source.callTool('trigger_rollback', {
    service: 'payments-api',
    reason: 'Revert checkout 503 spike after v2.14.0',
  });
  const rollbackPayload = JSON.parse(rollbackJson as string);
  assert.equal(rollbackPayload.status, 'rolled_back');
  assert.equal(rollbackPayload.service.currentVersion, 'v2.13.4');

  const liveState = getReleaseDeskState();
  assert.equal(liveState.auditLog.length, 1);
  assert.equal(liveState.services.find((s) => s.service === 'payments-api')?.status, 'rolled_back');
});

test('invalid tool inputs return a structured tool error', async () => {
  const result = await rpc('tools/call', {
    name: 'trigger_rollback',
    arguments: { service: 'payments-api', targetVersion: 'not-semver', reason: 'bad' },
  });
  assert.equal(result.isError, true);
});

test('MCP Server Card and AI Catalog resolve via discoverMcpServer', async () => {
  const discovered = await discoverMcpServer({
    origin: ORIGIN,
    fetch: async (url) => {
      const target = new URL(String(url));
      if (target.pathname === '/.well-known/ai-catalog.json') {
        return getAiCatalog();
      }
      if (target.pathname === '/.well-known/mcp/server-card.json') {
        return getServerCard(new Request(target));
      }
      return new Response('Not found', { status: 404 });
    },
  });

  assert.ok(discovered);
  assert.equal(discovered.found, 'catalog');
  assert.equal(discovered.name, 'aiconnect-mcp-demo/release-desk');
  assert.equal(discovered.endpoint, MCP_URL);
});

test('GET and DELETE return 405 Method Not Allowed', () => {
  assert.equal(GET().status, 405);
  assert.equal(DELETE().status, 405);
});

test('body larger than 16 KB returns 413 Payload Too Large', async () => {
  const base = JSON.stringify({ jsonrpc: '2.0', id: nextId++, method: 'ping' });
  const oversized = base + ' '.repeat(16_385 - Buffer.byteLength(base));
  const response = await POST(new Request(MCP_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      'x-real-ip': '198.51.100.40',
    },
    body: oversized,
  }));
  assert.equal(response.status, 413);
});

test('rate limiter returns 429 with Retry-After after 60 requests per minute', async () => {
  const ping = () => JSON.stringify({ jsonrpc: '2.0', id: nextId++, method: 'ping' });
  const send = (ip: string) => POST(new Request(MCP_URL, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
      'x-real-ip': ip,
    },
    body: ping(),
  }));

  for (let i = 1; i <= 60; i += 1) {
    const res = await send('198.51.100.99');
    assert.equal(res.status, 200);
    await res.text();
  }

  const limited = await send('198.51.100.99');
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get('retry-after')) >= 1);
});
