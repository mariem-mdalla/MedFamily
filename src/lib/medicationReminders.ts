import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';
import { AppLanguage } from '../types/database';

export type ReminderSchedule = {
  medicationName: string;
  doseAmount: string | null;
  instructions: string;
  timeLocal: string;
  recurrence: 'daily' | 'weekly' | 'monthly';
  weekdays: number[];
  dayOfMonth: number | null;
  language: AppLanguage;
  scheduleId: string;
  minutesBefore?: number;
  skipToday?: boolean;
  /** Optional: passed to notification data so ReminderScreen can show the person */
  careProfileId?: string;
  careProfileName?: string;
  careProfileColor?: string;
};

export const NOTIFICATION_CHANNEL_ID = 'medication-reminders';

export async function setupNotificationChannel(): Promise<void> {
  if (Platform.OS === 'android') {
    try {
      await Notifications.setNotificationChannelAsync(NOTIFICATION_CHANNEL_ID, {
        name: 'Medication Reminders',
        importance: AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        enableVibrate: true,
      });
    } catch (e) {
      console.warn('Failed to setup notification channel:', e);
    }
  }
}

export async function cancelScheduledRemindersForIds(scheduleIds: string[]): Promise<void> {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();

  const toCancel = scheduled.filter((n) => {
    const id = n.content.data?.scheduleId as string | undefined;
    return id !== undefined && scheduleIds.includes(id);
  });

  await Promise.all(toCancel.map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
}

export async function cancelFollowUpRemindersForSchedule(
  scheduleId: string,
  occurrenceDate?: string,
): Promise<void> {
  try {
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    const toCancel = scheduled.filter((n) => {
      const data = n.content.data as Record<string, unknown> | undefined;
      if (!data || data.scheduleId !== scheduleId || data.isFollowUp !== true) {
        return false;
      }
      if (occurrenceDate && data.occurrenceDate && data.occurrenceDate !== occurrenceDate) {
        return false;
      }
      return true;
    });

    await Promise.all(toCancel.map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)));
  } catch {
    // non-blocking
  }
}

function formatDateYYYYMMDD(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function isDateMatchingSchedule(
  date: Date,
  recurrence: 'daily' | 'weekly' | 'monthly',
  weekdays: number[],
  dayOfMonth: number | null,
): boolean {
  if (recurrence === 'daily') {
    return true;
  }
  if (recurrence === 'monthly') {
    return dayOfMonth !== null && date.getDate() === dayOfMonth;
  }
  const jsDay = date.getDay();
  const isoWeekday = jsDay === 0 ? 7 : jsDay;
  return Array.isArray(weekdays) && weekdays.includes(isoWeekday);
}

function buildReminderContent(
  schedule: ReminderSchedule,
  isFollowUp: boolean,
): Notifications.NotificationContentInput {
  const doseHint = schedule.doseAmount ? ` (${schedule.doseAmount})` : '';
  let title: string;
  let base: string;

  if (isFollowUp) {
    if (schedule.language === 'ar') {
      title = 'جرعة لم تُسجَّل بعد';
      base = `تذكير متابعة: حان وقت تناول ${schedule.medicationName}${doseHint} (${schedule.timeLocal}).`;
    } else if (schedule.language === 'en') {
      title = 'Still pending: dose reminder';
      base = `Follow-up reminder: it is time to take ${schedule.medicationName}${doseHint} (${schedule.timeLocal}).`;
    } else {
      title = 'Dose toujours en attente';
      base = `Rappel de suivi : il est temps de prendre ${schedule.medicationName}${doseHint} (${schedule.timeLocal}).`;
    }
  } else {
    if (schedule.language === 'ar') {
      title = 'تذكير بالدواء';
      base = `حان وقت تناول ${schedule.medicationName}${doseHint}.`;
    } else if (schedule.language === 'en') {
      title = 'Medication Reminder';
      base = `It is time to take ${schedule.medicationName}${doseHint}.`;
    } else {
      title = 'Rappel de médicament';
      base = `Il est temps de prendre ${schedule.medicationName}${doseHint}.`;
    }
  }

  const body = schedule.instructions ? `${base} ${schedule.instructions}` : base;

  return {
    title,
    body,
    sound: 'default' as const,
    data: {
      scheduleId: schedule.scheduleId,
      medicationName: schedule.medicationName,
      language: schedule.language,
      careProfileId: schedule.careProfileId ?? '',
      careProfileName: schedule.careProfileName ?? '',
      careProfileColor: schedule.careProfileColor ?? '',
      timeLocal: schedule.timeLocal,
      isFollowUp,
    },
  };
}

export async function scheduleMedicationReminder(schedule: ReminderSchedule): Promise<boolean> {
  await setupNotificationChannel();

  let permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) {
    permission = await Notifications.requestPermissionsAsync();
  }

  if (!permission.granted) {
    return false;
  }

  const [doseHour, doseMinute] = schedule.timeLocal.split(':').map(Number);
  const minutesBefore = Math.max(0, Math.min(120, Math.round(schedule.minutesBefore ?? 0)));

  const mainContent = buildReminderContent(schedule, false);
  const followUpContent = buildReminderContent(schedule, true);

  const now = new Date();

  // ─────────────────────────────────────────────────────────────────
  // Strategy: DATE-only triggers for the next 7 days of occurrences.
  // No repeating DAILY/WEEKLY/MONTHLY trigger is scheduled.
  // rebuildAllReminders() is called on every app open, so the 7-day
  // window is always replenished — this avoids double-firing.
  // ─────────────────────────────────────────────────────────────────
  let scheduledMain = 0;
  let scheduledFollowUps = 0;
  const LOOK_AHEAD_DAYS = 7;

  for (let dayOffset = 0; dayOffset <= LOOK_AHEAD_DAYS + 1; dayOffset++) {
    if (dayOffset === 0 && schedule.skipToday) continue;

    const candidateDose = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + dayOffset,
      doseHour,
      doseMinute,
      0,
      0,
    );

    if (
      !isDateMatchingSchedule(
        candidateDose,
        schedule.recurrence,
        schedule.weekdays,
        schedule.dayOfMonth,
      )
    ) {
      continue;
    }

    // The notification fires `minutesBefore` minutes before the dose time.
    // If minutesBefore = 0 it fires exactly at dose time.
    const fireDate = new Date(candidateDose.getTime() - minutesBefore * 60 * 1000);
    const followUpDate = new Date(candidateDose.getTime() + 10 * 60 * 1000);
    const occurrenceDate = formatDateYYYYMMDD(candidateDose);

    // Schedule main reminder only if the fire time is still in the future
    if (fireDate.getTime() > now.getTime()) {
      try {
        await Notifications.scheduleNotificationAsync({
          content: mainContent,
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: fireDate,
            channelId: NOTIFICATION_CHANNEL_ID,
          },
        });
        scheduledMain++;
      } catch {
        // non-blocking
      }
    } else if (
      dayOffset === 0 &&
      candidateDose.getTime() > now.getTime()
    ) {
      // advance time passed but dose time hasn't — fire at dose time
      try {
        await Notifications.scheduleNotificationAsync({
          content: mainContent,
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: candidateDose,
            channelId: NOTIFICATION_CHANNEL_ID,
          },
        });
        scheduledMain++;
      } catch {
        // non-blocking
      }
    }

    // Follow-up reminder 10 min after dose time (only for the next 2 occurrences)
    if (scheduledFollowUps < 2 && followUpDate.getTime() > now.getTime()) {
      try {
        await Notifications.scheduleNotificationAsync({
          content: {
            ...followUpContent,
            data: {
              ...(followUpContent.data as Record<string, unknown>),
              occurrenceDate,
            },
          },
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.DATE,
            date: followUpDate,
            channelId: NOTIFICATION_CHANNEL_ID,
          },
        });
        scheduledFollowUps++;
      } catch {
        // non-blocking
      }
    }

    // Stop once we've covered enough upcoming occurrences
    if (scheduledMain >= LOOK_AHEAD_DAYS) break;
  }

  return true;
}

export async function scheduleTestReminder(language: AppLanguage, seconds = 5): Promise<boolean> {
  await setupNotificationChannel();

  let permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) {
    permission = await Notifications.requestPermissionsAsync();
  }

  if (!permission.granted) {
    return false;
  }

  const isAr = language === 'ar';
  const isEn = language === 'en';
  const medicineName = isAr ? 'باراسيتامول' : isEn ? 'Paracetamol' : 'Paracétamol';
  const title = isAr
    ? 'تذكير بالدواء (اختبار)'
    : isEn
      ? 'Medication Reminder (Test)'
      : 'Rappel de médicament (Test)';
  const body = isAr
    ? `حان وقت تناول ${medicineName}. خذ حبة واحدة بعد الأكل.`
    : isEn
      ? `It is time to take ${medicineName}. Take 1 tablet after a meal.`
      : `Il est temps de prendre ${medicineName}. Prendre 1 comprimé après le repas.`;

  const now = new Date();
  const timeLocal = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const careProfileName = isAr ? 'أنا' : isEn ? 'Me' : 'Moi';

  await Notifications.scheduleNotificationAsync({
    content: {
      title,
      body,
      sound: 'default',
      data: {
        scheduleId: 'test',
        medicationName: medicineName,
        language,
        careProfileName,
        careProfileColor: '#1d4e89',
        timeLocal,
        isTest: true,
      },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds,
      channelId: NOTIFICATION_CHANNEL_ID,
    },
  });

  return true;
}
