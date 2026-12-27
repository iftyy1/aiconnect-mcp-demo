import { getReleaseDeskState, resetReleaseStore } from '../../../lib/releases.ts';

export const dynamic = 'force-dynamic';

export function GET(): Response {
  return Response.json(getReleaseDeskState(), {
    headers: { 'Cache-Control': 'no-store' },
  });
}

export function POST(): Response {
  return Response.json(resetReleaseStore(), {
    headers: { 'Cache-Control': 'no-store' },
  });
}
