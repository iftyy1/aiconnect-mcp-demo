# Release Desk — TensorPass AI Connect + Streamable HTTP MCP Demo

A production-ready Next.js (App Router, TypeScript) demo showcasing **TensorPass AI Connect** (`@tensorpass/aiconnect` and `@tensorpass/aiconnect-react`) connected to a local **Streamable HTTP MCP server** at `/api/mcp`.

Ask the embedded Release Desk assistant to inspect live production services, investigate an active SEV-1 incident, or trigger a rollback. Read-only tools execute automatically, while state-changing rollbacks pause for explicit user confirmation via AI Connect's **Approval Card** and update the **Live Service State** panel in real time.

## Architecture

```
Browser (app/ReleaseDesk.tsx)
 ├── AiConnectProvider + ConnectButton + AiChatInline (@tensorpass/aiconnect-react)
 ├── McpToolSource('/api/mcp') (@tensorpass/aiconnect)
 │    ├── approval={approvalPolicy}  ──► Auto-runs readOnlyHint: true tools;
 │    │                                   renders Approval Card for trigger_rollback
 │    └── guards={chatPolicy}        ──► Scope, input length, and denyPatterns
 └── Live Service State Panel        ──► Refreshes via /api/state on rollback

Next.js App Router Backend
 ├── POST /api/mcp                   ──► Stateless WebStandardStreamableHTTPServerTransport
 │    ├── list_services   (readOnlyHint: true)
 │    ├── inspect_release (readOnlyHint: true)
 │    ├── trigger_rollback (readOnlyHint: false, destructiveHint: true)
 │    └── checkToolResult(..., chatPolicy) + rate limit + 16 KB body cap
 ├── GET/POST /api/state             ──► Reads or resets the live Release Desk store
 ├── GET /.well-known/mcp/server-card.json  ──► MCP Server Card (SEP-2127)
 └── GET /.well-known/ai-catalog.json       ──► Domain AI Catalog (SEP-2127)
```

## MCP Tools (`/api/mcp`)

| Tool | Annotations | Behavior |
|---|---|---|
| `list_services` | `readOnlyHint: true` | Lists services with environment, versions, status, error rate, p95 latency, and incident count. Optional `status` and `environment` filters. Runs automatically without an approval card. |
| `inspect_release` | `readOnlyHint: true` | Returns full telemetry, recent commits, active incidents, and rollback target for a single `service`. Runs automatically without an approval card. |
| `trigger_rollback` | `readOnlyHint: false`, `destructiveHint: true` | Rolls a service back to its `previousVersion` (or a validated semver `targetVersion`), clears active incidents, and appends to the audit log. Triggers AI Connect's Approval Card before executing. |

## AI Connect Features Demonstrated

- **`McpToolSource`**: Connects the browser chat directly to the same-origin Streamable HTTP MCP server (`/api/mcp`) and refreshes the live state panel as soon as a rollback completes.
- **`approval` (`ApprovalPolicy` + `approvalDetails`)**: Configured with `mode: 'ask'` and an explicit rule for `trigger_rollback`. Read-only tools run immediately; state-changing rollbacks render a structured Approval Card showing the service, version transition, and reason.
- **`guards` (`GuardPolicy` + `checkToolResult`)**: Shared between the frontend chat (`guards={chatPolicy}`) and the MCP route (`checkToolResult(result, chatPolicy)`), enforcing scope, input length, and `denyPatterns`.
- **MCP Discovery (Server Card & AI Catalog)**: Publishes `/.well-known/mcp/server-card.json`, `/.well-known/ai-catalog.json`, and `<link rel="mcp" ... />` in `app/layout.tsx`.

## Local Setup

1. **Install dependencies:**

   ```bash
   npm install
   ```

2. **Configure your TensorPass site key:**

   Copy `.env.example` to `.env.local` and set your site key:

   ```bash
   cp .env.example .env.local
   ```

   ```env
   NEXT_PUBLIC_TENSORPASS_SITE_KEY=tpk_your_key_here
   ```

   > You can also run the demo without a site key using AI Wallet or Sign in with OpenRouter in the Connect modal.

3. **Start the development server:**

   ```bash
   npm run dev
   ```

   Open [http://localhost:3000](http://localhost:3000) and click any of the 3 starter prompts:
   - **Read-only**: Checks unhealthy services automatically.
   - **Multi-step**: Inspects `payments-api` telemetry and recent commits.
   - **Approval card**: Proposes rolling back `payments-api`, shows the Approval Card, and updates the Live Service State panel upon approval.

## Tests & Production Build

```bash
npm test
npm run build
```
