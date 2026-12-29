import { NextRequest, NextResponse } from 'next/server';
import { and, eq } from 'drizzle-orm';
import { ToggleReactionSchema } from '@better-you/shared';
import { db } from '@/src/db';
import { postReactions, posts } from '@/src/db/schema';
import { withAuth } from '@/lib/withAuth';
import { getReactionsByPostIds } from '@/lib/reactions';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id: postId } = await params;
  return withAuth(async (request, { userId }) => {
    const body = await request.json().catch(() => null);
    const parsed = ToggleReactionSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.message }, { status: 400 });
    }

    const [post] = await db
      .select({ id: posts.id })
      .from(posts)
      .where(eq(posts.id, postId))
      .limit(1);

    if (!post) {
      return NextResponse.json({ error: 'Post not found' }, { status: 404 });
    }

    const { emoji } = parsed.data;
    const [existing] = await db
      .select({ id: postReactions.id })
      .from(postReactions)
      .where(
        and(
          eq(postReactions.postId, postId),
          eq(postReactions.userId, userId),
          eq(postReactions.emoji, emoji),
        ),
      )
      .limit(1);

    let reacted: boolean;
    if (existing) {
      await db.delete(postReactions).where(eq(postReactions.id, existing.id));
      reacted = false;
    } else {
      await db.insert(postReactions).values({ postId, userId, emoji });
      reacted = true;
    }

    const reactionsMap = await getReactionsByPostIds([postId], userId);
    return NextResponse.json({
      data: {
        postId,
        emoji,
        reacted,
        reactions: reactionsMap.get(postId) ?? [],
      },
    });
  })(req);
}
