/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

/**
 * Returns the current date in YYYY-MM-DD formatted according to Asia/Karachi timezone
 */
export function getTodayDateString(): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Karachi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return formatter.format(new Date());
  } catch {
    const d = new Date();
    return d.toISOString().split('T')[0];
  }
}

/**
 * Returns current month string in YYYY-MM
 */
export function getCurrentMonthString(): string {
  return getTodayDateString().substring(0, 7);
}

/**
 * Returns current time in HH:mm formatted for Asia/Karachi
 */
export function getCurrentTimeString(): string {
  try {
    const formatter = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Karachi',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    return formatter.format(new Date());
  } catch {
    const d = new Date();
    return d.toTimeString().substring(0, 5);
  }
}

/**
 * Formats a YYYY-MM-DD date into a readable string like "Mon, 08 Nov 2026"
 */
export function formatReadableDate(dateStr: string): string {
  if (!dateStr) return '';
  try {
    const [year, month, day] = dateStr.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
    return new Intl.DateTimeFormat('en-PK', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }).format(date);
  } catch {
    return dateStr;
  }
}

/**
 * Formats a YYYY-MM string into "November 2026"
 */
export function formatMonthName(monthStr: string): string {
  if (!monthStr) return '';
  try {
    const [year, month] = monthStr.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, 15));
    return new Intl.DateTimeFormat('en-PK', {
      month: 'long',
      year: 'numeric',
    }).format(date);
  } catch {
    return monthStr;
  }
}

/**
 * Formats 24h time "09:20" into "09:20 AM"
 */
export function format12HourTime(timeStr: string | null): string {
  if (!timeStr) return '--:--';
  const [hours, minutes] = timeStr.split(':').map(Number);
  if (isNaN(hours) || isNaN(minutes)) return timeStr;
  const period = hours >= 12 ? 'PM' : 'AM';
  const h12 = hours % 12 || 12;
  return `${String(h12).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${period}`;
}

/**
 * Returns all dates (YYYY-MM-DD) for a given month (YYYY-MM)
 */
export function getDatesForMonth(monthStr: string): string[] {
  const [year, month] = monthStr.split('-').map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  const dates: string[] = [];

  for (let day = 1; day <= daysInMonth; day++) {
    const dayPadded = String(day).padStart(2, '0');
    const monthPadded = String(month).padStart(2, '0');
    dates.push(`${year}-${monthPadded}-${dayPadded}`);
  }

  return dates;
}

/**
 * Checks whether a given date is Saturday or Sunday (Weekly Off in 5-day work week)
 */
export function isWeekendDay(dateStr: string): boolean {
  if (!dateStr) return false;
  const [year, month, day] = dateStr.split('-').map(Number);
  // UTC noon avoids local timezone day shifts
  const date = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
  const dayOfWeek = date.getUTCDay(); // 0 is Sunday, 6 is Saturday
  return dayOfWeek === 0 || dayOfWeek === 6;
}

/**
 * Returns full name of day (e.g. "Monday", "Saturday", "Sunday")
 */
export function getDayOfWeekName(dateStr: string): string {
  if (!dateStr) return '';
  try {
    const [year, month, day] = dateStr.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
    return new Intl.DateTimeFormat('en-PK', {
      weekday: 'long',
      timeZone: 'Asia/Karachi',
    }).format(date);
  } catch {
    return '';
  }
}

/**
 * Returns short day name (e.g. "Mon", "Sat", "Sun")
 */
export function getDayOfWeekShort(dateStr: string): string {
  if (!dateStr) return '';
  try {
    const [year, month, day] = dateStr.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day, 12, 0, 0));
    return new Intl.DateTimeFormat('en-PK', {
      weekday: 'short',
      timeZone: 'Asia/Karachi',
    }).format(date);
  } catch {
    return '';
  }
}

/**
 * Calculates total scheduled working days in a month (Monday to Friday, plus any special declared working weekends)
 */
export function getScheduledWorkingDaysInMonth(
  monthStr: string,
  specialWorkingDates?: Record<string, boolean>
): number {
  const dates = getDatesForMonth(monthStr);
  let workingDays = 0;

  dates.forEach((dateStr) => {
    const isWeekend = isWeekendDay(dateStr);
    const isSpecialWork = specialWorkingDates && specialWorkingDates[dateStr] === true;

    if (!isWeekend || isSpecialWork) {
      workingDays++;
    }
  });

  return workingDays;
}

