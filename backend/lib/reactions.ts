import { inArray } from 'drizzle-orm';
import type { ApiReactionSummary } from '@better-you/shared';
import { db } from '@/src/db';
import { postReactions } from '@/src/db/schema';

export async function getReactionsByPostIds(
  postIds: string[],
  userId: string,
): Promise<Map<string, ApiReactionSummary[]>> {
  const result = new Map<string, ApiReactionSummary[]>();
  if (postIds.length === 0) return result;

  const rows = await db
    .select({
      postId: postReactions.postId,
      userId: postReactions.userId,
      emoji: postReactions.emoji,
    })
    .from(postReactions)
    .where(inArray(postReactions.postId, postIds));

  const perPost = new Map<string, Map<string, { count: number; reactedByMe: boolean }>>();

  for (const row of rows) {
    let emojiMap = perPost.get(row.postId);
    if (!emojiMap) {
      emojiMap = new Map();
      perPost.set(row.postId, emojiMap);
    }
    const entry = emojiMap.get(row.emoji) ?? { count: 0, reactedByMe: false };
    entry.count += 1;
    if (row.userId === userId) entry.reactedByMe = true;
    emojiMap.set(row.emoji, entry);
  }

  for (const [postId, emojiMap] of perPost.entries()) {
    const list: ApiReactionSummary[] = Array.from(emojiMap.entries())
      .map(([emoji, data]) => ({
        emoji,
        count: data.count,
        reactedByMe: data.reactedByMe,
      }))
      .sort((a, b) => b.count - a.count || a.emoji.localeCompare(b.emoji));
    result.set(postId, list);
  }

  return result;
}
