import React, { useMemo, useState } from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
  TextInput,
  Alert,
  RefreshControl,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/src/contexts/ThemeContext";
import { Typography, Spacing, getCardStyle } from "@/constants/DesignTokens";
import { apiFetch } from "@/src/lib/apiClient";
import {
  useGoalCheckins,
  computeGoalTemperature,
  formatRelativeDays,
} from "@/src/features/goals/useGoals";
import type { ApiStep } from "@better-you/shared";
import type { EngagementStatus } from "@/data/types";

const TEMP_COLORS: Record<EngagementStatus, string> = {
  "on-track": "#7FBF7F",
  drifting: "#C8A96E",
  "at-risk": "#BF8B7A",
};

const STATUS_BADGE: Record<
  string,
  { label: string; color: string; icon: keyof typeof Ionicons.glyphMap }
> = {
  done: { label: "Done", color: "#7FBF7F", icon: "checkmark-circle" },
  skipped: { label: "Skipped", color: "#C8A96E", icon: "play-skip-forward-circle-outline" },
  missed: { label: "Missed", color: "#BF8B7A", icon: "close-circle-outline" },
};

const WEEKDAY_HEADERS = ["S", "M", "T", "W", "T", "F", "S"];
const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function localTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function makeIsoDate(year: number, monthIndex: number, day: number): string {
  const y = String(year);
  const m = String(monthIndex + 1).padStart(2, "0");
  const d = String(day).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export default function GoalCheckinsScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();

  const todayIso = useMemo(() => localTodayIso(), []);
  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [selectedStepId, setSelectedStepId] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const { data, isLoading, isRefetching, error, refetch } = useGoalCheckins(id ?? "", !!id);
  const {
    data: steps = [],
    isRefetching: stepsRefetching,
    refetch: refetchSteps,
  } = useQuery({
    queryKey: ["goals", id, "steps"],
    queryFn: () => apiFetch<ApiStep[]>(`/api/goals/${id}/steps`).then((r) => r.data),
    enabled: !!id,
  });

  const checkins = useMemo(() => data?.checkins ?? [], [data?.checkins]);
  const lastDate = checkins[0]?.date ?? null;
  const temp = computeGoalTemperature(lastDate);
  const tempColor = TEMP_COLORS[temp.status];

  const doneCount = checkins.filter((c) => c.status === "done").length;
  const skippedCount = checkins.filter((c) => c.status === "skipped").length;
  const missedCount = checkins.filter((c) => c.status === "missed").length;

  const statusByDate = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of checkins) {
      const prev = map.get(c.date);
      // Prefer showing 'done' if multiple check-ins occurred on the same day
      if (!prev || c.status === "done") {
        map.set(c.date, c.status);
      }
    }
    return map;
  }, [checkins]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1).getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: (number | null)[] = [];
    for (let i = 0; i < firstDay; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [viewYear, viewMonth]);

  const activeStepId = selectedStepId ?? steps[0]?.id ?? null;

  const shiftMonth = (delta: number) => {
    const next = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
  };

  const saveBackfill = async (status: "done" | "skipped", moveStartDate: boolean) => {
    if (!id || !selectedDate || !activeStepId) return;
    setSubmitting(true);
    try {
      if (moveStartDate) {
        await apiFetch(`/api/goals/${id}`, {
          method: "PATCH",
          body: JSON.stringify({ startDate: selectedDate }),
        });
      }
      await apiFetch("/api/checkins", {
        method: "POST",
        body: JSON.stringify({
          stepId: activeStepId,
          date: selectedDate,
          status,
          logText: note.trim() || undefined,
        }),
      });
      setNote("");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["goals"] }),
        qc.invalidateQueries({ queryKey: ["goals", id, "checkins"] }),
        qc.invalidateQueries({ queryKey: ["domain-stats"] }),
        qc.invalidateQueries({ queryKey: ["today-steps"] }),
      ]);
      setSelectedDate(null);
    } catch (e) {
      Alert.alert("Could not save", e instanceof Error ? e.message : "Request failed");
    } finally {
      setSubmitting(false);
    }
  };

  const handleLogPast = (status: "done" | "skipped") => {
    if (!selectedDate || !activeStepId) return;
    if (data?.startDate && selectedDate < data.startDate) {
      Alert.alert(
        "Before start date",
        `${selectedDate} is before this goal's start date (${data.startDate}). Move the start date earlier so it appears in this cycle?`,
        [
          { text: "Cancel", style: "cancel" },
          { text: "Save anyway", onPress: () => saveBackfill(status, false) },
          { text: "Move start date", onPress: () => saveBackfill(status, true) },
        ],
      );
      return;
    }
    saveBackfill(status, false);
  };

  const handleDeleteCheckin = (checkinId: string, stepTitle: string, date: string) => {
    if (deletingId) return;
    Alert.alert("Delete check-in?", `Remove "${stepTitle}" on ${date}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          setDeletingId(checkinId);
          try {
            await apiFetch(`/api/checkins/${checkinId}`, { method: "DELETE" });
            await Promise.all([
              qc.invalidateQueries({ queryKey: ["goals", id, "checkins"] }),
              qc.invalidateQueries({ queryKey: ["goals"] }),
              qc.invalidateQueries({ queryKey: ["today-steps"] }),
              qc.invalidateQueries({ queryKey: ["domain-stats"] }),
            ]);
          } catch (e) {
            Alert.alert("Could not delete", e instanceof Error ? e.message : "Request failed");
          } finally {
            setDeletingId(null);
          }
        },
      },
    ]);
  };

  return (
    <View
      style={[styles.container, { backgroundColor: colors.background, paddingTop: insets.top }]}
    >
      <View style={styles.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={[styles.headerTitle, { color: colors.textPrimary }]} numberOfLines={1}>
          {title ? title : "Check-ins"}
        </Text>
        <TouchableOpacity
          onPress={() => router.push(`/goals/${id}`)}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="create-outline" size={20} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>

      {isLoading ? (
        <View style={styles.centered}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : error ? (
        <View style={styles.centered}>
          <Text style={[styles.emptyText, { color: "#E57373" }]}>
            {error instanceof Error ? error.message : "Failed to load check-ins"}
          </Text>
        </View>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 32 }]}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl
              refreshing={isRefetching || stepsRefetching}
              onRefresh={() => {
                void Promise.all([refetch(), refetchSteps()]);
              }}
              tintColor={colors.primary}
              colors={[colors.primary]}
            />
          }
        >
          {/* Summary Card */}
          <View
            style={[
              styles.summaryCard,
              getCardStyle("medium"),
              { backgroundColor: colors.cardBackground, borderColor: colors.cardBorderHighlight },
            ]}
          >
            <View style={styles.summaryTop}>
              <View>
                <Text style={[styles.summaryLabel, { color: colors.textTertiary }]}>
                  TEMPERATURE
                </Text>
                <Text style={[styles.tempText, { color: tempColor }]}>{temp.label}</Text>
              </View>
              <View style={styles.lastBlock}>
                <Text style={[styles.summaryLabel, { color: colors.textTertiary }]}>
                  LAST CHECK-IN
                </Text>
                <Text style={[styles.lastText, { color: colors.textPrimary }]}>
                  {formatRelativeDays(lastDate)}
                </Text>
              </View>
            </View>

            <View style={[styles.divider, { backgroundColor: colors.border }]} />

            <View style={styles.countsRow}>
              <View style={styles.countItem}>
                <Text style={[styles.countValue, { color: "#7FBF7F" }]}>{doneCount}</Text>
                <Text style={[styles.countLabel, { color: colors.textTertiary }]}>Done</Text>
              </View>
              <View style={styles.countItem}>
                <Text style={[styles.countValue, { color: "#C8A96E" }]}>{skippedCount}</Text>
                <Text style={[styles.countLabel, { color: colors.textTertiary }]}>Skipped</Text>
              </View>
              <View style={styles.countItem}>
                <Text style={[styles.countValue, { color: "#BF8B7A" }]}>{missedCount}</Text>
                <Text style={[styles.countLabel, { color: colors.textTertiary }]}>Missed</Text>
              </View>
            </View>

            {(data?.startDate || data?.targetDate) && (
              <>
                <View style={[styles.divider, { backgroundColor: colors.border }]} />
                <View style={styles.datesRow}>
                  <Text style={[styles.dateText, { color: colors.textSecondary }]}>
                    Start: {data?.startDate ?? "—"}
                  </Text>
                  <Text style={[styles.dateText, { color: colors.textSecondary }]}>
                    Target: {data?.targetDate ?? "—"}
                  </Text>
                </View>
              </>
            )}
          </View>

          {/* Month Calendar */}
          <View
            style={[
              styles.calendarCard,
              getCardStyle("medium"),
              { backgroundColor: colors.cardBackground, borderColor: colors.cardBorderHighlight },
            ]}
          >
            <View style={styles.calHeader}>
              <TouchableOpacity
                onPress={() => shiftMonth(-1)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="chevron-back" size={18} color={colors.textSecondary} />
              </TouchableOpacity>
              <Text style={[styles.calTitle, { color: colors.textPrimary }]}>
                {MONTH_NAMES[viewMonth]} {viewYear}
              </Text>
              <TouchableOpacity
                onPress={() => shiftMonth(1)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              >
                <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <View style={styles.calRow}>
              {WEEKDAY_HEADERS.map((h, i) => (
                <Text key={i} style={[styles.calWeekday, { color: colors.textTertiary }]}>
                  {h}
                </Text>
              ))}
            </View>

            <View style={styles.calGrid}>
              {calendarCells.map((day, idx) => {
                if (day === null) {
                  return <View key={`empty-${idx}`} style={styles.calCell} />;
                }
                const iso = makeIsoDate(viewYear, viewMonth, day);
                const isFuture = iso > todayIso;
                const isSelected = iso === selectedDate;
                const isToday = iso === todayIso;
                const dayStatus = statusByDate.get(iso);
                const dotColor = dayStatus ? STATUS_BADGE[dayStatus]?.color : undefined;

                return (
                  <TouchableOpacity
                    key={iso}
                    style={[
                      styles.calCell,
                      isSelected && {
                        backgroundColor: `${colors.primary}26`,
                        borderColor: colors.primary,
                        borderWidth: 1,
                      },
                      !isSelected &&
                        isToday && {
                          borderColor: colors.border,
                          borderWidth: 1,
                        },
                    ]}
                    disabled={isFuture}
                    onPress={() => setSelectedDate(isSelected ? null : iso)}
                    activeOpacity={0.7}
                  >
                    <Text
                      style={[
                        styles.calDayText,
                        {
                          color: isFuture ? colors.textTertiary : colors.textPrimary,
                          opacity: isFuture ? 0.35 : 1,
                        },
                      ]}
                    >
                      {day}
                    </Text>
                    <View style={[styles.calDot, { backgroundColor: dotColor ?? "transparent" }]} />
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={[styles.calHint, { color: colors.textTertiary }]}>
              Tap any past day to log a missed check-in.
            </Text>
          </View>

          {/* Backfill Panel */}
          {selectedDate && steps.length > 0 && (
            <View
              style={[
                styles.backfillCard,
                getCardStyle("medium"),
                { backgroundColor: colors.cardBackground, borderColor: colors.primary },
              ]}
            >
              <View style={styles.backfillHeader}>
                <Text style={[styles.summaryLabel, { color: colors.primary }]}>
                  LOG FOR {selectedDate}
                </Text>
                <TouchableOpacity onPress={() => setSelectedDate(null)}>
                  <Ionicons name="close" size={18} color={colors.textTertiary} />
                </TouchableOpacity>
              </View>

              <View style={styles.stepChips}>
                {steps.map((st) => {
                  const active = st.id === activeStepId;
                  return (
                    <TouchableOpacity
                      key={st.id}
                      style={[
                        styles.stepChip,
                        {
                          backgroundColor: active
                            ? `${colors.primary}22`
                            : colors.cardBackgroundLight,
                          borderColor: active ? colors.primary : colors.border,
                        },
                      ]}
                      onPress={() => setSelectedStepId(st.id)}
                    >
                      <Text
                        style={[
                          styles.stepChipText,
                          { color: active ? colors.primary : colors.textSecondary },
                        ]}
                        numberOfLines={1}
                      >
                        {st.title}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <TextInput
                style={[
                  styles.noteInput,
                  {
                    backgroundColor: colors.cardBackgroundLight,
                    borderColor: colors.border,
                    color: colors.textPrimary,
                  },
                ]}
                placeholder="Optional note"
                placeholderTextColor={colors.textTertiary}
                value={note}
                onChangeText={setNote}
              />

              <View style={styles.actionRow}>
                <TouchableOpacity
                  style={[
                    styles.actionBtn,
                    { backgroundColor: "#7FBF7F", opacity: submitting ? 0.6 : 1 },
                  ]}
                  onPress={() => handleLogPast("done")}
                  disabled={submitting}
                >
                  <Text style={[styles.actionBtnText, { color: colors.background }]}>Done</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.actionBtn,
                    {
                      backgroundColor: colors.cardBackgroundLight,
                      borderWidth: 1,
                      borderColor: colors.border,
                      opacity: submitting ? 0.6 : 1,
                    },
                  ]}
                  onPress={() => handleLogPast("skipped")}
                  disabled={submitting}
                >
                  <Text style={[styles.actionBtnText, { color: colors.textSecondary }]}>
                    Skipped
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          )}

          <Text style={[styles.sectionLabel, { color: colors.textTertiary }]}>
            CURRENT CYCLE ({checkins.length})
          </Text>

          {checkins.length === 0 ? (
            <View
              style={[
                styles.emptyCard,
                { backgroundColor: colors.cardBackground, borderColor: colors.border },
              ]}
            >
              <Ionicons name="time-outline" size={28} color={colors.textTertiary} />
              <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
                No check-ins recorded in this cycle yet.
              </Text>
            </View>
          ) : (
            checkins.map((c) => {
              const badge = STATUS_BADGE[c.status] ?? STATUS_BADGE.skipped;
              return (
                <View
                  key={c.id}
                  style={[
                    styles.itemCard,
                    { backgroundColor: colors.cardBackground, borderColor: colors.border },
                  ]}
                >
                  <Ionicons
                    name={badge.icon}
                    size={20}
                    color={badge.color}
                    style={styles.itemIcon}
                  />
                  <View style={styles.itemContent}>
                    <View style={styles.itemHeader}>
                      <Text
                        style={[styles.stepTitle, { color: colors.textPrimary }]}
                        numberOfLines={1}
                      >
                        {c.stepTitle}
                      </Text>
                      <Text style={[styles.itemDate, { color: colors.textTertiary }]}>
                        {c.date}
                      </Text>
                    </View>
                    <Text style={[styles.statusText, { color: badge.color }]}>{badge.label}</Text>
                    {c.logText ? (
                      <Text style={[styles.logText, { color: colors.textSecondary }]}>
                        {c.logText}
                      </Text>
                    ) : null}
                  </View>
                  <TouchableOpacity
                    style={[styles.deleteBtn, { opacity: deletingId === c.id ? 0.4 : 1 }]}
                    onPress={() => handleDeleteCheckin(c.id, c.stepTitle, c.date)}
                    disabled={deletingId === c.id}
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  >
                    <Ionicons name="trash-outline" size={18} color={colors.textTertiary} />
                  </TouchableOpacity>
                </View>
              );
            })
          )}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  centered: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 24 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: Spacing.xxl,
    paddingVertical: Spacing.lg,
    gap: Spacing.md,
  },
  headerTitle: { ...Typography.title3, flex: 1, textAlign: "center" },
  scroll: { paddingHorizontal: Spacing.xxl, gap: Spacing.sm },
  summaryCard: { padding: Spacing.lg, marginBottom: Spacing.sm },
  summaryTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  summaryLabel: { ...Typography.body3, letterSpacing: 0.8, marginBottom: 4 },
  tempText: { fontSize: 20, fontWeight: "700" },
  lastBlock: { alignItems: "flex-end" },
  lastText: { fontSize: 16, fontWeight: "600" },
  divider: { height: 1, marginVertical: Spacing.md },
  countsRow: { flexDirection: "row", justifyContent: "space-around" },
  countItem: { alignItems: "center", gap: 2 },
  countValue: { fontSize: 20, fontWeight: "700" },
  countLabel: { ...Typography.body3 },
  datesRow: { flexDirection: "row", justifyContent: "space-between" },
  dateText: { ...Typography.body3 },
  calendarCard: { padding: Spacing.md, marginBottom: Spacing.sm },
  calHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: Spacing.sm,
  },
  calTitle: { ...Typography.body1, fontWeight: "600" },
  calRow: { flexDirection: "row", marginBottom: 4 },
  calWeekday: { width: "14.285%", textAlign: "center", ...Typography.body3 },
  calGrid: { flexDirection: "row", flexWrap: "wrap" },
  calCell: {
    width: "14.285%",
    height: 38,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 8,
    gap: 2,
  },
  calDayText: { fontSize: 13, fontWeight: "500" },
  calDot: { width: 5, height: 5, borderRadius: 3 },
  calHint: { ...Typography.body3, textAlign: "center", marginTop: Spacing.xs },
  backfillCard: { padding: Spacing.md, gap: Spacing.sm, marginBottom: Spacing.sm, borderWidth: 1 },
  backfillHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  stepChips: { flexDirection: "row", flexWrap: "wrap", gap: Spacing.xs },
  stepChip: {
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  stepChipText: { fontSize: 13, fontWeight: "500" },
  noteInput: {
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    fontSize: 14,
  },
  actionRow: { flexDirection: "row", gap: Spacing.sm },
  actionBtn: { flex: 1, borderRadius: 10, paddingVertical: 11, alignItems: "center" },
  actionBtnText: { fontSize: 14, fontWeight: "600" },
  sectionLabel: {
    ...Typography.body3,
    letterSpacing: 0.8,
    marginBottom: Spacing.xs,
    marginTop: Spacing.xs,
  },
  emptyCard: {
    borderWidth: 1,
    borderRadius: 12,
    padding: Spacing.xxl,
    alignItems: "center",
    gap: Spacing.sm,
  },
  emptyText: { ...Typography.body2, textAlign: "center" },
  itemCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    borderWidth: 1,
    borderRadius: 12,
    padding: Spacing.md,
    gap: Spacing.sm,
  },
  itemIcon: { marginTop: 2 },
  itemContent: { flex: 1, gap: 3 },
  itemHeader: { flexDirection: "row", justifyContent: "space-between", gap: Spacing.sm },
  stepTitle: { ...Typography.body2, fontWeight: "600", flex: 1 },
  itemDate: { ...Typography.body3 },
  statusText: { ...Typography.body3, fontWeight: "600" },
  logText: { ...Typography.body3, marginTop: 2 },
  deleteBtn: { paddingLeft: Spacing.xs, paddingTop: 2 },
});
