export type UserRole = 'admin' | 'member';
export type AppLanguage = 'fr' | 'ar' | 'en';

export type Profile = {
  id: string;
  family_id: string;
  role: UserRole;
  display_name: string;
  language: AppLanguage;
  large_text: boolean;
  high_contrast: boolean;
  voice_enabled: boolean;
  reminder_minutes_before?: number;
};

export type CareProfile = {
  id: string;
  family_id: string;
  display_name: string;
  label: string | null;
  color: string;
  linked_user_id: string | null;
};

export type MedicationForm = 'pill' | 'liquid' | 'drops' | 'injection' | 'other';

export type Medication = {
  id: string;
  family_id: string;
  care_profile_id: string;
  name: string;
  form: MedicationForm;
  dose_amount: string | null;
  instructions: string;
  stock_quantity: number | null;
  low_stock_threshold: number | null;
  expiry_date: string | null;
};

export type Schedule = {
  id: string;
  family_id: string;
  medication_id: string;
  time_local: string;
  recurrence: ScheduleRecurrence;
  weekdays: number[];
  day_of_month: number | null;
  timezone: string;
};

export type ScheduleRecurrence = 'daily' | 'weekly' | 'monthly';

export type MedicationWithSchedules = Medication & {
  schedules: Schedule[];
};

export type DoseStatus = 'taken' | 'skipped';

export type DoseLog = {
  id: string;
  schedule_id: string | null;
  family_id: string;
  care_profile_id: string | null;
  occurrence_date: string;
  time_local: string;
  status: DoseStatus;
  recorded_by: string | null;
  medicine_name: string;
  instructions: string;
  recorded_at: string;
};

export type Invite = {
  id: string;
  family_id: string;
  code: string;
  role: 'admin' | 'member';
  care_profile_id: string | null;
  created_by: string;
  expires_at: string;
  single_use: boolean;
  used_at: string | null;
  used_by: string | null;
  created_at: string;
};
