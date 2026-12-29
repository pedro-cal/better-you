import { inArray } from 'drizzle-orm';
import { REACTION_EMOJIS, type ApiReactionSummary, type ReactionEmoji } from '@better-you/shared';
import { db } from '@/src/db';
import { postReactions } from '@/src/db/schema';

const EMOJI_ORDER = new Map<string, number>(REACTION_EMOJIS.map((e, i) => [e, i]));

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
    if (!EMOJI_ORDER.has(row.emoji)) continue;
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
        emoji: emoji as ReactionEmoji,
        count: data.count,
        reactedByMe: data.reactedByMe,
      }))
      .sort((a, b) => (EMOJI_ORDER.get(a.emoji) ?? 99) - (EMOJI_ORDER.get(b.emoji) ?? 99));
    result.set(postId, list);
  }

  return result;
}
