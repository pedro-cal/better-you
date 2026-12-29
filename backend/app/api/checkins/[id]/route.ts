import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/src/db';
import { checkins, steps, paths, goals } from '@/src/db/schema';
import { withAuth } from '@/lib/withAuth';
import { eq, and } from 'drizzle-orm';

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return withAuth(async (_, { userId }) => {
    const [owned] = await db
      .select({ id: checkins.id })
      .from(checkins)
      .innerJoin(steps, eq(steps.id, checkins.stepId))
      .innerJoin(paths, eq(paths.id, steps.pathId))
      .innerJoin(goals, and(eq(goals.id, paths.goalId), eq(goals.userId, userId)))
      .where(eq(checkins.id, id))
      .limit(1);

    if (!owned) {
      return NextResponse.json({ error: 'Not found' }, { status: 404 });
    }

    await db.delete(checkins).where(eq(checkins.id, id));
    return NextResponse.json({ data: { deleted: true, id } });
  })(req);
}
