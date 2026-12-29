import React, { useState } from "react";
import { View, TouchableOpacity, StyleSheet } from "react-native";
import { Tabs, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/src/contexts/ThemeContext";
import { Drawer } from "@/components/navigation/Drawer";

export default function TabLayout() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);

  return (
    <View style={styles.container}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarStyle: { display: "none" },
        }}
      >
        <Tabs.Screen name="index" />
        <Tabs.Screen name="goals" />
        <Tabs.Screen name="metrics" />
      </Tabs>

      {/* Floating hamburger — top-left, respects safe area */}
      {!drawerOpen && (
        <>
          <TouchableOpacity
            style={[styles.menuButton, { top: insets.top + 12 }]}
            onPress={() => setDrawerOpen(true)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="menu" size={24} color={colors.textPrimary} />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.assistantButton, { top: insets.top + 12 }]}
            onPress={() => router.push("/assistant" as never)}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="sparkles-outline" size={22} color={colors.textPrimary} />
          </TouchableOpacity>
        </>
      )}

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  menuButton: {
    position: "absolute",
    left: 16,
    zIndex: 100,
    padding: 4,
  },
  assistantButton: {
    position: "absolute",
    right: 16,
    zIndex: 100,
    padding: 4,
  },
});
