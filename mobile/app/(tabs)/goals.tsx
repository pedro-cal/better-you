import React, { useState, useCallback } from "react";
import {
  StyleSheet,
  ScrollView,
  View,
  ActivityIndicator,
  TouchableOpacity,
  RefreshControl,
} from "react-native";
import { useRouter } from "expo-router";
import { useFocusEffect } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/src/contexts/ThemeContext";
import { TabSelector, ActiveGoalsSection } from "@/components/goals";
import { BottomNav } from "@/components/navigation";
import { LandscapeHeader } from "@/components/LandscapeHeader";
import { mockQuotes } from "@/data/mockData";
import { useGoals, toGoal } from "@/src/features/goals/useGoals";
import { useJourneys, toJourneyAsGoal } from "@/src/features/goals/useJourneys";

const TABS = [
  { id: "goals", label: "GOALS" },
  { id: "journeys", label: "JOURNEYS" },
];

export default function GoalsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [activeTab, setActiveTab] = useState("goals");
  const {
    data: apiGoals = [],
    isLoading: goalsLoading,
    isRefetching: goalsRefetching,
    refetch: refetchGoals,
  } = useGoals();
  const {
    data: apiJourneys = [],
    isLoading: journeysLoading,
    isRefetching: journeysRefetching,
    refetch: refetchJourneys,
  } = useJourneys();

  useFocusEffect(
    useCallback(() => {
      refetchGoals();
      refetchJourneys();
    }, [refetchGoals, refetchJourneys]),
  );

  const isLoading = goalsLoading || journeysLoading;

  const visibleGoals = apiGoals
    .filter((g) => g.journeyId === null && ["active", "queued", "draft"].includes(g.state))
    .map(toGoal);

  const inactiveGoals = apiGoals
    .filter((g) => g.journeyId === null && ["paused", "completed", "abandoned"].includes(g.state))
    .map(toGoal);

  const visibleJourneys = apiJourneys.filter((j) => j.state !== "archived").map(toJourneyAsGoal);

  const handleNavPress = (item: string) => {
    switch (item) {
      case "goals":
        break;
      case "act":
        router.push("/(tabs)");
        break;
      case "metrics":
        router.push("/(tabs)/metrics");
        break;
      case "social":
        router.push("/community" as never);
        break;
      default:
        console.log(`Navigation to ${item} not yet implemented`);
    }
  };

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <ScrollView
        style={styles.scrollView}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={goalsRefetching || journeysRefetching}
            onRefresh={() => {
              void Promise.all([refetchGoals(), refetchJourneys()]);
            }}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        <LandscapeHeader quote={mockQuotes.goals.quote} quoteAuthor={mockQuotes.goals.author} />
        <TabSelector tabs={TABS} activeTab={activeTab} onTabChange={setActiveTab} />
        {isLoading ? (
          <ActivityIndicator style={styles.loader} color={colors.primary} />
        ) : activeTab === "journeys" ? (
          <ActiveGoalsSection goals={visibleJourneys} sectionTitle="Active Journeys" />
        ) : (
          <>
            <ActiveGoalsSection goals={visibleGoals} />
            {inactiveGoals.length > 0 && (
              <ActiveGoalsSection
                goals={inactiveGoals}
                sectionTitle="Inactive Goals"
                countLabel="INACTIVE"
                dotColor={colors.textTertiary}
              />
            )}
          </>
        )}
      </ScrollView>
      <TouchableOpacity
        style={[styles.fab, { backgroundColor: colors.primary }]}
        onPress={() =>
          router.push(activeTab === "journeys" ? "/goals/new-journey" : "/goals/new-custom")
        }
        activeOpacity={0.85}
      >
        <Ionicons name="add" size={26} color={colors.background} />
      </TouchableOpacity>
      <BottomNav activeItem="goals" onItemPress={handleNavPress} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollView: { flex: 1 },
  scrollContent: { paddingBottom: 120 },
  loader: { marginTop: 40 },
  fab: {
    position: "absolute",
    bottom: 88,
    right: 24,
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
    elevation: 6,
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    zIndex: 10,
  },
});
