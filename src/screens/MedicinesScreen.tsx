import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { theme } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useAppTheme } from '../hooks/useAppTheme';
import { useTranslation } from '../i18n';
import { formatDateDDMMYYYY } from '../lib/dateUtils';
import { cancelScheduledRemindersForIds } from '../lib/medicationReminders';
import { rebuildAllReminders } from '../lib/scheduleReminders';
import { supabase } from '../lib/supabase';
import { RootStackParamList } from '../navigation/types';
import { MedicationWithSchedules } from '../types/database';

export default function MedicinesScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { profile } = useAuth();
  const { fontSizes, colors, cardStyle, buttonStyle, isHighContrast, isLarge } = useAppTheme();
  const { t, isRTL, formatSchedule } = useTranslation();
  const [medicines, setMedicines] = useState<MedicationWithSchedules[]>([]);
  const [careProfilesMap, setCareProfilesMap] = useState<Map<string, { name: string; color: string }>>(
    new Map(),
  );
  const [memberCareProfileId, setMemberCareProfileId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const hasLoadedRef = useRef(false);

  async function loadMedicines(silent = false) {
    if (!profile) {
      setMedicines([]);
      setIsLoading(false);
      return;
    }

    if (!silent) {
      setIsLoading(true);
    }
    setMessage('');

    const [medsResult, cpResult] = await Promise.all([
      supabase
        .from('medications')
        .select(
          'id, family_id, care_profile_id, name, form, dose_amount, instructions, stock_quantity, low_stock_threshold, expiry_date, schedules(id, family_id, medication_id, time_local, recurrence, weekdays, day_of_month, timezone)',
        )
        .eq('family_id', profile.family_id)
        .order('name'),
      supabase
        .from('care_profiles')
        .select('id, display_name, color, linked_user_id')
        .eq('family_id', profile.family_id),
    ]);

    setIsLoading(false);

    if (medsResult.error) {
      setMessage(medsResult.error.message);
      return;
    }

    const map = new Map<string, { name: string; color: string }>();
    let linkedCpId: string | null = null;
    if (cpResult.data) {
      for (const cp of cpResult.data) {
        map.set(cp.id, { name: cp.display_name, color: cp.color });
        if (cp.linked_user_id === profile.id) {
          linkedCpId = cp.id;
        }
      }
    }
    setCareProfilesMap(map);
    setMemberCareProfileId(linkedCpId);

    let fetchedMeds = (medsResult.data as MedicationWithSchedules[]) ?? [];
    if (profile.role === 'member') {
      fetchedMeds = linkedCpId
        ? fetchedMeds.filter((m) => m.care_profile_id === linkedCpId)
        : [];
    }
    setMedicines(fetchedMeds);
  }

  useFocusEffect(
    useCallback(() => {
      const isInitial = !hasLoadedRef.current;
      hasLoadedRef.current = true;
      loadMedicines(!isInitial);
    }, [profile?.family_id]),
  );

  async function handleDelete(med: MedicationWithSchedules) {
    Alert.alert(
      t.deleteMedicine,
      t.deleteMedicineConfirm(med.name),
      [
        { text: t.cancel, style: 'cancel' },
        {
          text: t.delete,
          style: 'destructive',
          onPress: async () => {
            try {
              await cancelScheduledRemindersForIds(med.schedules.map((s) => s.id));
            } catch {
            }

            const { error } = await supabase
              .from('medications')
              .delete()
              .eq('id', med.id)
              .eq('family_id', profile?.family_id ?? '');

            if (error) {
              setMessage(error.message);
              return;
            }

            // Rebuild all reminders after delete (Task 9c)
            if (profile) {
              rebuildAllReminders(profile, supabase).catch(() => {});
            }

            await loadMedicines();
          },
        },
      ],
    );
  }

  const filteredMedicines = medicines.filter((med) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const personName = (careProfilesMap.get(med.care_profile_id)?.name ?? '').toLowerCase();
    return (
      med.name.toLowerCase().includes(q) ||
      (med.instructions ?? '').toLowerCase().includes(q) ||
      (med.dose_amount ?? '').toLowerCase().includes(q) ||
      personName.includes(q)
    );
  });

  const canAddMedicine =
    profile?.role === 'admin' || (profile?.role === 'member' && Boolean(memberCareProfileId));

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Text style={[styles.message, { fontSize: fontSizes.body, color: colors.textMuted }, isRTL && styles.textRTL]}>
        {profile?.role === 'admin' ? t.medicinesSubtitle : t.medicinesSubtitleMember}
      </Text>

      <View
        style={[
          styles.searchContainer,
          { backgroundColor: colors.surface, borderColor: isHighContrast ? '#111827' : theme.colors.border },
          isRTL && styles.rowRTL,
        ]}
      >
        <Ionicons name="search-outline" size={18} color={colors.textMuted} />
        <TextInput
          style={[styles.searchInput, { fontSize: fontSizes.body, color: colors.text }, isRTL && styles.textRTL]}
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder={t.searchMedicinesPlaceholder}
          placeholderTextColor={colors.textMuted}
          returnKeyType="search"
        />
        {searchQuery ? (
          <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
            <Ionicons name="close-circle" size={18} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>

      {canAddMedicine ? (
        <Pressable
          style={[styles.button, buttonStyle, isRTL && styles.rowRTL]}
          onPress={() => navigation.navigate('AddMedicine')}
        >
          <Ionicons name="add" size={fontSizes.section} color={theme.colors.surface} />
          <Text style={[styles.buttonText, { fontSize: fontSizes.body }]}>{t.addMedicine}</Text>
        </Pressable>
      ) : null}

      {isLoading ? <ActivityIndicator style={styles.loader} color={theme.colors.primary} /> : null}
      {message ? <Text style={[styles.feedback, isRTL && styles.textRTL]}>{message}</Text> : null}

      <FlatList
        data={filteredMedicines}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          !isLoading ? (
            <View style={styles.emptyContainer}>
              <Ionicons name="medkit-outline" size={40} color={theme.colors.secondary} />
              <Text style={[styles.emptyTitle, { fontSize: fontSizes.section, color: colors.text }, isRTL && styles.textRTL]}>
                {medicines.length > 0 && searchQuery.trim() ? t.noSearchResults : t.noMedicinesSaved}
              </Text>
              {medicines.length === 0 ? (
                <Text style={[styles.emptyText, { fontSize: fontSizes.body, color: colors.textMuted }, isRTL && styles.textRTL]}>{t.noMedicinesSubtitle}</Text>
              ) : null}
            </View>
          ) : undefined
        }
        renderItem={({ item }) => {
          const personInfo = careProfilesMap.get(item.care_profile_id) ?? {
            name: t.removedPerson,
            color: theme.colors.textMuted,
          };
          const initial = personInfo.name.charAt(0).toUpperCase();
          const canManageItem =
            profile?.role === 'admin' ||
            (Boolean(memberCareProfileId) && item.care_profile_id === memberCareProfileId);

          return (
            <View style={[styles.card, cardStyle]}>
              <View style={[styles.cardHeader, isRTL && styles.rowRTL]}>
                <Text style={[styles.cardTitle, { fontSize: fontSizes.section, color: colors.text }, isRTL && styles.textRTL]}>{item.name}</Text>
                {canManageItem ? (
                  <View style={[styles.cardActions, isRTL && styles.rowRTL]}>
                    <Pressable
                      style={styles.iconBtn}
                      onPress={() => navigation.navigate('EditMedicine', { medicationId: item.id })}
                      hitSlop={8}
                    >
                      <Ionicons name="pencil-outline" size={20} color={theme.colors.primary} />
                    </Pressable>
                    <Pressable style={styles.iconBtn} onPress={() => handleDelete(item)} hitSlop={8}>
                      <Ionicons name="trash-outline" size={20} color={theme.colors.error} />
                    </Pressable>
                  </View>
                ) : null}
              </View>

              <View style={[styles.personRow, isRTL && styles.rowRTL]}>
                <View style={[styles.personAvatar, isLarge && { width: 26, height: 26, borderRadius: 13 }, { backgroundColor: personInfo.color }]}>
                  <Text style={[styles.personAvatarText, { fontSize: isLarge ? 13 : 11 }]}>{initial}</Text>
                </View>
                <Text style={[styles.personText, { fontSize: fontSizes.body, color: colors.text }, isRTL && styles.textRTL]}>{t.forPerson} {personInfo.name}</Text>
              </View>

              {item.instructions ? (
                <Text style={[styles.cardText, { fontSize: fontSizes.body, color: colors.textMuted }, isRTL && styles.textRTL]}>{item.instructions}</Text>
              ) : null}

              <View style={[styles.metaRow, isRTL && styles.rowRTL]}>
                {item.expiry_date ? (
                  <View style={[styles.metaBadge, isHighContrast && { borderColor: '#111827', borderWidth: 1.5 }, isRTL && styles.rowRTL]}>
                    <Ionicons name="calendar-outline" size={fontSizes.small} color={colors.textMuted} />
                    <Text style={[styles.expiryText, { fontSize: fontSizes.small, color: colors.textMuted }]}>{t.exp}: {formatDateDDMMYYYY(item.expiry_date)}</Text>
                  </View>
                ) : null}
              </View>

              <View style={[styles.schedulesContainer, isRTL && styles.rowRTL]}>
                {item.schedules.map((schedule) => (
                  <View key={schedule.id} style={[styles.scheduleBadge, isHighContrast && { borderColor: '#111827', borderWidth: 1.5 }, isRTL && styles.rowRTL]}>
                    <Ionicons name="time-outline" size={13} color={theme.colors.primary} />
                    <Text style={[styles.scheduleText, { fontSize: fontSizes.body }]}>
                      {schedule.time_local} ·{' '}
                      {formatSchedule(schedule.recurrence, schedule.weekdays, schedule.day_of_month)}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
    padding: theme.spacing.lg,
  },
  title: {
    fontSize: theme.typography.title,
    fontWeight: '800',
    color: theme.colors.text,
  },
  message: {
    marginTop: theme.spacing.xs,
    marginBottom: theme.spacing.sm,
    fontSize: theme.typography.body,
    color: theme.colors.textMuted,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: theme.radius.md,
    paddingHorizontal: theme.spacing.md,
    minHeight: 46,
    marginBottom: theme.spacing.md,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 8,
  },
  button: {
    minHeight: theme.touchTarget.minHeight,
    borderRadius: theme.radius.md,
    backgroundColor: theme.colors.primary,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginBottom: theme.spacing.md,
  },
  buttonText: {
    color: theme.colors.surface,
    fontSize: theme.typography.body,
    fontWeight: '700',
  },
  loader: {
    marginVertical: theme.spacing.md,
  },
  feedback: {
    marginBottom: theme.spacing.sm,
    fontSize: theme.typography.label,
    color: theme.colors.error,
  },
  list: {
    paddingBottom: theme.spacing.xl,
  },
  emptyContainer: {
    backgroundColor: theme.colors.surface,
    padding: theme.spacing.xl,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    alignItems: 'center',
    marginTop: theme.spacing.md,
    gap: theme.spacing.sm,
  },
  emptyTitle: {
    fontSize: theme.typography.section,
    fontWeight: '700',
    color: theme.colors.text,
  },
  emptyText: {
    fontSize: theme.typography.label,
    color: theme.colors.textMuted,
    textAlign: 'center',
  },
  card: {
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderRadius: theme.radius.md,
    padding: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardTitle: {
    flex: 1,
    fontSize: theme.typography.section,
    fontWeight: '700',
    color: theme.colors.text,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.sm,
  },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 6,
    marginBottom: 4,
  },
  personAvatar: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  personAvatarText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  personText: {
    fontSize: theme.typography.small,
    color: theme.colors.textMuted,
    fontWeight: '600',
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  cardText: {
    marginTop: theme.spacing.xs,
    fontSize: theme.typography.label,
    color: theme.colors.text,
  },
  metaRow: {
    flexDirection: 'row',
    marginTop: theme.spacing.sm,
  },
  metaBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  expiryText: {
    fontSize: theme.typography.small,
    color: theme.colors.textMuted,
  },
  schedulesContainer: {
    marginTop: theme.spacing.sm,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  scheduleBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.colors.background,
    paddingHorizontal: theme.spacing.sm,
    paddingVertical: 5,
    borderRadius: theme.radius.full,
    borderWidth: 1,
    borderColor: theme.colors.border,
    maxWidth: '100%',
    flexShrink: 1,
  },
  scheduleText: {
    fontSize: theme.typography.small,
    color: theme.colors.primary,
    fontWeight: '600',
    flexShrink: 1,
  },
  textRTL: {
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  rowRTL: {
    flexDirection: 'row-reverse',
  },
});
