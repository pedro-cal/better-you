import React, { useState, useCallback } from "react";
import {
  StyleSheet,
  ScrollView,
  View,
  ActivityIndicator,
  Text,
  RefreshControl,
} from "react-native";
import { useRouter, useFocusEffect } from "expo-router";
import { useTheme } from "@/src/contexts/ThemeContext";
import { DomainCard, DomainIcon } from "@/components/goals/DomainCard";
import { DomainGrid, buildDomainBreakdown, DOMAIN_ICONS } from "@/components/goals/DomainGrid";
import { TabSelector } from "@/components/goals/TabSelector";
import { BottomNav } from "@/components/navigation";
import { LandscapeHeader } from "@/components/LandscapeHeader";
import { getCardStyle, Spacing, Typography } from "@/constants/DesignTokens";
import { mockQuotes } from "@/data/mockData";
import { useDomainStats, type DomainPlanningItem } from "@/src/features/metrics/useDomainStats";

const TABS = [{ id: "domains", label: "DOMAINS" }];

const DOMAIN_LABELS: Record<string, string> = {
  BODY: "Body & Fitness",
  MIND: "Mind & Learning",
  SOCIAL: "Social",
  WORK: "Work & Career",
  MONEY: "Finance",
  SERVICE: "Service",
  SPIRITUALITY: "Spirituality",
};

function planningLabel(item: DomainPlanningItem): { text: string; active: boolean } {
  const parts: string[] = [];
  if (item.active > 0) parts.push(`${item.active} active`);
  if (item.paused > 0) parts.push(`${item.paused} paused`);
  if (item.queued > 0) parts.push(`${item.queued} queued`);
  if (parts.length === 0) return { text: "Unplanned", active: false };
  return { text: parts.join(" · "), active: item.active > 0 };
}

export default function MetricsScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [activeTab, setActiveTab] = useState("domains");
  const [refreshing, setRefreshing] = useState(false);
  const { domainStats, allStats, planning, isLoading, refetch } = useDomainStats();

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refetch();
    } finally {
      setRefreshing(false);
    }
  }, [refetch]);

  useFocusEffect(
    useCallback(() => {
      refetch();
    }, [refetch]),
  );

  const handleNavPress = (item: string) => {
    switch (item) {
      case "act":
        router.push("/(tabs)");
        break;
      case "goals":
        router.push("/(tabs)/goals");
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
            refreshing={refreshing}
            onRefresh={() => void handleRefresh()}
            tintColor={colors.primary}
            colors={[colors.primary]}
          />
        }
      >
        <LandscapeHeader quote={mockQuotes.metrics.quote} quoteAuthor={mockQuotes.metrics.author} />
        <TabSelector tabs={TABS} activeTab={activeTab} onTabChange={setActiveTab} />

        {activeTab === "domains" && (
          <View style={styles.content}>
            {isLoading ? (
              <ActivityIndicator style={styles.loader} color={colors.primary} />
            ) : (
              <>
                <DomainCard
                  activeGoals={allStats.totalActiveGoals}
                  completionPercentage={allStats.overallCompletion}
                  onTrack={allStats.onTrack}
                  drifting={allStats.drifting}
                  atRisk={allStats.atRisk}
                  domainBreakdown={buildDomainBreakdown(domainStats)}
                  isSummary
                />

                <View
                  style={[
                    styles.planningCard,
                    getCardStyle("medium"),
                    {
                      backgroundColor: colors.cardBackground,
                      borderColor: colors.cardBorderHighlight,
                    },
                  ]}
                >
                  <Text style={[styles.planningTitle, { color: colors.textPrimary }]}>
                    Domain Planning
                  </Text>
                  <Text style={[styles.planningSubtitle, { color: colors.textTertiary }]}>
                    {planning.filter((p) => p.total > 0).length} of {planning.length} areas planned
                  </Text>

                  <View style={styles.planningList}>
                    {planning.map((item) => {
                      const info = planningLabel(item);
                      const iconDef = DOMAIN_ICONS[item.domain];
                      return (
                        <View
                          key={item.domain}
                          style={[styles.planningRow, { borderTopColor: colors.border }]}
                        >
                          <View style={styles.planningLeft}>
                            <View style={styles.planningIcon}>
                              <DomainIcon
                                iconDef={iconDef}
                                size={16}
                                color={info.active ? colors.primary : colors.textTertiary}
                              />
                            </View>
                            <Text style={[styles.domainName, { color: colors.textPrimary }]}>
                              {DOMAIN_LABELS[item.domain] ?? item.domain}
                            </Text>
                          </View>
                          <Text
                            style={[
                              styles.planningStatus,
                              { color: info.active ? colors.primary : colors.textTertiary },
                            ]}
                          >
                            {info.text}
                          </Text>
                        </View>
                      );
                    })}
                  </View>
                </View>

                {domainStats.some((d) => d.activeGoals > 0) && (
                  <View style={styles.gridWrap}>
                    <DomainGrid
                      domainStats={domainStats.filter((d) => d.activeGoals > 0)}
                      allStats={allStats}
                    />
                  </View>
                )}
              </>
            )}
          </View>
        )}
      </ScrollView>
      <BottomNav activeItem="metrics" onItemPress={handleNavPress} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scrollView: { flex: 1 },
  scrollContent: { paddingBottom: 120 },
  content: { paddingHorizontal: 24, marginTop: 24, gap: Spacing.lg },
  loader: { marginTop: 40 },
  planningCard: { padding: Spacing.lg },
  planningTitle: { ...Typography.title3 },
  planningSubtitle: { ...Typography.body3, marginTop: 2, marginBottom: Spacing.sm },
  planningList: { marginTop: Spacing.xs },
  planningRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  planningLeft: { flexDirection: "row", alignItems: "center", gap: Spacing.sm },
  planningIcon: { width: 24, alignItems: "center", justifyContent: "center" },
  domainName: { ...Typography.body2 },
  planningStatus: { ...Typography.body3 },
  gridWrap: { marginHorizontal: -24 },
});
