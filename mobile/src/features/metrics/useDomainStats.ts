import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/src/lib/apiClient";
import {
  useGoals,
  computeGoalTemperature,
  type GoalCheckinsResponse,
} from "@/src/features/goals/useGoals";
import type { LifeDomain, DomainStats, AllDomainStats } from "@better-you/shared";

const LIFE_DOMAINS: LifeDomain[] = [
  "BODY",
  "MIND",
  "SOCIAL",
  "WORK",
  "MONEY",
  "SERVICE",
  "SPIRITUALITY",
];

export interface DomainPlanningItem {
  domain: LifeDomain;
  active: number;
  paused: number;
  queued: number;
  total: number;
}

export interface RealDomainStatsResult {
  domainStats: DomainStats[];
  allStats: AllDomainStats;
  planning: DomainPlanningItem[];
}

export function useDomainStats() {
  const goalsQuery = useGoals();
  const allGoals = goalsQuery.data ?? [];
  const activeGoals = allGoals.filter((g) => g.state === "active");

  const statsQuery = useQuery({
    queryKey: ["domain-stats", allGoals.map((g) => `${g.id}:${g.state}`)],
    queryFn: async (): Promise<RealDomainStatsResult> => {
      const checkinsByGoal = await Promise.all(
        activeGoals.map(async (g) => {
          const res = await apiFetch<GoalCheckinsResponse>(`/api/goals/${g.id}/checkins`);
          return { goal: g, checkins: res.data.checkins };
        }),
      );

      let totalDone = 0;
      let totalCheckins = 0;
      let totalOnTrack = 0;
      let totalDrifting = 0;
      let totalAtRisk = 0;

      const byDomain = new Map<
        LifeDomain,
        {
          activeGoals: number;
          done: number;
          total: number;
          onTrack: number;
          drifting: number;
          atRisk: number;
        }
      >();

      for (const { goal, checkins } of checkinsByGoal) {
        const entry = byDomain.get(goal.domain) ?? {
          activeGoals: 0,
          done: 0,
          total: 0,
          onTrack: 0,
          drifting: 0,
          atRisk: 0,
        };

        entry.activeGoals += 1;

        const doneCount = checkins.filter((c) => c.status === "done").length;
        entry.done += doneCount;
        entry.total += checkins.length;
        totalDone += doneCount;
        totalCheckins += checkins.length;

        const lastDate = checkins[0]?.date ?? null;
        const temp = computeGoalTemperature(lastDate);

        if (temp.status === "on-track") {
          entry.onTrack += 1;
          totalOnTrack += 1;
        } else if (temp.status === "drifting") {
          entry.drifting += 1;
          totalDrifting += 1;
        } else {
          entry.atRisk += 1;
          totalAtRisk += 1;
        }

        byDomain.set(goal.domain, entry);
      }

      const domainStats: DomainStats[] = LIFE_DOMAINS.map((d) => {
        const e = byDomain.get(d);
        if (!e) {
          return {
            domain: d,
            activeGoals: 0,
            completionPercentage: 0,
            onTrack: 0,
            drifting: 0,
            atRisk: 0,
          };
        }
        return {
          domain: d,
          activeGoals: e.activeGoals,
          completionPercentage: e.total > 0 ? Math.round((e.done / e.total) * 100) : 0,
          onTrack: e.onTrack,
          drifting: e.drifting,
          atRisk: e.atRisk,
        };
      });

      const planning: DomainPlanningItem[] = LIFE_DOMAINS.map((domain) => {
        const domainGoals = allGoals.filter((g) => g.domain === domain);
        const active = domainGoals.filter((g) => g.state === "active").length;
        const paused = domainGoals.filter((g) => g.state === "paused").length;
        const queued = domainGoals.filter(
          (g) => g.state === "queued" || g.state === "draft",
        ).length;
        return {
          domain,
          active,
          paused,
          queued,
          total: active + paused + queued,
        };
      });

      const allStats: AllDomainStats = {
        totalActiveGoals: activeGoals.length,
        overallCompletion: totalCheckins > 0 ? Math.round((totalDone / totalCheckins) * 100) : 0,
        onTrack: totalOnTrack,
        drifting: totalDrifting,
        atRisk: totalAtRisk,
      };

      return { domainStats, allStats, planning };
    },
    enabled: !goalsQuery.isLoading,
  });

  return {
    domainStats: statsQuery.data?.domainStats ?? [],
    allStats: statsQuery.data?.allStats ?? {
      totalActiveGoals: 0,
      overallCompletion: 0,
      onTrack: 0,
      drifting: 0,
      atRisk: 0,
    },
    planning: statsQuery.data?.planning ?? [],
    isLoading: goalsQuery.isLoading || statsQuery.isLoading,
    refetch: async () => {
      await goalsQuery.refetch();
      await statsQuery.refetch();
    },
  };
}
