import { useMemo } from 'react';
import { JournalDayView } from './JournalDayView';
import { localDateKey } from '../utils/reflectionStatus';

export function TodayPage() {
  const today = useMemo(() => localDateKey(new Date()), []);
  return <JournalDayView date={today} loadingMessage="Loading today's entries..." />;
}
