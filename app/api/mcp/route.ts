// Stateless Streamable HTTP MCP server at /api/mcp.
// Each POST gets a fresh McpServer and WebStandardStreamableHTTPServerTransport with no session id.
// Tool results are validated against the shared chatPolicy guard before leaving the server.
// Relative imports include .ts extensions so `npm test` can load this route directly in Node.

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import {
  WebStandardStreamableHTTPServerTransport,
} from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { checkToolResult } from '@tensorpass/aiconnect/guards';
import { z } from 'zod';
import { chatPolicy } from '../../../lib/chatPolicy.ts';
import { createRateLimit, tooManyRequests, visitorAddress } from '../../../lib/rateLimit.ts';
import {
  ENVIRONMENTS,
  inspectRelease,
  listServices,
  SERVICE_STATUSES,
  triggerRollback,
} from '../../../lib/releases.ts';

const MAX_BODY_BYTES = 16_384;

const READ_ONLY = {
  readOnlyHint: true,
  openWorldHint: false,
};

const STATE_CHANGING = {
  readOnlyHint: false,
  destructiveHint: true,
  idempotentHint: false,
  openWorldHint: false,
};

const rateLimit = createRateLimit({ limit: 60, windowMs: 60_000 });

const textResult = (value: string, isError = false) => ({
  content: [{ type: 'text' as const, text: value }],
  isError,
});

// Ensure no guarded internal token or pattern leaves the MCP server.
const checkedResult = (value: string) => (
  checkToolResult(value, chatPolicy).ok
    ? textResult(value)
    : textResult('This result was withheld by the server safety policy.', true)
);

function createReleaseServer(): McpServer {
  const server = new McpServer({
    name: 'release-desk',
    version: '0.1.0',
  });

  server.registerTool(
    'list_services',
    {
      title: 'List service releases',
      description:
        'List services managed by the Release Desk with their environment, current version, previous version, '
        + 'health status, error rate, p95 latency, and active incident count. Optional filters narrow the list; '
        + 'omit all filters to list every service.',
      inputSchema: {
        status: z
          .enum(SERVICE_STATUSES)
          .optional()
          .describe('Filter by health status: healthy, degraded, incident, or rolled_back.'),
        environment: z
          .enum(ENVIRONMENTS)
          .optional()
          .describe('Filter by deployment environment: production or staging.'),
      },
      annotations: READ_ONLY,
    },
    async ({ status, environment }) => {
      const services = listServices({ status, environment });
      return checkedResult(JSON.stringify({ services, total: services.length }));
    },
  );

  server.registerTool(
    'inspect_release',
    {
      title: 'Inspect release details',
      description:
        'Return detailed release telemetry for a single service, including its current and previous version, '
        + 'recent commits, active incidents, deployer, and deployment timestamp.',
      inputSchema: {
        service: z
          .string()
          .trim()
          .min(1, 'Service name is required.')
          .max(64, 'Service name is too long.')
          .describe('The exact service identifier, e.g. payments-api or checkout-web.'),
      },
      annotations: READ_ONLY,
    },
    async ({ service }) => {
      const details = inspectRelease(service);
      if (!details) {
        return textResult(
          `Service "${service}" was not found. Call the service list tool to view valid service names.`,
          true,
        );
      }
      return checkedResult(JSON.stringify(details));
    },
  );

  server.registerTool(
    'trigger_rollback',
    {
      title: 'Trigger service rollback',
      description:
        'Roll back a service to its previous known-good version (or a specified target version) and record the '
        + 'action in the audit log. This changes live service state and requires explicit user approval.',
      inputSchema: {
        service: z
          .string()
          .trim()
          .min(1, 'Service name is required.')
          .max(64, 'Service name is too long.')
          .describe('The service to roll back, e.g. payments-api.'),
        targetVersion: z
          .string()
          .trim()
          .regex(/^v\d+\.\d+\.\d+(-[a-zA-Z0-9.]+)?$/, 'Version must follow semver like v2.13.4.')
          .optional()
          .describe('Optional target version (e.g. v2.13.4). Defaults to the service previousVersion when omitted.'),
        reason: z
          .string()
          .trim()
          .min(5, 'Provide a brief reason of at least 5 characters for the audit log.')
          .max(240, 'Reason must be 240 characters or fewer.')
          .describe('Short explanation for why the rollback is being executed.'),
      },
      annotations: STATE_CHANGING,
    },
    async ({ service, targetVersion, reason }) => {
      const outcome = triggerRollback({ service, targetVersion, reason });
      if (!outcome.ok) {
        return textResult(outcome.error, true);
      }
      return checkedResult(JSON.stringify({
        status: 'rolled_back',
        rollback: outcome.rollback,
        service: outcome.service,
      }));
    },
  );

  return server;
}

export async function POST(request: Request): Promise<Response> {
  const allowed = rateLimit(visitorAddress(request.headers, 'x-real-ip'));
  if (!allowed.ok) {
    return tooManyRequests(allowed.retryAfterSeconds);
  }
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    maxRequestBodySize: MAX_BODY_BYTES,
  });
  await createReleaseServer().connect(transport);
  return transport.handleRequest(request);
}

function methodNotAllowed(): Response {
  return Response.json(
    { error: 'Method not allowed' },
    { status: 405, headers: { Allow: 'POST' } },
  );
}

export const GET = methodNotAllowed;
export const DELETE = methodNotAllowed;
