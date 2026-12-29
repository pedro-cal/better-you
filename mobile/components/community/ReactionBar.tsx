import React, { useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import EmojiPicker, { type EmojiType } from "rn-emoji-keyboard";
import { REACTION_EMOJIS, type ApiReactionSummary } from "@better-you/shared";
import { useTheme } from "@/src/contexts/ThemeContext";
import { useToggleReaction } from "@/src/features/community/useCommunity";

interface ReactionBarProps {
  postId: string;
  reactions?: ApiReactionSummary[];
}

export function ReactionBar({ postId, reactions = [] }: ReactionBarProps) {
  const { colors } = useTheme();
  const [pickerOpen, setPickerOpen] = useState(false);
  const [fullPickerOpen, setFullPickerOpen] = useState(false);
  const toggleReaction = useToggleReaction();

  const handleToggle = (emoji: string) => {
    setPickerOpen(false);
    setFullPickerOpen(false);
    if (toggleReaction.isPending) return;
    toggleReaction.mutate({ postId, emoji });
  };

  const handleEmojiPick = (emojiObject: EmojiType) => {
    handleToggle(emojiObject.emoji);
  };

  return (
    <View style={styles.wrap}>
      {pickerOpen && (
        <View
          style={[
            styles.picker,
            { backgroundColor: colors.cardBackgroundLight, borderColor: colors.border },
          ]}
        >
          {REACTION_EMOJIS.map((emoji) => {
            const active = reactions.some((r) => r.emoji === emoji && r.reactedByMe);
            return (
              <TouchableOpacity
                key={emoji}
                style={[styles.pickerItem, active && { backgroundColor: `${colors.primary}26` }]}
                onPress={() => handleToggle(emoji)}
                hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
              >
                <Text style={styles.pickerEmoji}>{emoji}</Text>
              </TouchableOpacity>
            );
          })}

          <TouchableOpacity
            style={[
              styles.moreBtn,
              { backgroundColor: colors.cardBackground, borderColor: colors.border },
            ]}
            onPress={() => {
              setPickerOpen(false);
              setFullPickerOpen(true);
            }}
            hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
          >
            <Ionicons name="add" size={16} color={colors.textSecondary} />
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.row}>
        {reactions.map((r) => (
          <TouchableOpacity
            key={r.emoji}
            style={[
              styles.pill,
              {
                backgroundColor: r.reactedByMe ? `${colors.primary}22` : colors.cardBackgroundLight,
                borderColor: r.reactedByMe ? colors.primary : colors.border,
              },
            ]}
            onPress={() => handleToggle(r.emoji)}
            hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
          >
            <Text style={styles.pillEmoji}>{r.emoji}</Text>
            <Text
              style={[
                styles.pillCount,
                { color: r.reactedByMe ? colors.primary : colors.textSecondary },
              ]}
            >
              {r.count}
            </Text>
          </TouchableOpacity>
        ))}

        <TouchableOpacity
          style={[
            styles.addBtn,
            {
              backgroundColor: pickerOpen ? `${colors.primary}22` : colors.cardBackgroundLight,
              borderColor: pickerOpen ? colors.primary : colors.border,
            },
          ]}
          onPress={() => setPickerOpen((o) => !o)}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
        >
          <Ionicons
            name={pickerOpen ? "close" : "happy-outline"}
            size={14}
            color={pickerOpen ? colors.primary : colors.textTertiary}
          />
        </TouchableOpacity>
      </View>

      <EmojiPicker
        open={fullPickerOpen}
        onClose={() => setFullPickerOpen(false)}
        onEmojiSelected={handleEmojiPick}
        enableSearchBar
        enableRecentlyUsed
        theme={{
          backdrop: "rgba(0,0,0,0.5)",
          knob: colors.border,
          container: colors.cardBackground,
          header: colors.textPrimary,
          skinTonesContainer: colors.cardBackgroundLight,
          category: {
            icon: colors.textSecondary,
            iconActive: colors.primary,
            container: colors.cardBackground,
            containerActive: `${colors.primary}22`,
          },
          search: {
            text: colors.textPrimary,
            placeholder: colors.textTertiary,
            icon: colors.textSecondary,
            background: colors.cardBackgroundLight,
          },
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "flex-end",
    gap: 6,
  },
  picker: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 6,
    paddingVertical: 3,
    gap: 2,
  },
  pickerItem: {
    borderRadius: 12,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  pickerEmoji: { fontSize: 16 },
  moreBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 2,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    justifyContent: "flex-end",
    gap: 6,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 7,
    paddingVertical: 3,
    gap: 3,
  },
  pillEmoji: { fontSize: 12 },
  pillCount: { fontSize: 11, fontWeight: "600" },
  addBtn: {
    width: 26,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
