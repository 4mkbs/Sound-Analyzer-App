import Ionicons from "@expo/vector-icons/Ionicons";
import * as Haptics from "expo-haptics";
import { createContext, useContext, useRef } from "react";
import {
  Animated,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { colors, glass, statusStyle, type } from "../lib/theme";

const WIDE = 900;

/** Height of the glass bar that covers the bottom of every screen. */
export const BottomInset = createContext(0);

export function tapFeedback() {
  if (Platform.OS !== "web") Haptics.selectionAsync();
}

/** Scrolling page with a large title. Wide windows show two columns. */
export function Screen({ title, left, right }) {
  const wide = useWindowDimensions().width >= WIDE;
  const paddingBottom = useContext(BottomInset) + 24;
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.screenContent, wide && styles.screenWide, { paddingBottom }]}
      showsVerticalScrollIndicator={false}
    >
      <Text style={type.title} role="heading" aria-level={1}>
        {title}
      </Text>
      <View style={wide ? styles.columns : styles.stack}>
        <View style={[styles.stack, wide && styles.column]}>{left}</View>
        {right ? (
          <View style={[styles.stack, wide && styles.column]}>{right}</View>
        ) : null}
      </View>
    </ScrollView>
  );
}

export function Card({ title, value, note, children }) {
  return (
    <View style={styles.card}>
      {title ? (
        <View style={styles.cardHeader}>
          <Text style={[type.heading, styles.shrink]} role="heading" aria-level={2}>
            {title}
          </Text>
          {value ? <Text style={[type.soft, type.number]}>{value}</Text> : null}
        </View>
      ) : null}
      {children}
      {note ? <Text style={type.small}>{note}</Text> : null}
    </View>
  );
}

/** Numbers in equal columns: [{ label, value, unit }] */
export function Stats({ items, columns = 3 }) {
  return (
    <View style={styles.stats}>
      {items.map(({ label, value, unit }) => (
        <View key={label} style={[styles.stat, { width: `${100 / columns}%` }]}>
          <Text style={type.small}>{label}</Text>
          <Text style={styles.statValue} numberOfLines={1}>
            {value ?? "–"}
            {value != null && unit ? <Text style={type.small}> {unit}</Text> : null}
          </Text>
        </View>
      ))}
    </View>
  );
}

export function StatusLabel({ status, children }) {
  const { color, icon } = statusStyle[status];
  return (
    <View style={styles.row}>
      <Ionicons name={icon} size={18} color={color} />
      <Text style={type.body}>{children}</Text>
    </View>
  );
}

export function Button({ icon, label, onPress, tone = "raised", disabled, compact, accessibilityLabel }) {
  const scale = useRef(new Animated.Value(1)).current;
  const ink = tone === "raised" ? colors.text : colors.onButton;
  const spring = (toValue) =>
    Animated.spring(scale, {
      toValue,
      speed: 40,
      bounciness: 4,
      useNativeDriver: Platform.OS !== "web",
    }).start();
  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable
        role="button"
        aria-label={accessibilityLabel ?? label}
        aria-disabled={disabled}
        disabled={disabled}
        onPressIn={() => spring(0.96)}
        onPressOut={() => spring(1)}
        onPress={() => {
          tapFeedback();
          onPress();
        }}
        style={[
          styles.button,
          compact && styles.buttonCompact,
          { backgroundColor: colors[tone] },
          disabled && styles.disabled,
        ]}
      >
        {icon ? <Ionicons name={icon} size={20} color={ink} /> : null}
        {label ? <Text style={[styles.buttonText, { color: ink }]}>{label}</Text> : null}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  screenContent: {
    width: "100%",
    maxWidth: 560,
    alignSelf: "center",
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 16,
  },
  screenWide: { maxWidth: 1120 },
  columns: { flexDirection: "row", gap: 16, alignItems: "flex-start" },
  column: { flex: 1, minWidth: 0 },
  stack: { gap: 16 },
  card: { ...glass, borderRadius: 24, padding: 16, gap: 12 },
  cardHeader: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 12,
  },
  shrink: { flexShrink: 1 },
  stats: { flexDirection: "row", flexWrap: "wrap", rowGap: 14 },
  stat: { gap: 2 },
  statValue: { fontSize: 22, fontWeight: "600", color: colors.text, ...type.number },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  button: {
    minHeight: 50,
    paddingHorizontal: 20,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.edge,
    borderTopColor: colors.edgeTop,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  buttonCompact: { minHeight: 44, minWidth: 44, paddingHorizontal: 14, borderRadius: 12 },
  buttonText: { fontSize: 17, fontWeight: "600" },
  disabled: { opacity: 0.45 },
});
