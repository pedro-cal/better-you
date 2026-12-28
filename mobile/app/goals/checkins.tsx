import React from "react";
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/src/contexts/ThemeContext";
import { Typography, Spacing, getCardStyle } from "@/constants/DesignTokens";
import {
  useGoalCheckins,
  computeGoalTemperature,
  formatRelativeDays,
} from "@/src/features/goals/useGoals";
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

export default function GoalCheckinsScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();

  const { data, isLoading, error } = useGoalCheckins(id ?? "", !!id);

  const checkins = data?.checkins ?? [];
  const lastDate = checkins[0]?.date ?? null;
  const temp = computeGoalTemperature(lastDate);
  const tempColor = TEMP_COLORS[temp.status];

  const doneCount = checkins.filter((c) => c.status === "done").length;
  const skippedCount = checkins.filter((c) => c.status === "skipped").length;
  const missedCount = checkins.filter((c) => c.status === "missed").length;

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
  summaryCard: { padding: Spacing.lg, marginBottom: Spacing.md },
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
  sectionLabel: { ...Typography.body3, letterSpacing: 0.8, marginBottom: Spacing.xs },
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
});
