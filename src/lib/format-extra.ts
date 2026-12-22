export {
  formatPeso,
  formatElapsed,
  relativeTime,
  formatDateTime,
  formatTimeOnly,
  formatDateOnly,
  formatPrettyDate,
  formatPrettyTime,
  formatClock,
  formatDuration,
  manilaToday,
  addDaysStr,
} from "./time";

import { formatClock } from "./time";

export function formatRelative(position: number, duration: number): string {
  return `${formatClock(position)} / ${formatClock(duration)}`;
}
