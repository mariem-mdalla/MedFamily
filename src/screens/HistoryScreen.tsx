import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { theme } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { useAppTheme } from '../hooks/useAppTheme';
import { useTranslation } from '../i18n';
import { formatDateDDMMYYYY, formatTimeHHMM } from '../lib/dateUtils';
import { exportDoseReportPdf } from '../lib/pdfReport';
import { supabase } from '../lib/supabase';
import { CareProfile, DoseLog } from '../types/database';

type StatusFilter = 'all' | 'taken' | 'skipped';

export default function HistoryScreen() {
  const { profile } = useAuth();
  const { fontSizes, colors, cardStyle, isHighContrast, isLarge } = useAppTheme();
  const { t, isRTL, lang } = useTranslation();
  const [logs, setLogs] = useState<DoseLog[]>([]);
  const [careProfiles, setCareProfiles] = useState<CareProfile[]>([]);
  const [profilesMap, setProfilesMap] = useState<Map<string, { name: string; color: string }>>(
    new Map(),
  );

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [personFilter, setPersonFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isExporting, setIsExporting] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState('');
  const hasLoadedRef = useRef(false);

  async function loadHistory(silent = false) {
    if (!profile) {
      setLogs([]);
      setIsLoading(false);
      return;
    }

    if (!silent) {
      setIsLoading(true);
    }
    setErrorMessage('');

    const [logsResult, cpResult] = await Promise.all([
      supabase
        .from('dose_logs')
        .select(
          'id, schedule_id, family_id, care_profile_id, occurrence_date, time_local, status, recorded_by, medicine_name, instructions, recorded_at',
        )
        .eq('family_id', profile.family_id)
        .order('occurrence_date', { ascending: false })
        .order('time_local', { ascending: false })
        .order('recorded_at', { ascending: false }),
      supabase
        .from('care_profiles')
        .select('id, family_id, display_name, label, color, linked_user_id')
        .eq('family_id', profile.family_id)
        .order('display_name'),
    ]);

    setIsLoading(false);

    if (logsResult.error) {
      setErrorMessage(logsResult.error.message);
      return;
    }

    const fetchedProfiles = (cpResult.data as CareProfile[]) ?? [];
    setCareProfiles(fetchedProfiles);

    const map = new Map<string, { name: string; color: string }>();
    let memberProfileId: string | null = null;
    for (const cp of fetchedProfiles) {
      map.set(cp.id, { name: cp.display_name, color: cp.color });
      if (cp.linked_user_id === profile.id) {
        memberProfileId = cp.id;
      }
    }
    setProfilesMap(map);

    let fetchedLogs = (logsResult.data as DoseLog[]) ?? [];
    if (profile.role === 'member') {
      fetchedLogs = memberProfileId
        ? fetchedLogs.filter((l) => l.care_profile_id === memberProfileId)
        : [];
    }

    setLogs(fetchedLogs);
  }

  useFocusEffect(
    useCallback(() => {
      const isInitial = !hasLoadedRef.current;
      hasLoadedRef.current = true;
      loadHistory(!isInitial);
    }, [profile?.family_id]),
  );

  const filteredLogs = logs.filter((log) => {
    if (statusFilter !== 'all' && log.status !== statusFilter) {
      return false;
    }
    if (personFilter !== 'all' && log.care_profile_id !== personFilter) {
      return false;
    }
    const q = searchQuery.trim().toLowerCase();
    if (q) {
      const personName = log.care_profile_id
        ? (profilesMap.get(log.care_profile_id)?.name ?? '').toLowerCase()
        : '';
      const medMatch = log.medicine_name.toLowerCase().includes(q);
      const instrMatch = (log.instructions ?? '').toLowerCase().includes(q);
      const personMatch = personName.includes(q);
      if (!medMatch && !instrMatch && !personMatch) {
        return false;
      }
    }
    return true;
  });

  async function handleExportPdf() {
    if (filteredLogs.length === 0) {
      Alert.alert(t.exportPdfReport, t.pdfNoDataToExport);
      return;
    }
    setIsExporting(true);
    try {
      await exportDoseReportPdf({
        logs: filteredLogs,
        profilesMap,
        householdName: profile?.display_name,
        isRTL,
        lang,
        t,
      });
    } catch (err) {
      console.error('PDF export error:', err);
      const detail =
        __DEV__ && err instanceof Error
          ? `\n\n${err.message}`
          : __DEV__ && err
            ? `\n\n${String(err)}`
            : '';
      Alert.alert(t.exportPdfReport, `${t.pdfExportError}${detail}`);
    } finally {
      setIsExporting(false);
    }
  }

  const isAdmin = profile?.role === 'admin';

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Text style={[styles.subtitle, { fontSize: fontSizes.body, color: colors.textMuted }, isRTL && styles.textRTL]}>
        {isAdmin ? t.historySubtitleAdmin : t.historySubtitleMember}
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
          placeholder={t.searchHistoryPlaceholder}
          placeholderTextColor={colors.textMuted}
          returnKeyType="search"
        />
        {searchQuery ? (
          <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
            <Ionicons name="close-circle" size={18} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>

      <Pressable
        style={[
          styles.exportBtn,
          isHighContrast && { borderColor: '#111827', borderWidth: 2 },
          isExporting && { opacity: 0.6 },
          isRTL && styles.rowRTL,
        ]}
        onPress={handleExportPdf}
        disabled={isExporting}
      >
        <Ionicons name="document-text-outline" size={fontSizes.body} color={theme.colors.primary} />
        <Text style={[styles.exportBtnText, { fontSize: fontSizes.label }]}>
          {isExporting ? t.exportingPdf : t.exportPdfReport}
        </Text>
      </Pressable>

      <View style={styles.filterSection}>
        <View style={[styles.statusChipsRow, isRTL && styles.rowRTL]}>
          {(
            [
              { id: 'all', label: t.allDoses },
              { id: 'taken', label: t.taken },
              { id: 'skipped', label: t.skip },
            ] as const
          ).map((chip) => {
            const isSelected = statusFilter === chip.id;
            return (
              <Pressable
                key={chip.id}
                style={[
                  styles.statusChip,
                  isSelected ? styles.statusChipSelected : null,
                  isHighContrast && !isSelected ? { borderColor: '#111827', borderWidth: 1.5 } : null,
                ]}
                onPress={() => setStatusFilter(chip.id)}
              >
                <Text style={[styles.statusChipText, { fontSize: fontSizes.label }, isSelected ? styles.statusChipTextSelected : null]}>
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {isAdmin && careProfiles.length > 1 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={[styles.personChipsRow, isRTL && styles.rowRTL]}
          >
            <Pressable
              style={[styles.personFilterChip, personFilter === 'all' ? styles.personFilterChipSelected : null, isRTL && styles.rowRTL]}
              onPress={() => setPersonFilter('all')}
            >
              <Text
                style={[
                  styles.personFilterChipText,
                  personFilter === 'all' ? styles.personFilterChipTextSelected : null,
                ]}
              >
                {t.allPeople}
              </Text>
            </Pressable>
            {careProfiles.map((cp) => {
              const isSelected = personFilter === cp.id;
              const initial = cp.display_name.charAt(0).toUpperCase();
              return (
                <Pressable
                  key={cp.id}
                  style={[styles.personFilterChip, isSelected ? styles.personFilterChipSelected : null, isRTL && styles.rowRTL]}
                  onPress={() => setPersonFilter(cp.id)}
                >
                  <View style={[styles.miniAvatar, { backgroundColor: cp.color }]}>
                    <Text style={styles.miniAvatarText}>{initial}</Text>
                  </View>
                  <Text
                    style={[
                      styles.personFilterChipText,
                      isSelected ? styles.personFilterChipTextSelected : null,
                    ]}
                  >
                    {cp.display_name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}
      </View>

      {isLoading ? <ActivityIndicator style={styles.loader} color={theme.colors.primary} /> : null}

      {errorMessage ? <Text style={[styles.errorText, isRTL && styles.textRTL]}>{errorMessage}</Text> : null}

      <FlatList
        data={filteredLogs}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          !isLoading ? (
            <View style={styles.emptyContainer}>
              <Ionicons name="time-outline" size={44} color={theme.colors.secondary} />
              <Text style={[styles.emptyTitle, isRTL && styles.textRTL]}>{t.noRecordedDoses}</Text>
              <Text style={[styles.emptyText, isRTL && styles.textRTL]}>
                {t.noRecordedDosesSubtitle}
              </Text>
            </View>
          ) : undefined
        }
        renderItem={({ item }) => {
          const personInfo = item.care_profile_id
            ? profilesMap.get(item.care_profile_id) ?? {
                name: t.removedPerson,
                color: theme.colors.textMuted,
              }
            : { name: t.removedPerson, color: theme.colors.textMuted };

          const initial = personInfo.name.charAt(0).toUpperCase();
          const isTaken = item.status === 'taken';

          const formattedTime = item.recorded_at
            ? formatTimeHHMM(item.recorded_at)
            : null;

          return (
            <View style={[styles.card, cardStyle]}>
              <View style={[styles.cardTopRow, isRTL && styles.rowRTL]}>
                <View style={[styles.dateBadge, isHighContrast && { borderColor: '#111827', borderWidth: 1.5 }, isRTL && styles.rowRTL]}>
                  <Ionicons name="calendar-outline" size={fontSizes.small} color={colors.textMuted} />
                  <Text style={[styles.dateBadgeText, { fontSize: fontSizes.small, color: colors.textMuted }]}>{formatDateDDMMYYYY(item.occurrence_date)}</Text>
                  <Text style={styles.timeBullet}>·</Text>
                  <Text style={[styles.dateBadgeText, { fontSize: fontSizes.small, color: colors.textMuted }]}>{formatTimeHHMM(item.time_local)}</Text>
                </View>

                <View
                  style={[
                    styles.statusBadge,
                    isTaken ? styles.statusBadgeTaken : styles.statusBadgeSkipped,
                    isRTL && styles.rowRTL,
                  ]}
                >
                  <Ionicons
                    name={isTaken ? 'checkmark-circle' : 'play-skip-forward-circle'}
                    size={fontSizes.label}
                    color={isTaken ? theme.colors.status.taken : theme.colors.status.skipped}
                  />
                  <Text
                    style={[
                      styles.statusBadgeText,
                      { fontSize: fontSizes.small, color: isTaken ? theme.colors.status.taken : theme.colors.status.skipped },
                    ]}
                  >
                    {isTaken ? t.taken : t.skipped}
                  </Text>
                </View>
              </View>

              <Text style={[styles.medicineTitle, { fontSize: fontSizes.section, color: colors.text }, isRTL && styles.textRTL]}>{item.medicine_name}</Text>

              <View style={[styles.personRow, isRTL && styles.rowRTL]}>
                <View style={[styles.avatar, isLarge && { width: 26, height: 26, borderRadius: 13 }, { backgroundColor: personInfo.color }]}>
                  <Text style={[styles.avatarText, { fontSize: isLarge ? 13 : 11 }]}>{initial}</Text>
                </View>
                <Text style={[styles.personText, { fontSize: fontSizes.body, color: colors.text }, isRTL && styles.textRTL]}>{t.forPerson} {personInfo.name}</Text>
              </View>

              {item.instructions ? (
                <View style={[styles.instructionsBox, isHighContrast && { borderColor: '#111827', borderWidth: 1.5 }, isRTL && styles.rowRTL]}>
                  <Ionicons name="document-text-outline" size={fontSizes.small} color={colors.textMuted} />
                  <Text style={[styles.instructionsText, { fontSize: fontSizes.body, color: colors.textMuted }, isRTL && styles.textRTL]}>{item.instructions}</Text>
                </View>
              ) : null}

              {formattedTime ? (
                <Text style={[styles.recordedAtText, { fontSize: fontSizes.small, color: colors.textMuted }, isRTL && styles.textRTL]}>
                  {t.recordedAt}: {formattedTime}
                </Text>
              ) : null}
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
  subtitle: {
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
    marginBottom: theme.spacing.sm,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 8,
  },
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#EDF5F2',
    borderWidth: 1,
    borderColor: theme.colors.primary,
    borderRadius: theme.radius.md,
    paddingVertical: 10,
    paddingHorizontal: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  exportBtnText: {
    color: theme.colors.primary,
    fontWeight: '700',
  },
  filterSection: {
    marginBottom: theme.spacing.md,
    gap: theme.spacing.sm,
  },
  statusChipsRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
  },
  statusChip: {
    flex: 1,
    minHeight: 44,
    borderRadius: theme.radius.sm,
    backgroundColor: theme.colors.surface,
    borderWidth: 1.5,
    borderColor: theme.colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusChipSelected: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  statusChipText: {
    fontSize: theme.typography.label,
    fontWeight: '700',
    color: theme.colors.text,
  },
  statusChipTextSelected: {
    color: theme.colors.surface,
  },
  personChipsRow: {
    flexDirection: 'row',
    gap: theme.spacing.sm,
    paddingVertical: 2,
  },
  personFilterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: theme.radius.full,
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
  },
  personFilterChipSelected: {
    borderColor: theme.colors.primary,
    backgroundColor: '#EDF5F2',
  },
  personFilterChipText: {
    fontSize: theme.typography.small,
    fontWeight: '700',
    color: theme.colors.text,
  },
  personFilterChipTextSelected: {
    color: theme.colors.primary,
  },
  miniAvatar: {
    width: 16,
    height: 16,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniAvatarText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  loader: {
    marginVertical: theme.spacing.md,
  },
  errorText: {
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
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: theme.spacing.xs,
  },
  dateBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.colors.background,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: theme.radius.sm,
  },
  dateBadgeText: {
    fontSize: theme.typography.small,
    color: theme.colors.textMuted,
    fontWeight: '600',
  },
  timeBullet: {
    color: theme.colors.textMuted,
    fontWeight: '800',
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: theme.radius.full,
    borderWidth: 1,
  },
  statusBadgeTaken: {
    backgroundColor: '#EDF5F2',
    borderColor: theme.colors.status.taken,
  },
  statusBadgeSkipped: {
    backgroundColor: '#F0F2F5',
    borderColor: theme.colors.status.skipped,
  },
  statusBadgeText: {
    fontSize: theme.typography.small,
    fontWeight: '700',
  },
  medicineTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: theme.colors.text,
    marginBottom: 4,
  },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  avatar: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '800',
  },
  personText: {
    fontSize: theme.typography.small,
    color: theme.colors.textMuted,
    fontWeight: '600',
  },
  instructionsBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.colors.background,
    padding: theme.spacing.sm,
    borderRadius: theme.radius.sm,
    marginTop: 4,
    marginBottom: 6,
  },
  instructionsText: {
    flex: 1,
    fontSize: theme.typography.small,
    color: theme.colors.text,
  },
  recordedAtText: {
    fontSize: 12,
    color: theme.colors.textMuted,
    marginTop: 2,
  },
  textRTL: {
    textAlign: 'right',
    writingDirection: 'rtl',
  },
  rowRTL: {
    flexDirection: 'row-reverse',
  },
});
