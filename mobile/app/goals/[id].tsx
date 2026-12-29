import React, { useEffect, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  ActivityIndicator,
  Alert,
  RefreshControl,
} from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/src/contexts/ThemeContext";
import { Typography, Spacing, getCardStyle } from "@/constants/DesignTokens";
import { apiFetch } from "@/src/lib/apiClient";
import { queryClient } from "@/src/state/query";
import type { ApiGoal, ApiStep } from "@better-you/shared";
import { StepCard, makeStep, WEEKDAYS, type StepDraft } from "@/components/goals/StepCard";
import { ToggleSwitch } from "@/components/ui/ToggleSwitch";
import {
  countOccurrencesBetween,
  computeTargetDateForOccurrences,
  addDurationToIsoDate,
} from "@/utils/recurrence";
import type { ColorScheme } from "@/constants/Colors";

const DURATION_PRESETS: { label: string; amount: number; unit: "weeks" | "months" }[] = [
  { label: "1w", amount: 1, unit: "weeks" },
  { label: "2w", amount: 2, unit: "weeks" },
  { label: "1m", amount: 1, unit: "months" },
  { label: "3m", amount: 3, unit: "months" },
  { label: "6m", amount: 6, unit: "months" },
];

const VALID_TRANSITIONS: Record<string, string[]> = {
  draft: ["queued", "active", "abandoned"],
  queued: ["active", "abandoned"],
  active: ["paused", "completed", "abandoned"],
  paused: ["active", "abandoned"],
  completed: [],
  abandoned: [],
  archived: [],
};

const STATE_LABELS: Record<string, string> = {
  draft: "Draft",
  queued: "Queued",
  active: "Active",
  paused: "Paused",
  completed: "Completed",
  abandoned: "Abandoned",
  archived: "Archived",
};

function apiStepToDraft(s: ApiStep): StepDraft {
  return {
    localId: s.id,
    stepId: s.id,
    title: s.title,
    type: s.type,
    estimatedMinutes: s.estimatedMinutes ?? 0,
    isDaily: s.cadence === "daily" || (!s.cadence && !s.allowedWeekdays?.length),
    allowedWeekdays: s.allowedWeekdays ?? [],
  };
}

export default function GoalEditScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [goal, setGoal] = useState<ApiGoal | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const [title, setTitle] = useState("");
  const [intent, setIntent] = useState("");
  const [completionCriteria, setCompletionCriteria] = useState("");
  const [startDate, setStartDate] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [isTimeBound, setIsTimeBound] = useState(false);
  const [selectedState, setSelectedState] = useState("");
  const [resetting, setResetting] = useState(false);

  const [steps, setSteps] = useState<StepDraft[]>([]);
  const [dirtyStepIds, setDirtyStepIds] = useState<Set<string>>(new Set());
  const [rotationEnabled, setRotationEnabled] = useState(false);
  const [rotationDirty, setRotationDirty] = useState(false);
  const [rotationOrderIds, setRotationOrderIds] = useState<string[]>([]);
  const [rotationIsDaily, setRotationIsDaily] = useState(true);
  const [rotationWeekdays, setRotationWeekdays] = useState<string[]>([]);

  useEffect(() => {
    if (!id) return;
    Promise.all([
      apiFetch<ApiGoal>(`/api/goals/${id}`),
      apiFetch<ApiStep[]>(`/api/goals/${id}/steps`),
    ])
      .then(([goalRes, stepsRes]) => {
        setGoal(goalRes.data);
        setTitle(goalRes.data.title);
        setIntent(goalRes.data.intent ?? "");
        setCompletionCriteria(goalRes.data.completionCriteria ?? "");
        setStartDate(goalRes.data.startDate ?? "");
        setTargetDate(goalRes.data.targetDate ?? "");
        setIsTimeBound(!!goalRes.data.targetDate);
        setSelectedState(goalRes.data.state);
        setSteps(stepsRes.data.map(apiStepToDraft));
        const rotated = stepsRes.data
          .filter((st) => st.type === "recurring" && st.rotationGroup)
          .sort((a, b) => (a.rotationOrder ?? a.order) - (b.rotationOrder ?? b.order));
        if (rotated.length > 0) {
          setRotationEnabled(true);
          setRotationOrderIds(rotated.map((st) => st.id));
          const first = rotated[0];
          setRotationIsDaily(
            first.cadence === "daily" || (!first.cadence && !first.allowedWeekdays?.length),
          );
          setRotationWeekdays(first.allowedWeekdays ?? []);
        } else {
          setRotationEnabled(false);
          const recs = stepsRes.data.filter((st) => st.type === "recurring");
          setRotationOrderIds(recs.map((st) => st.id));
          if (recs[0]) {
            setRotationIsDaily(
              recs[0].cadence === "daily" || (!recs[0].cadence && !recs[0].allowedWeekdays?.length),
            );
            setRotationWeekdays(recs[0].allowedWeekdays ?? []);
          }
        }
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  const isDirty =
    title.trim() !== (goal?.title ?? "") ||
    intent.trim() !== (goal?.intent ?? "") ||
    completionCriteria.trim() !== (goal?.completionCriteria ?? "") ||
    startDate.trim() !== (goal?.startDate ?? "") ||
    targetDate.trim() !== (goal?.targetDate ?? "") ||
    selectedState !== (goal?.state ?? "") ||
    dirtyStepIds.size > 0 ||
    rotationDirty ||
    steps.some((s) => !s.stepId);

  const updateStep = (localId: string, patch: Partial<StepDraft>) => {
    setSteps((prev) => prev.map((s) => (s.localId === localId ? { ...s, ...patch } : s)));
    const step = steps.find((s) => s.localId === localId);
    if (step?.stepId) setDirtyStepIds((prev) => new Set(prev).add(step.stepId!));
  };

  const removeStep = async (step: StepDraft) => {
    if (step.stepId) {
      try {
        await apiFetch(`/api/steps/${step.stepId}`, { method: "DELETE" });
      } catch {
        // ignore — optimistically remove anyway
      }
    }
    setSteps((prev) => prev.filter((s) => s.localId !== step.localId));
    setDirtyStepIds((prev) => {
      const next = new Set(prev);
      if (step.stepId) next.delete(step.stepId);
      return next;
    });
  };

  const handleSave = async () => {
    if (!goal || !isDirty) return;
    setSaving(true);
    setError(null);
    try {
      if (selectedState !== goal.state) {
        const { data } = await apiFetch<ApiGoal>(`/api/goals/${id}/transition`, {
          method: "POST",
          body: JSON.stringify({ to: selectedState }),
        });
        setGoal(data);
      }

      const textDirty =
        title.trim() !== goal.title ||
        intent.trim() !== (goal.intent ?? "") ||
        completionCriteria.trim() !== (goal.completionCriteria ?? "") ||
        startDate.trim() !== (goal.startDate ?? "") ||
        targetDate.trim() !== (goal.targetDate ?? "");

      if (textDirty) {
        const { data } = await apiFetch<ApiGoal>(`/api/goals/${id}`, {
          method: "PATCH",
          body: JSON.stringify({
            title: title.trim(),
            intent: intent.trim() || null,
            completionCriteria: completionCriteria.trim() || null,
            startDate: startDate.trim() || null,
            targetDate: targetDate.trim() || null,
          }),
        });
        setGoal(data);
      }

      // Patch dirty existing steps (and rotation fields when toggled/reordered)
      const recurringIdsInOrder = [
        ...rotationOrderIds.filter((rid) =>
          steps.some((st) => st.localId === rid && st.type === "recurring"),
        ),
        ...steps
          .filter((st) => st.type === "recurring" && !rotationOrderIds.includes(st.localId))
          .map((st) => st.localId),
      ];

      const idsToPatch = new Set(dirtyStepIds);
      if (rotationDirty) {
        for (const st of steps) {
          if (st.stepId && st.type === "recurring") idsToPatch.add(st.stepId);
        }
      }

      for (const stepId of idsToPatch) {
        const s = steps.find((st) => st.stepId === stepId);
        if (!s) continue;
        const body: Record<string, unknown> = {
          title: s.title.trim(),
          estimatedMinutes: s.estimatedMinutes || undefined,
        };
        if (s.type === "recurring") {
          body.cadence = rotationEnabled
            ? rotationIsDaily
              ? "daily"
              : "custom"
            : s.isDaily
              ? "daily"
              : "custom";
          body.allowedWeekdays = rotationEnabled
            ? rotationIsDaily
              ? null
              : rotationWeekdays
            : s.isDaily
              ? null
              : s.allowedWeekdays;
          if (rotationDirty) {
            body.rotationGroup = rotationEnabled ? "default" : null;
            body.rotationOrder = rotationEnabled
              ? Math.max(0, recurringIdsInOrder.indexOf(s.localId))
              : null;
          }
        }
        await apiFetch(`/api/steps/${stepId}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
      }

      // Post new steps
      const newSteps = steps.filter((s) => !s.stepId && s.title.trim());
      const existingCount = steps.filter((s) => s.stepId).length;
      for (let i = 0; i < newSteps.length; i++) {
        const s = newSteps[i];
        const body: Record<string, unknown> = {
          title: s.title.trim(),
          type: s.type,
          estimatedMinutes: s.estimatedMinutes || undefined,
          order: existingCount + i,
        };
        if (s.type === "recurring") {
          body.cadence = s.isDaily ? "daily" : "custom";
          if (!s.isDaily && s.allowedWeekdays.length > 0) {
            body.allowedWeekdays = s.allowedWeekdays;
          }
        }
        await apiFetch(`/api/goals/${id}/steps`, {
          method: "POST",
          body: JSON.stringify(body),
        });
      }

      setDirtyStepIds(new Set());
      setRotationDirty(false);
      await queryClient.invalidateQueries({ queryKey: ["goals"] });
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    const today = new Date().toISOString().slice(0, 10);
    Alert.alert(
      "Reset Goal Cycle",
      "This saves the current run to history for future insights and starts fresh from today. Older check-ins will be hidden from the active view.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Reset",
          onPress: async () => {
            setResetting(true);
            setError(null);
            try {
              const { data } = await apiFetch<{ goal: ApiGoal }>(`/api/goals/${id}/reset`, {
                method: "POST",
                body: JSON.stringify({
                  startDate: today,
                  targetDate: targetDate.trim() || null,
                }),
              });
              setGoal(data.goal);
              setStartDate(data.goal.startDate ?? today);
              setTargetDate(data.goal.targetDate ?? "");
              await queryClient.invalidateQueries({ queryKey: ["goals"] });
              await queryClient.invalidateQueries({ queryKey: ["goals", id, "checkins"] });
            } catch (e) {
              setError(e instanceof Error ? e.message : "Reset failed");
            } finally {
              setResetting(false);
            }
          },
        },
      ],
    );
  };

  const handleDelete = () => {
    Alert.alert("Delete Goal", "This will permanently delete the goal and all its steps.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await apiFetch(`/api/goals/${id}`, { method: "DELETE" });
            await queryClient.invalidateQueries({ queryKey: ["goals"] });
            router.replace("/(tabs)/goals");
          } catch (e) {
            setError(e instanceof Error ? e.message : "Delete failed");
          }
        },
      },
    ]);
  };

  const handleRefresh = async () => {
    if (!id) return;
    setRefreshing(true);
    try {
      const [goalRes, stepsRes] = await Promise.all([
        apiFetch<ApiGoal>(`/api/goals/${id}`),
        apiFetch<ApiStep[]>(`/api/goals/${id}/steps`),
      ]);
      setGoal(goalRes.data);
      setTitle(goalRes.data.title);
      setIntent(goalRes.data.intent ?? "");
      setCompletionCriteria(goalRes.data.completionCriteria ?? "");
      setStartDate(goalRes.data.startDate ?? "");
      setTargetDate(goalRes.data.targetDate ?? "");
      setIsTimeBound(!!goalRes.data.targetDate);
      setSelectedState(goalRes.data.state);
      setSteps(stepsRes.data.map(apiStepToDraft));
      setDirtyStepIds(new Set());
    } finally {
      setRefreshing(false);
    }
  };

  const stateOptions = [goal?.state ?? "", ...(VALID_TRANSITIONS[goal?.state ?? ""] ?? [])].filter(
    (v, i, arr) => arr.indexOf(v) === i,
  );

  const s = styles(colors);

  if (loading) {
    return (
      <View style={[s.loadingContainer, { paddingTop: insets.top }]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!goal) {
    return (
      <View style={[s.loadingContainer, { paddingTop: insets.top }]}>
        <Text style={[s.errorText, { color: colors.textTertiary }]}>Goal not found.</Text>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={[s.container, { paddingTop: insets.top }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      {/* Header */}
      <View style={s.header}>
        <TouchableOpacity
          onPress={() => router.back()}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        >
          <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
        </TouchableOpacity>
        <Text style={s.headerTitle}>Edit Goal</Text>
        <TouchableOpacity onPress={handleDelete} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
          <Ionicons name="trash-outline" size={20} color="#E57373" />
        </TouchableOpacity>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={s.scroll}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        {/* Status dropdown */}
        <View style={s.statusSection}>
          <Text style={[s.stateLabel, { color: colors.textTertiary }]}>Status</Text>
          <View>
            <TouchableOpacity
              onPress={() => setDropdownOpen((o) => !o)}
              style={[
                s.dropdownTrigger,
                { backgroundColor: colors.cardBackgroundLight, borderColor: colors.border },
              ]}
            >
              <Text style={[s.dropdownTriggerText, { color: colors.textPrimary }]}>
                {STATE_LABELS[selectedState] ?? selectedState}
              </Text>
              <Ionicons
                name={dropdownOpen ? "chevron-up" : "chevron-down"}
                size={14}
                color={colors.textSecondary}
              />
            </TouchableOpacity>
            {dropdownOpen && (
              <View
                style={[
                  s.dropdownMenu,
                  { backgroundColor: colors.cardBackground, borderColor: colors.border },
                ]}
              >
                {stateOptions.map((opt) => (
                  <TouchableOpacity
                    key={opt}
                    onPress={() => {
                      setSelectedState(opt);
                      setDropdownOpen(false);
                    }}
                    style={[
                      s.dropdownItem,
                      opt === selectedState && { backgroundColor: `${colors.primary}18` },
                    ]}
                  >
                    <Text
                      style={[
                        s.dropdownItemText,
                        { color: opt === selectedState ? colors.primary : colors.textPrimary },
                      ]}
                    >
                      {STATE_LABELS[opt] ?? opt}
                    </Text>
                    {opt === selectedState && (
                      <Ionicons name="checkmark" size={14} color={colors.primary} />
                    )}
                  </TouchableOpacity>
                ))}
              </View>
            )}
          </View>
        </View>

        {/* Goal form card */}
        <View
          style={[
            s.formCard,
            getCardStyle("medium"),
            { backgroundColor: colors.cardBackground, borderColor: colors.cardBorderHighlight },
          ]}
        >
          <Text style={[s.fieldLabel, { color: colors.textTertiary }]}>GOAL</Text>
          <TextInput
            style={[
              s.input,
              {
                backgroundColor: colors.cardBackgroundLight,
                borderColor: colors.border,
                color: colors.textPrimary,
              },
            ]}
            value={title}
            onChangeText={setTitle}
            placeholderTextColor={colors.textTertiary}
            returnKeyType="next"
          />

          <View style={[s.divider, { backgroundColor: colors.border }]} />

          <Text style={[s.fieldLabel, { color: colors.textTertiary }]}>WHY IT MATTERS</Text>
          <TextInput
            style={[
              s.input,
              s.textarea,
              {
                backgroundColor: colors.cardBackgroundLight,
                borderColor: colors.border,
                color: colors.textPrimary,
              },
            ]}
            placeholder="Optional"
            placeholderTextColor={colors.textTertiary}
            value={intent}
            onChangeText={setIntent}
            multiline
            numberOfLines={3}
            textAlignVertical="top"
          />

          <View style={[s.divider, { backgroundColor: colors.border }]} />

          <Text style={[s.fieldLabel, { color: colors.textTertiary }]}>DONE WHEN</Text>
          <TextInput
            style={[
              s.input,
              {
                backgroundColor: colors.cardBackgroundLight,
                borderColor: colors.border,
                color: colors.textPrimary,
              },
            ]}
            placeholder="Optional"
            placeholderTextColor={colors.textTertiary}
            value={completionCriteria}
            onChangeText={setCompletionCriteria}
            returnKeyType="done"
          />

          <View style={[s.divider, { backgroundColor: colors.border }]} />

          <Text style={[s.fieldLabel, { color: colors.textTertiary }]}>HORIZON</Text>
          <View style={s.modeRow}>
            {[
              { label: "Ongoing", value: false },
              { label: "Time-bound", value: true },
            ].map((opt) => {
              const active = isTimeBound === opt.value;
              return (
                <TouchableOpacity
                  key={opt.label}
                  style={[
                    s.modeChip,
                    {
                      backgroundColor: active ? `${colors.primary}22` : colors.cardBackgroundLight,
                      borderColor: active ? colors.primary : colors.border,
                    },
                  ]}
                  onPress={() => {
                    setIsTimeBound(opt.value);
                    if (!opt.value) setTargetDate("");
                  }}
                  activeOpacity={0.75}
                >
                  <Text
                    style={[
                      s.modeChipText,
                      { color: active ? colors.primary : colors.textSecondary },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={[s.divider, { backgroundColor: colors.border }]} />

          <Text style={[s.fieldLabel, { color: colors.textTertiary }]}>
            START DATE (YYYY-MM-DD)
          </Text>
          <TextInput
            style={[
              s.input,
              {
                backgroundColor: colors.cardBackgroundLight,
                borderColor: colors.border,
                color: colors.textPrimary,
              },
            ]}
            placeholder="Optional (e.g. 2026-12-27)"
            placeholderTextColor={colors.textTertiary}
            value={startDate}
            onChangeText={setStartDate}
            autoCapitalize="none"
            autoCorrect={false}
          />

          {isTimeBound && (
            <>
              <View style={[s.divider, { backgroundColor: colors.border }]} />

              <Text style={[s.fieldLabel, { color: colors.textTertiary }]}>
                TARGET DATE (YYYY-MM-DD)
              </Text>
              <TextInput
                style={[
                  s.input,
                  {
                    backgroundColor: colors.cardBackgroundLight,
                    borderColor: colors.border,
                    color: colors.textPrimary,
                  },
                ]}
                placeholder="Optional (e.g. 2027-01-26)"
                placeholderTextColor={colors.textTertiary}
                value={targetDate}
                onChangeText={setTargetDate}
                autoCapitalize="none"
                autoCorrect={false}
              />

              <View style={s.presetRow}>
                {DURATION_PRESETS.map((p) => {
                  const baseStart = startDate.trim() || new Date().toISOString().slice(0, 10);
                  const computed = addDurationToIsoDate(baseStart, p.amount, p.unit);
                  const active = computed !== null && targetDate.trim() === computed;
                  return (
                    <TouchableOpacity
                      key={p.label}
                      style={[
                        s.presetChip,
                        {
                          backgroundColor: active
                            ? `${colors.primary}22`
                            : colors.cardBackgroundLight,
                          borderColor: active ? colors.primary : colors.border,
                        },
                      ]}
                      onPress={() => {
                        if (computed) setTargetDate(computed);
                      }}
                      activeOpacity={0.75}
                    >
                      <Text
                        style={[
                          s.presetChipText,
                          { color: active ? colors.primary : colors.textSecondary },
                        ]}
                      >
                        {p.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {steps.some((st) => st.type === "recurring") && (
                <>
                  <View style={[s.divider, { backgroundColor: colors.border }]} />
                  <Text style={[s.fieldLabel, { color: colors.textTertiary }]}>
                    EXPECTED OCCURRENCES
                  </Text>
                  {steps
                    .filter((st) => st.type === "recurring")
                    .map((st) => {
                      const baseStart = startDate.trim() || new Date().toISOString().slice(0, 10);
                      const count = targetDate.trim()
                        ? countOccurrencesBetween(
                            baseStart,
                            targetDate.trim(),
                            st.isDaily,
                            st.allowedWeekdays,
                          )
                        : null;
                      return (
                        <View key={st.localId} style={s.occRow}>
                          <Text
                            style={[s.occLabel, { color: colors.textSecondary }]}
                            numberOfLines={1}
                          >
                            {st.title.trim() || "Untitled step"}
                          </Text>
                          <TextInput
                            style={[
                              s.occInput,
                              {
                                backgroundColor: colors.cardBackgroundLight,
                                borderColor: colors.border,
                                color: colors.textPrimary,
                              },
                            ]}
                            value={count !== null ? String(count) : ""}
                            placeholder="—"
                            placeholderTextColor={colors.textTertiary}
                            keyboardType="number-pad"
                            onChangeText={(txt) => {
                              const cleaned = txt.replace(/[^0-9]/g, "");
                              if (!cleaned) {
                                setTargetDate("");
                                return;
                              }
                              const n = parseInt(cleaned, 10);
                              const computed = computeTargetDateForOccurrences(
                                baseStart,
                                n,
                                st.isDaily,
                                st.allowedWeekdays,
                              );
                              if (computed) setTargetDate(computed);
                            }}
                          />
                        </View>
                      );
                    })}
                  <Text style={[s.occHint, { color: colors.textTertiary }]}>
                    Editing either Target Date or Occurrences updates the other.
                  </Text>
                </>
              )}
            </>
          )}
        </View>

        {/* Reset goal cycle */}
        <TouchableOpacity
          style={[s.resetButton, { borderColor: colors.border }]}
          onPress={handleReset}
          disabled={resetting}
          activeOpacity={0.75}
        >
          {resetting ? (
            <ActivityIndicator size="small" color={colors.textSecondary} />
          ) : (
            <>
              <Ionicons name="refresh-outline" size={16} color={colors.textSecondary} />
              <Text style={[s.resetText, { color: colors.textSecondary }]}>
                Reset goal cycle (start fresh today)
              </Text>
            </>
          )}
        </TouchableOpacity>

        {/* Steps section */}
        <Text style={[s.sectionLabel, { color: colors.textTertiary }]}>STEPS</Text>

        {steps.filter((st) => st.type === "recurring").length >= 2 && (
          <View
            style={[
              s.rotationCard,
              getCardStyle("medium"),
              { backgroundColor: colors.cardBackground, borderColor: colors.cardBorderHighlight },
            ]}
          >
            <TouchableOpacity
              style={s.rotationHeader}
              activeOpacity={0.75}
              onPress={() => {
                const next = !rotationEnabled;
                setRotationEnabled(next);
                setRotationDirty(true);
                if (next) {
                  const recIds = steps
                    .filter((st) => st.type === "recurring")
                    .map((st) => st.localId);
                  setRotationOrderIds((prev) => [
                    ...prev.filter((rid) => recIds.includes(rid)),
                    ...recIds.filter((rid) => !prev.includes(rid)),
                  ]);
                }
              }}
            >
              <View style={s.rotationTitleWrap}>
                <Ionicons
                  name="repeat-outline"
                  size={16}
                  color={rotationEnabled ? colors.primary : colors.textSecondary}
                />
                <Text style={[s.rotationTitle, { color: colors.textPrimary }]}>
                  Alternate steps (A → B → C)
                </Text>
              </View>
              <View
                style={[
                  s.rotationPill,
                  {
                    backgroundColor: rotationEnabled
                      ? `${colors.primary}22`
                      : colors.cardBackgroundLight,
                    borderColor: rotationEnabled ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    s.rotationPillText,
                    { color: rotationEnabled ? colors.primary : colors.textTertiary },
                  ]}
                >
                  {rotationEnabled ? "ON" : "OFF"}
                </Text>
              </View>
            </TouchableOpacity>

            {rotationEnabled && (
              <View style={s.rotationList}>
                {(() => {
                  const recSteps = steps.filter((st) => st.type === "recurring");
                  const ordered = [
                    ...rotationOrderIds
                      .map((rid) => recSteps.find((st) => st.localId === rid))
                      .filter((st): st is StepDraft => !!st),
                    ...recSteps.filter((st) => !rotationOrderIds.includes(st.localId)),
                  ];
                  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
                  const move = (idx: number, delta: number) => {
                    const target = idx + delta;
                    if (target < 0 || target >= ordered.length) return;
                    const ids = ordered.map((st) => st.localId);
                    const [item] = ids.splice(idx, 1);
                    ids.splice(target, 0, item);
                    setRotationOrderIds(ids);
                    setRotationDirty(true);
                  };
                  return ordered.map((st, idx) => (
                    <View
                      key={st.localId}
                      style={[s.rotationRow, { borderTopColor: colors.border }]}
                    >
                      <View style={[s.rotationBadge, { backgroundColor: `${colors.primary}22` }]}>
                        <Text style={[s.rotationBadgeText, { color: colors.primary }]}>
                          {letters[idx] ?? idx + 1}
                        </Text>
                      </View>
                      <Text
                        style={[s.rotationStepName, { color: colors.textPrimary }]}
                        numberOfLines={1}
                      >
                        {st.title.trim() || "Untitled step"}
                      </Text>
                      <View style={s.rotationArrows}>
                        <TouchableOpacity
                          onPress={() => move(idx, -1)}
                          disabled={idx === 0}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        >
                          <Ionicons
                            name="chevron-up"
                            size={16}
                            color={idx === 0 ? colors.textTertiary : colors.textSecondary}
                          />
                        </TouchableOpacity>
                        <TouchableOpacity
                          onPress={() => move(idx, 1)}
                          disabled={idx === ordered.length - 1}
                          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        >
                          <Ionicons
                            name="chevron-down"
                            size={16}
                            color={
                              idx === ordered.length - 1
                                ? colors.textTertiary
                                : colors.textSecondary
                            }
                          />
                        </TouchableOpacity>
                      </View>
                    </View>
                  ));
                })()}
                <View
                  style={[s.divider, { backgroundColor: colors.border, marginTop: Spacing.sm }]}
                />

                <View style={s.rotFreqHeader}>
                  <Text style={[s.fieldLabel, { color: colors.textTertiary }]}>
                    SHARED SCHEDULE
                  </Text>
                  <ToggleSwitch
                    value={rotationIsDaily}
                    onValueChange={(v) => {
                      setRotationIsDaily(v);
                      setRotationDirty(true);
                      setSteps((prev) =>
                        prev.map((st) => (st.type === "recurring" ? { ...st, isDaily: v } : st)),
                      );
                    }}
                    activeLabel="Daily"
                    inactiveLabel="Custom"
                  />
                </View>

                <View style={s.rotWeekdayRow}>
                  {WEEKDAYS.map((day) => {
                    const selected = !rotationIsDaily && rotationWeekdays.includes(day.value);
                    return (
                      <TouchableOpacity
                        key={day.value}
                        onPress={() => {
                          const nextDays = rotationWeekdays.includes(day.value)
                            ? rotationWeekdays.filter((d) => d !== day.value)
                            : [...rotationWeekdays, day.value];
                          setRotationIsDaily(false);
                          setRotationWeekdays(nextDays);
                          setRotationDirty(true);
                          setSteps((prev) =>
                            prev.map((st) =>
                              st.type === "recurring"
                                ? { ...st, isDaily: false, allowedWeekdays: nextDays }
                                : st,
                            ),
                          );
                        }}
                        style={[
                          s.rotDayChip,
                          {
                            backgroundColor: selected
                              ? `${colors.primary}22`
                              : colors.cardBackgroundLight,
                            borderColor: selected ? colors.primary : colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            s.rotDayChipText,
                            { color: selected ? colors.primary : colors.textTertiary },
                          ]}
                        >
                          {day.label}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={[s.occHint, { color: colors.textTertiary }]}>
                  Only the next step after your last done check-in shows on Home.
                </Text>
              </View>
            )}
          </View>
        )}

        {steps.map((step, index) => (
          <StepCard
            key={step.localId}
            step={step}
            index={index}
            showDelete
            hideSchedule={rotationEnabled && step.type === "recurring"}
            onUpdate={(patch) => updateStep(step.localId, patch)}
            onRemove={() => removeStep(step)}
          />
        ))}

        <TouchableOpacity
          style={[s.addStepButton, { borderColor: colors.border }]}
          onPress={() => setSteps((prev) => [...prev, makeStep()])}
          activeOpacity={0.7}
        >
          <Ionicons name="add" size={18} color={colors.textSecondary} />
          <Text style={[s.addStepText, { color: colors.textSecondary }]}>Add step</Text>
        </TouchableOpacity>

        {error && <Text style={[s.errorText, { color: "#E57373" }]}>{error}</Text>}

        <View style={{ height: insets.bottom + 100 }} />
      </ScrollView>

      {/* Save CTA */}
      <View style={[s.ctaContainer, { paddingBottom: insets.bottom + Spacing.lg }]}>
        <TouchableOpacity
          style={[
            s.ctaButton,
            {
              backgroundColor: isDirty ? colors.primary : colors.cardBackgroundLight,
              opacity: saving ? 0.6 : 1,
            },
          ]}
          onPress={handleSave}
          disabled={!isDirty || saving}
          activeOpacity={0.85}
        >
          {saving ? (
            <ActivityIndicator color={colors.background} />
          ) : (
            <Text style={[s.ctaText, { color: isDirty ? colors.background : colors.textTertiary }]}>
              Save Changes
            </Text>
          )}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = (colors: ColorScheme) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.background },
    loadingContainer: {
      flex: 1,
      backgroundColor: colors.background,
      alignItems: "center",
      justifyContent: "center",
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: Spacing.xxl,
      paddingVertical: Spacing.lg,
    },
    headerTitle: { ...Typography.title3, color: colors.textPrimary },
    scroll: { paddingHorizontal: Spacing.xxl, paddingTop: Spacing.xs },
    stateLabel: { ...Typography.body2, marginBottom: Spacing.sm },
    statusSection: { marginBottom: Spacing.lg },
    dropdownTrigger: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      borderRadius: 10,
      borderWidth: 1,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm + 2,
    },
    dropdownTriggerText: { fontSize: 15 },
    dropdownMenu: { borderRadius: 10, borderWidth: 1, marginTop: 4, overflow: "hidden" },
    dropdownItem: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: Spacing.md,
      paddingVertical: 12,
    },
    dropdownItemText: { fontSize: 15 },
    formCard: { padding: Spacing.lg, gap: Spacing.sm, marginBottom: Spacing.lg },
    fieldLabel: { ...Typography.body3, letterSpacing: 0.8 },
    input: {
      borderRadius: 10,
      borderWidth: 1,
      paddingHorizontal: Spacing.md,
      paddingVertical: Spacing.sm + 2,
      fontSize: 15,
    },
    textarea: { height: 80, paddingTop: Spacing.sm },
    divider: { height: 1, marginVertical: Spacing.xs },
    sectionLabel: { ...Typography.body3, letterSpacing: 1, marginBottom: Spacing.md },
    addStepButton: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: Spacing.sm,
      borderWidth: 1,
      borderStyle: "dashed",
      borderRadius: 12,
      paddingVertical: 14,
      marginBottom: Spacing.md,
    },
    addStepText: { fontSize: 14, fontWeight: "500" },
    resetButton: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: Spacing.sm,
      borderWidth: 1,
      borderRadius: 12,
      paddingVertical: 14,
      marginBottom: Spacing.lg,
    },
    resetText: { fontSize: 14, fontWeight: "500" },
    occRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: Spacing.md,
    },
    occLabel: { flex: 1, fontSize: 14 },
    occInput: {
      width: 72,
      borderRadius: 8,
      borderWidth: 1,
      paddingHorizontal: Spacing.sm,
      paddingVertical: 6,
      fontSize: 14,
      textAlign: "center",
    },
    occHint: { fontSize: 12, marginTop: 2 },
    presetRow: {
      flexDirection: "row",
      gap: Spacing.xs,
      marginTop: 2,
    },
    presetChip: {
      flex: 1,
      borderWidth: 1,
      borderRadius: 8,
      paddingVertical: 7,
      alignItems: "center",
    },
    presetChipText: { fontSize: 13, fontWeight: "600" },
    modeRow: {
      flexDirection: "row",
      gap: Spacing.sm,
    },
    modeChip: {
      flex: 1,
      borderWidth: 1,
      borderRadius: 10,
      paddingVertical: 10,
      alignItems: "center",
    },
    modeChipText: { fontSize: 14, fontWeight: "600" },
    rotationCard: {
      padding: Spacing.md,
      marginBottom: Spacing.md,
    },
    rotationHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    rotationTitleWrap: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
    rotationTitle: { ...Typography.body2, fontWeight: "600" },
    rotationPill: {
      borderWidth: 1,
      borderRadius: 6,
      paddingHorizontal: 8,
      paddingVertical: 3,
    },
    rotationPillText: { fontSize: 11, fontWeight: "700", letterSpacing: 0.5 },
    rotationList: { marginTop: Spacing.sm },
    rotationRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.sm,
      paddingVertical: 8,
      borderTopWidth: 1,
    },
    rotationBadge: {
      width: 24,
      height: 24,
      borderRadius: 6,
      alignItems: "center",
      justifyContent: "center",
    },
    rotationBadgeText: { fontSize: 12, fontWeight: "700" },
    rotationStepName: { ...Typography.body2, flex: 1 },
    rotationArrows: { flexDirection: "row", alignItems: "center", gap: 6 },
    rotFreqHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginVertical: Spacing.xs,
    },
    rotWeekdayRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      gap: 4,
      marginBottom: Spacing.sm,
    },
    rotDayChip: {
      flex: 1,
      borderWidth: 1,
      borderRadius: 8,
      paddingVertical: 8,
      alignItems: "center",
    },
    rotDayChipText: { fontSize: 12, fontWeight: "600" },
    errorText: { fontSize: 13, marginVertical: Spacing.sm },
    ctaContainer: {
      paddingHorizontal: Spacing.xxl,
      paddingTop: Spacing.md,
      backgroundColor: colors.background,
    },
    ctaButton: { borderRadius: 14, paddingVertical: 18, alignItems: "center" },
    ctaText: { ...Typography.body1, fontSize: 16 },
  });
