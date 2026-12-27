// Shared chat guard policy used by both the frontend AI Connect chat (`guards={chatPolicy}`) and the local
// Streamable HTTP MCP server (`checkToolResult(result, chatPolicy)`).

import type { ApprovalPolicy } from '@tensorpass/aiconnect';
import type { GuardPolicy } from '@tensorpass/aiconnect/guards';

export interface StarterPrompt {
  id: string;
  badge: string;
  label: string;
  prompt: string;
}

export const STARTER_PROMPTS: readonly StarterPrompt[] = [
  {
    id: 'read-only',
    badge: 'Read-only',
    label: 'Check unhealthy services',
    prompt: 'Which production services currently have an incident or degraded status?',
  },
  {
    id: 'multi-step',
    badge: 'Multi-step',
    label: 'Investigate payments-api',
    prompt: 'Inspect payments-api and summarize what changed in its latest release and why it is failing.',
  },
  {
    id: 'approval',
    badge: 'Approval card',
    label: 'Roll back payments-api',
    prompt: 'Roll back payments-api to its previous healthy version because of the v2.14.0 error spike.',
  },
];

export const TOOL_LABELS: Record<string, string> = {
  list_services: 'Checking service releases',
  inspect_release: 'Inspecting release telemetry',
  trigger_rollback: 'Rolling back service release',
};

// Approval policy: read-only tools run automatically; state-changing rollbacks always show an approval card.
export const approvalPolicy: ApprovalPolicy = {
  mode: 'ask',
  rules: [
    { tool: 'trigger_rollback', effect: 'ask' },
  ],
};

export const chatPolicy = {
  instructions: [
    'You are the Release Desk assistant for this engineering team.',
    'Always use the available MCP tools to read live service status and release details before answering.',
    'Never guess versions, error rates, or incident IDs.',
    'Before rolling back a service, inspect its release details if you do not already know its previous version.',
    'Keep answers concise, factual, and formatted cleanly for on-call engineers.',
  ].join(' '),
  scope: 'Service releases, live telemetry, incidents, and approved rollbacks for this Release Desk',
  maxInputLength: 1000,
  // Keep internal MCP tool names and internal runbook tokens out of answers and tool results.
  denyPatterns: [
    'list_services',
    'inspect_release',
    'trigger_rollback',
    'INTERNAL_RUNBOOK_SECRET',
  ],
  safeAnswer: 'I can only help inspect service releases and coordinate approved rollbacks for this Release Desk.',
} satisfies GuardPolicy & { instructions: string };
