import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/src/lib/apiClient";
import type {
  LifeDomain,
  DomainStats,
  AllDomainStats,
  ApiCheckin,
  ApiStep,
} from "@better-you/shared";
import type { ApiGoal } from "@better-you/shared";
import type { Goal, GoalStatus, EngagementStatus } from "@/data/types";

export type { ApiGoal };

export interface GoalCheckinItem extends ApiCheckin {
  stepTitle: string;
}

export interface GoalCheckinsResponse {
  goalId: string;
  startDate: string | null;
  targetDate: string | null;
  checkins: GoalCheckinItem[];
}

const STATE_TO_STATUS: Record<string, GoalStatus> = {
  active: "ACTIVE",
  queued: "QUEUED",
  completed: "COMPLETED",
  paused: "PAUSED",
  draft: "QUEUED",
  abandoned: "PAUSED",
  archived: "COMPLETED",
};

const LIFE_DOMAINS: LifeDomain[] = [
  "BODY",
  "MIND",
  "SOCIAL",
  "WORK",
  "MONEY",
  "SERVICE",
  "SPIRITUALITY",
];

export function daysSinceIsoDate(isoDate: string | null | undefined): number | null {
  if (!isoDate) return null;
  const target = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date();
  const todayUtc = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Math.max(0, Math.floor((todayUtc - target.getTime()) / (24 * 60 * 60 * 1000)));
}

export function formatRelativeDays(isoDate: string | null | undefined): string {
  const days = daysSinceIsoDate(isoDate);
  if (days === null) return "Never";
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return `${days}d ago`;
}

export function computeGoalTemperature(lastCheckinDate: string | null | undefined): {
  status: EngagementStatus;
  label: string;
} {
  const days = daysSinceIsoDate(lastCheckinDate);
  if (days === null) return { status: "at-risk", label: "Cold" };
  if (days <= 3) return { status: "on-track", label: "Warm" };
  if (days <= 10) return { status: "drifting", label: "Cooling" };
  return { status: "at-risk", label: "Cold" };
}

export function toGoal(g: ApiGoal): Goal {
  return {
    id: g.id,
    title: g.title,
    domain: g.domain,
    status: STATE_TO_STATUS[g.state] ?? "QUEUED",
    progress: 0,
    startDate: g.startDate ?? g.activatedAt ?? undefined,
    targetDate: g.targetDate ?? undefined,
  };
}

export function computeDomainStats(goals: ApiGoal[]): DomainStats[] {
  const active = goals.filter((g) => g.state === "active");
  return LIFE_DOMAINS.map((domain) => {
    const n = active.filter((g) => g.domain === domain).length;
    return { domain, activeGoals: n, completionPercentage: 0, onTrack: n, drifting: 0, atRisk: 0 };
  }).filter((s) => s.activeGoals > 0);
}

export function computeAllStats(goals: ApiGoal[]): AllDomainStats {
  const n = goals.filter((g) => g.state === "active").length;
  return { totalActiveGoals: n, overallCompletion: 0, onTrack: n, drifting: 0, atRisk: 0 };
}

export function useGoals() {
  return useQuery({
    queryKey: ["goals"],
    queryFn: () => apiFetch<ApiGoal[]>("/api/goals").then((r) => r.data),
  });
}

export function useGoalCheckins(goalId: string, enabled = true) {
  return useQuery({
    queryKey: ["goals", goalId, "checkins"],
    queryFn: () =>
      apiFetch<GoalCheckinsResponse>(`/api/goals/${goalId}/checkins`).then((r) => r.data),
    enabled: !!goalId && enabled,
  });
}

export function useGoalSteps(goalId: string, enabled = true) {
  return useQuery({
    queryKey: ["goals", goalId, "steps"],
    queryFn: () => apiFetch<ApiStep[]>(`/api/goals/${goalId}/steps`).then((r) => r.data),
    enabled: !!goalId && enabled,
  });
}
