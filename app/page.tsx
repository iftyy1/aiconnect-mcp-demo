import { getReleaseDeskState } from '../lib/releases.ts';
import { ReleaseDesk } from './ReleaseDesk.tsx';

export const dynamic = 'force-dynamic';

export default function HomePage() {
  const initialState = getReleaseDeskState();
  return <ReleaseDesk initialState={initialState} />;
}
