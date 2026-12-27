'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AiConnect, McpToolSource } from '@tensorpass/aiconnect';
import type { ToolCall, ToolSource } from '@tensorpass/aiconnect';
import {
  AiChatInline,
  AiConnectProvider,
  ConnectButton,
} from '@tensorpass/aiconnect-react';
import type { AiModuleHandle } from '@tensorpass/aiconnect-react';
import '@tensorpass/aiconnect-react/styles.css';
import {
  approvalPolicy,
  chatPolicy,
  STARTER_PROMPTS,
  TOOL_LABELS,
} from '../lib/chatPolicy.ts';
import type { ReleaseDeskState, ServiceRelease } from '../lib/releases.ts';

function createClient() {
  return new AiConnect({
    siteKey: process.env.NEXT_PUBLIC_TENSORPASS_SITE_KEY,
  });
}

function statusLabel(status: ServiceRelease['status']): string {
  switch (status) {
    case 'healthy':
      return 'Healthy';
    case 'degraded':
      return 'Degraded';
    case 'incident':
      return 'Incident';
    case 'rolled_back':
      return 'Rolled back';
  }
}

export function ReleaseDesk({ initialState }: { initialState: ReleaseDeskState }) {
  const [client] = useState(createClient);
  const [deskState, setDeskState] = useState<ReleaseDeskState>(initialState);
  const [lastMutatedService, setLastMutatedService] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const chatRef = useRef<AiModuleHandle>(null);

  const refreshState = useCallback(async (mutatedService?: string) => {
    try {
      const response = await fetch('/api/state', { cache: 'no-store' });
      if (!response.ok) {
        return;
      }
      const next = (await response.json()) as ReleaseDeskState;
      setDeskState(next);
      if (mutatedService) {
        setLastMutatedService(mutatedService);
      }
    } catch {
      // Ignore transient refresh failures in the background panel.
    }
  }, []);

  // Keep a lightweight sync on focus so external MCP clients also reflect in the panel.
  useEffect(() => {
    const onFocus = () => {
      void refreshState();
    };
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refreshState]);

  // Connect AI Connect directly to /api/mcp via McpToolSource and refresh the live state panel
  // immediately whenever a tool call finishes.
  const toolSource = useMemo<ToolSource>(() => {
    const mcp = new McpToolSource('/api/mcp', 'release-desk');
    return {
      listTools: (options) => mcp.listTools(options),
      callTool: async (name, args, options) => {
        const result = await mcp.callTool(name, args, options);
        if (name === 'trigger_rollback') {
          const service = typeof args.service === 'string' ? args.service : undefined;
          void refreshState(service);
        }
        return result;
      },
      resume: (name, callId, options) => mcp.resume(name, callId, options),
    };
  }, [refreshState]);

  const handleReset = useCallback(async () => {
    setResetting(true);
    try {
      const response = await fetch('/api/state', { method: 'POST' });
      if (response.ok) {
        const next = (await response.json()) as ReleaseDeskState;
        setDeskState(next);
        setLastMutatedService(null);
      }
    } finally {
      setResetting(false);
    }
  }, []);

  const renderApprovalDetails = useCallback(
    (call: ToolCall) => {
      if (call.name !== 'trigger_rollback') {
        return null;
      }
      const serviceName = String(call.arguments.service ?? '');
      const current = deskState.services.find(
        (svc) => svc.service.toLowerCase() === serviceName.toLowerCase(),
      );
      const targetVersion =
        typeof call.arguments.targetVersion === 'string' && call.arguments.targetVersion.trim()
          ? call.arguments.targetVersion.trim()
          : current?.previousVersion ?? 'previous version';
      const reason = String(call.arguments.reason ?? '');

      return (
        <dl className="aic-approval-fields">
          <div>
            <dt>Service</dt>
            <dd>{serviceName || 'Unknown'}</dd>
          </div>
          <div>
            <dt>Version change</dt>
            <dd>
              {current ? `${current.currentVersion} → ${targetVersion}` : targetVersion}
            </dd>
          </div>
          <div>
            <dt>Reason</dt>
            <dd>{reason}</dd>
          </div>
        </dl>
      );
    },
    [deskState.services],
  );

  return (
    <AiConnectProvider client={client} locale="en">
      <div className="shell">
        <header className="topbar">
          <div>
            <p className="eyebrow">TensorPass AI Connect · Streamable HTTP MCP</p>
            <h1>Release Desk</h1>
            <p className="subtitle">
              Inspect production releases automatically, and require an approval card before rolling back a service.
            </p>
          </div>
          <div className="topbar-actions">
            <div className="pill-row" aria-label="Active protections">
              <span className="pill">MCP: /api/mcp</span>
              <span className="pill">Approval: ask</span>
              <span className="pill">Guards: active</span>
            </div>
            <ConnectButton />
          </div>
        </header>

        <section className="starter-strip" aria-label="Starter prompts">
          {STARTER_PROMPTS.map((item) => (
            <button
              key={item.id}
              type="button"
              className="starter-card"
              onClick={() => chatRef.current?.ask(item.prompt)}
            >
              <span className={`starter-badge starter-badge-${item.id}`}>{item.badge}</span>
              <strong className="starter-label">{item.label}</strong>
              <span className="starter-text">{item.prompt}</span>
            </button>
          ))}
        </section>

        <main className="workspace">
          <section className="chat-column" aria-label="Release Desk AI chat">
            <AiChatInline
              ref={chatRef}
              tools={toolSource}
              system={chatPolicy.instructions}
              guards={chatPolicy}
              approval={approvalPolicy}
              approvalDetails={renderApprovalDetails}
              toolLabels={TOOL_LABELS}
              title="Release Desk Assistant"
              intro="Ask about live service releases or trigger an approved rollback"
              placeholder="Ask about services, incidents, or rollbacks..."
              credit
              className="desk-chat"
            />
          </section>

          <aside className="state-column" aria-label="Live service state">
            <div className="panel-header">
              <div>
                <h2>Live Service State</h2>
                <p className="panel-meta">
                  Updates in real time when an approved rollback runs on <code>/api/mcp</code>
                </p>
              </div>
              <button
                type="button"
                className="reset-button"
                onClick={handleReset}
                disabled={resetting}
              >
                {resetting ? 'Resetting…' : 'Reset state'}
              </button>
            </div>

            <ul className="service-list">
              {deskState.services.map((svc) => {
                const isUpdated = lastMutatedService === svc.service;
                return (
                  <li
                    key={svc.service}
                    className={`service-card${isUpdated ? ' service-card-updated' : ''}`}
                  >
                    <div className="service-top">
                      <div>
                        <strong className="service-name">{svc.service}</strong>
                        <span className="service-env">{svc.environment}</span>
                      </div>
                      <span className={`status-badge status-${svc.status}`}>
                        {statusLabel(svc.status)}
                      </span>
                    </div>

                    <div className="service-metrics">
                      <div>
                        <span className="metric-label">Current</span>
                        <code className="metric-value">{svc.currentVersion}</code>
                      </div>
                      <div>
                        <span className="metric-label">Previous</span>
                        <code className="metric-value">{svc.previousVersion}</code>
                      </div>
                      <div>
                        <span className="metric-label">Errors</span>
                        <span className="metric-value">{svc.errorRatePct.toFixed(2)}%</span>
                      </div>
                      <div>
                        <span className="metric-label">p95</span>
                        <span className="metric-value">{svc.p95LatencyMs} ms</span>
                      </div>
                    </div>

                    {svc.incidents.length > 0 ? (
                      <div className="incident-note">
                        <strong>{svc.incidents[0].id}</strong> ({svc.incidents[0].severity.toUpperCase()}):{' '}
                        {svc.incidents[0].summary}
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>

            <div className="audit-section">
              <h3>Rollback Audit Log</h3>
              {deskState.auditLog.length === 0 ? (
                <p className="empty-audit">
                  No rollbacks executed yet. Try the &ldquo;Roll back payments-api&rdquo; starter prompt and approve the
                  card to see live state change here.
                </p>
              ) : (
                <ul className="audit-list">
                  {deskState.auditLog.map((entry) => (
                    <li key={entry.id} className="audit-item">
                      <div className="audit-top">
                        <strong>
                          {entry.id} · {entry.service}
                        </strong>
                        <code>
                          {entry.fromVersion} → {entry.toVersion}
                        </code>
                      </div>
                      <p className="audit-reason">{entry.reason}</p>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>
        </main>
      </div>
    </AiConnectProvider>
  );
}
