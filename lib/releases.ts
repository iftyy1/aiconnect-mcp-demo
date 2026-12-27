export const SERVICE_STATUSES = ['healthy', 'degraded', 'incident', 'rolled_back'] as const;
export type ServiceStatus = (typeof SERVICE_STATUSES)[number];

export const ENVIRONMENTS = ['production', 'staging'] as const;
export type Environment = (typeof ENVIRONMENTS)[number];

export interface Incident {
  id: string;
  severity: 'sev1' | 'sev2' | 'sev3';
  summary: string;
  startedAt: string;
}

export interface ServiceRelease {
  service: string;
  environment: Environment;
  currentVersion: string;
  previousVersion: string;
  status: ServiceStatus;
  errorRatePct: number;
  p95LatencyMs: number;
  deployedAt: string;
  deployedBy: string;
  recentCommits: string[];
  incidents: Incident[];
}

export interface ServiceSummary {
  service: string;
  environment: Environment;
  currentVersion: string;
  previousVersion: string;
  status: ServiceStatus;
  errorRatePct: number;
  p95LatencyMs: number;
  activeIncidents: number;
}

export interface AuditEntry {
  id: string;
  action: 'rollback';
  service: string;
  fromVersion: string;
  toVersion: string;
  reason: string;
  executedAt: string;
}

export interface ReleaseDeskState {
  services: ServiceRelease[];
  auditLog: AuditEntry[];
  updatedAt: string;
}

const INITIAL_SERVICES: readonly ServiceRelease[] = [
  {
    service: 'payments-api',
    environment: 'production',
    currentVersion: 'v2.14.0',
    previousVersion: 'v2.13.4',
    status: 'incident',
    errorRatePct: 4.8,
    p95LatencyMs: 840,
    deployedAt: '2026-12-27T07:45:00Z',
    deployedBy: 'release-bot',
    recentCommits: [
      'a81c2f0 Reduce DB pool max connections from 64 to 16',
      '5d92e11 Upgrade payment-provider SDK to v4.2.0',
      '1b04f9a Add idempotency key validation middleware',
    ],
    incidents: [
      {
        id: 'INC-4821',
        severity: 'sev1',
        summary: 'Checkout payment authorization 503 spike after v2.14.0 pool exhaustion',
        startedAt: '2026-12-27T07:52:00Z',
      },
    ],
  },
  {
    service: 'checkout-web',
    environment: 'production',
    currentVersion: 'v5.8.1',
    previousVersion: 'v5.8.0',
    status: 'degraded',
    errorRatePct: 1.9,
    p95LatencyMs: 510,
    deployedAt: '2026-12-27T06:20:00Z',
    deployedBy: 'ci-pipeline',
    recentCommits: [
      '9c40d21 Add express Apple Pay button on cart drawer',
      '3e77a14 Tighten payment confirmation timeout to 4s',
    ],
    incidents: [
      {
        id: 'INC-4822',
        severity: 'sev2',
        summary: 'Elevated checkout retry rate caused by upstream payments-api latency',
        startedAt: '2026-12-27T07:55:00Z',
      },
    ],
  },
  {
    service: 'auth-gateway',
    environment: 'production',
    currentVersion: 'v3.4.2',
    previousVersion: 'v3.4.1',
    status: 'healthy',
    errorRatePct: 0.04,
    p95LatencyMs: 42,
    deployedAt: '2026-12-26T18:10:00Z',
    deployedBy: 'release-bot',
    recentCommits: [
      'f102b8e Rotate JWKS cache TTL to 15 minutes',
    ],
    incidents: [],
  },
  {
    service: 'search-indexer',
    environment: 'production',
    currentVersion: 'v1.19.0',
    previousVersion: 'v1.18.5',
    status: 'healthy',
    errorRatePct: 0.11,
    p95LatencyMs: 135,
    deployedAt: '2026-12-26T14:30:00Z',
    deployedBy: 'ci-pipeline',
    recentCommits: [
      'c771d02 Stream incremental catalog updates in 500-item batches',
    ],
    incidents: [],
  },
  {
    service: 'notification-worker',
    environment: 'staging',
    currentVersion: 'v2.3.0-rc2',
    previousVersion: 'v2.2.9',
    status: 'healthy',
    errorRatePct: 0.02,
    p95LatencyMs: 68,
    deployedAt: '2026-12-27T05:00:00Z',
    deployedBy: 'staging-bot',
    recentCommits: [
      '4a29e33 Support batch webhook delivery retries with jitter',
    ],
    incidents: [],
  },
];

function cloneInitialState(): ReleaseDeskState {
  return {
    services: INITIAL_SERVICES.map((svc) => ({
      ...svc,
      recentCommits: [...svc.recentCommits],
      incidents: svc.incidents.map((inc) => ({ ...inc })),
    })),
    auditLog: [],
    updatedAt: new Date().toISOString(),
  };
}

// Keep the demo store on globalThis so separate Next.js route bundles in dev mode share live state.
const STORE_KEY = Symbol.for('aiconnect-mcp-demo.releaseStore');
type GlobalWithStore = typeof globalThis & { [STORE_KEY]?: ReleaseDeskState };

function store(): ReleaseDeskState {
  const g = globalThis as GlobalWithStore;
  g[STORE_KEY] ??= cloneInitialState();
  return g[STORE_KEY];
}

export function getReleaseDeskState(): ReleaseDeskState {
  const current = store();
  return {
    services: current.services.map((svc) => ({
      ...svc,
      recentCommits: [...svc.recentCommits],
      incidents: svc.incidents.map((inc) => ({ ...inc })),
    })),
    auditLog: current.auditLog.map((entry) => ({ ...entry })),
    updatedAt: current.updatedAt,
  };
}

export function resetReleaseStore(): ReleaseDeskState {
  const g = globalThis as GlobalWithStore;
  g[STORE_KEY] = cloneInitialState();
  return getReleaseDeskState();
}

export function listServices(filter: { status?: ServiceStatus; environment?: Environment } = {}): ServiceSummary[] {
  return store().services
    .filter((svc) => (filter.status ? svc.status === filter.status : true))
    .filter((svc) => (filter.environment ? svc.environment === filter.environment : true))
    .map((svc) => ({
      service: svc.service,
      environment: svc.environment,
      currentVersion: svc.currentVersion,
      previousVersion: svc.previousVersion,
      status: svc.status,
      errorRatePct: svc.errorRatePct,
      p95LatencyMs: svc.p95LatencyMs,
      activeIncidents: svc.incidents.length,
    }));
}

export function inspectRelease(serviceName: string): ServiceRelease | null {
  const normalized = serviceName.trim().toLowerCase();
  const found = store().services.find((svc) => svc.service.toLowerCase() === normalized);
  if (!found) {
    return null;
  }
  return {
    ...found,
    recentCommits: [...found.recentCommits],
    incidents: found.incidents.map((inc) => ({ ...inc })),
  };
}

export type RollbackOutcome =
  | { ok: true; rollback: AuditEntry; service: ServiceRelease }
  | { ok: false; error: string };

export function triggerRollback(input: {
  service: string;
  targetVersion?: string;
  reason: string;
}): RollbackOutcome {
  const current = store();
  const normalized = input.service.trim().toLowerCase();
  const target = current.services.find((svc) => svc.service.toLowerCase() === normalized);
  if (!target) {
    const known = current.services.map((svc) => svc.service).join(', ');
    return { ok: false, error: `Unknown service "${input.service}". Available services: ${known}.` };
  }

  const reason = input.reason.trim();
  if (reason.length < 5) {
    return { ok: false, error: 'A rollback reason of at least 5 characters is required.' };
  }

  const nextVersion = input.targetVersion?.trim() || target.previousVersion;
  if (nextVersion === target.currentVersion) {
    return { ok: false, error: `Service "${target.service}" is already running ${nextVersion}.` };
  }

  const fromVersion = target.currentVersion;
  const now = new Date().toISOString();

  target.previousVersion = fromVersion;
  target.currentVersion = nextVersion;
  target.status = 'rolled_back';
  target.errorRatePct = 0.08;
  target.p95LatencyMs = 95;
  target.deployedAt = now;
  target.deployedBy = 'ai-connect-approved';
  target.incidents = [];

  const rollback: AuditEntry = {
    id: `RB-${String(current.auditLog.length + 1).padStart(3, '0')}`,
    action: 'rollback',
    service: target.service,
    fromVersion,
    toVersion: nextVersion,
    reason,
    executedAt: now,
  };

  current.auditLog.unshift(rollback);
  current.updatedAt = now;

  return {
    ok: true,
    rollback: { ...rollback },
    service: {
      ...target,
      recentCommits: [...target.recentCommits],
      incidents: [],
    },
  };
}
