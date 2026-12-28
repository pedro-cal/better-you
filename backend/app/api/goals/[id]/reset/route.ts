import { NextRequest, NextResponse } from 'next/server';
import { and, eq, gte, inArray } from 'drizzle-orm';
import { ResetGoalSchema } from '@better-you/shared';
import { db } from '@/src/db';
import { checkins, goalCycles, goals, paths, steps } from '@/src/db/schema';
import { withAuth } from '@/lib/withAuth';

function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withAuth(async (request, { userId }) => {
    const body = await request.json().catch(() => ({}));
    const parsed = ResetGoalSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.message }, { status: 400 });
    }

    const [goal] = await db
      .select()
      .from(goals)
      .where(and(eq(goals.id, id), eq(goals.userId, userId)))
      .limit(1);

    if (!goal) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const today = toIsoDate(new Date());
    const newStartDate = parsed.data.startDate ?? today;
    const newTargetDate =
      parsed.data.targetDate !== undefined ? parsed.data.targetDate : null;

    const previousStartDate =
      goal.startDate ??
      (goal.activatedAt ? toIsoDate(goal.activatedAt) : toIsoDate(goal.createdAt));

    const goalPaths = await db.select({ id: paths.id }).from(paths).where(eq(paths.goalId, id));
    const pathIds = goalPaths.map((p) => p.id);

    const goalSteps =
      pathIds.length > 0
        ? await db.select().from(steps).where(inArray(steps.pathId, pathIds))
        : [];

    const stepIds = goalSteps.map((s) => s.id);
    const cycleCheckins =
      stepIds.length > 0
        ? await db
            .select()
            .from(checkins)
            .where(
              goal.startDate
                ? and(inArray(checkins.stepId, stepIds), gte(checkins.date, goal.startDate))
                : inArray(checkins.stepId, stepIds),
            )
        : [];

    const doneCount = cycleCheckins.filter((c) => c.status === 'done').length;
    const skippedCount = cycleCheckins.filter((c) => c.status === 'skipped').length;
    const missedCount = cycleCheckins.filter((c) => c.status === 'missed').length;
    const lastCheckinDate = cycleCheckins
      .map((c) => c.date)
      .sort()
      .at(-1) ?? null;

    const stepsSnapshot = goalSteps.map((s) => ({
      id: s.id,
      title: s.title,
      type: s.type,
      cadence: s.cadence,
      estimatedMinutes: s.estimatedMinutes,
      allowedWeekdays: s.allowedWeekdays,
    }));

    const statsJson = {
      totalCheckins: cycleCheckins.length,
      doneCount,
      skippedCount,
      missedCount,
      lastCheckinDate,
    };

    const result = await db.transaction(async (tx) => {
      const [cycle] = await tx
        .insert(goalCycles)
        .values({
          goalId: goal.id,
          title: goal.title,
          startedAt: previousStartDate,
          targetDate: goal.targetDate,
          reason: parsed.data.reason ?? null,
          stepsSnapshot,
          statsJson,
        })
        .returning();

      const [updatedGoal] = await tx
        .update(goals)
        .set({
          startDate: newStartDate,
          targetDate: newTargetDate,
          updatedAt: new Date(),
        })
        .where(eq(goals.id, goal.id))
        .returning();

      return { goal: updatedGoal, cycle };
    });

    return NextResponse.json({ data: result });
  })(req);
}
