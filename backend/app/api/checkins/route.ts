import { NextResponse } from 'next/server';
import { db } from '@/src/db';
import { checkins, steps, paths, goals, activitySignals } from '@/src/db/schema';
import { withAuth } from '@/lib/withAuth';
import { eq, and } from 'drizzle-orm';
import { CreateCheckinSchema } from '@better-you/shared';

export const POST = withAuth(async (req, { userId }) => {
  const body = await req.json().catch(() => null);
  const parsed = CreateCheckinSchema.safeParse(body);

  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.message }, { status: 400 });
  }

  const { stepId, date, status, difficulty, mood, logText } = parsed.data;

  // Verify ownership: step → path → goal → user
  const [owned] = await db
    .select({ stepId: steps.id, type: steps.type, domain: goals.domain })
    .from(steps)
    .innerJoin(paths, eq(paths.id, steps.pathId))
    .innerJoin(goals, and(eq(goals.id, paths.goalId), eq(goals.userId, userId)))
    .where(eq(steps.id, stepId))
    .limit(1);

  if (!owned) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  // Idempotent upsert by (step_id, date); existing records are immutable (no update)
  const existing = await db
    .select()
    .from(checkins)
    .where(and(eq(checkins.stepId, stepId), eq(checkins.date, date)))
    .limit(1);

  if (existing.length > 0) {
    return NextResponse.json({ data: existing[0] }, { status: 200 });
  }

  // One-time steps can only be marked done once across all dates (idempotent)
  if (owned.type === 'one_time' && status === 'done') {
    const [alreadyDone] = await db
      .select()
      .from(checkins)
      .where(and(eq(checkins.stepId, stepId), eq(checkins.status, 'done')))
      .limit(1);

    if (alreadyDone) {
      return NextResponse.json({ data: alreadyDone }, { status: 200 });
    }
  }

  const [created] = await db
    .insert(checkins)
    .values({ stepId, date, status, difficulty, mood, logText })
    .returning();

  if (status === 'done') {
    await db.insert(activitySignals).values({
      userId,
      domain: owned.domain,
      type: 'checkin',
      summary: `Someone completed a step in ${owned.domain}`,
    });
  }

  return NextResponse.json({ data: created }, { status: 201 });
});

export const GET = withAuth(async (req, { userId }) => {
  const { searchParams } = new URL(req.url);
  const stepId = searchParams.get('stepId');
  const dateFrom = searchParams.get('dateFrom');
  const dateTo = searchParams.get('dateTo');

  // Build a subquery to only return checkins belonging to this user
  const conditions = [eq(goals.userId, userId)];
  if (stepId) conditions.push(eq(steps.id, stepId));

  const rows = await db
    .select({ checkin: checkins })
    .from(checkins)
    .innerJoin(steps, eq(steps.id, checkins.stepId))
    .innerJoin(paths, eq(paths.id, steps.pathId))
    .innerJoin(goals, and(eq(goals.id, paths.goalId), eq(goals.userId, userId)))
    .where(and(...conditions));

  let result = rows.map((r) => r.checkin);

  if (dateFrom) result = result.filter((c) => c.date >= dateFrom);
  if (dateTo) result = result.filter((c) => c.date <= dateTo);

  return NextResponse.json({ data: result });
});
