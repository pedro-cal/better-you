import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq, gte, inArray } from 'drizzle-orm';
import { db } from '@/src/db';
import { checkins, goals, paths, steps } from '@/src/db/schema';
import { withAuth } from '@/lib/withAuth';

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withAuth(async (request, { userId }) => {
    const [goal] = await db
      .select()
      .from(goals)
      .where(and(eq(goals.id, id), eq(goals.userId, userId)))
      .limit(1);

    if (!goal) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    const goalPaths = await db.select({ id: paths.id }).from(paths).where(eq(paths.goalId, id));
    if (goalPaths.length === 0) {
      return NextResponse.json({
        data: {
          goalId: id,
          startDate: goal.startDate,
          targetDate: goal.targetDate,
          checkins: [],
        },
      });
    }

    const pathIds = goalPaths.map((p) => p.id);
    const goalSteps = await db
      .select({ id: steps.id, title: steps.title })
      .from(steps)
      .where(inArray(steps.pathId, pathIds));

    if (goalSteps.length === 0) {
      return NextResponse.json({
        data: {
          goalId: id,
          startDate: goal.startDate,
          targetDate: goal.targetDate,
          checkins: [],
        },
      });
    }

    const stepIds = goalSteps.map((s) => s.id);
    const stepTitleById = new Map(goalSteps.map((s) => [s.id, s.title]));

    const { searchParams } = new URL(request.url);
    const includeAll = searchParams.get('all') === 'true';

    const conditions = [inArray(checkins.stepId, stepIds)];
    if (!includeAll && goal.startDate) {
      conditions.push(gte(checkins.date, goal.startDate));
    }

    const rows = await db
      .select()
      .from(checkins)
      .where(and(...conditions))
      .orderBy(desc(checkins.date), desc(checkins.createdAt));

    const enriched = rows.map((row) => ({
      ...row,
      stepTitle: stepTitleById.get(row.stepId) ?? 'Step',
    }));

    return NextResponse.json({
      data: {
        goalId: id,
        startDate: goal.startDate,
        targetDate: goal.targetDate,
        checkins: enriched,
      },
    });
  })(req);
}
