import { Platform } from "react-native";

// White frosted glass in a daytime sky. Text is navy, and the three series
// colours were checked for contrast and colour blindness on the glass.
export const colors = {
  skyTop: "#2F86DE",
  page: "#6FB6F0",
  skyBottom: "#CBE8FC",
  card: "rgba(255, 255, 255, 0.6)",
  edge: "rgba(255, 255, 255, 0.65)",
  edgeTop: "#FFFFFF",
  raised: "rgba(255, 255, 255, 0.6)",
  track: "rgba(11, 37, 69, 0.13)",
  line: "rgba(11, 37, 69, 0.16)",
  text: "#0B2545",
  textSoft: "#2F4966",
  onButton: "#FFFFFF",
  accent: "#1F66C4",
  accentText: "#0F56B3",
  button: "#1560BD",
  record: "#C62F22",
  low: "#1F66C4",
  mid: "#C2410C",
  high: "#0B7A53",
};

export const glass = {
  backgroundColor: colors.card,
  borderWidth: 1,
  borderColor: colors.edge,
  borderTopColor: colors.edgeTop,
  ...Platform.select({
    web: {
      backdropFilter: "blur(14px) saturate(130%)",
      boxShadow: "0 10px 30px rgba(20, 70, 130, 0.18)",
    },
    // Blurring many cards on every frame would slow the plots down on phones,
    // so their glass is less clear instead
    default: { backgroundColor: "rgba(255, 255, 255, 0.76)" },
  }),
};

/**
 * Always shown with an icon and a word, never as colour alone. `arc` is a
 * brighter version for the gauge, where the number carries the meaning.
 */
export const statusStyle = {
  good: { color: "#0E7A3C", arc: "#1FA85A", icon: "checkmark-circle" },
  warning: { color: "#8A5A00", arc: "#F5A300", icon: "alert-circle" },
  borderline: { color: "#8A5A00", icon: "alert-circle" },
  serious: { color: "#B3400B", arc: "#F0701E", icon: "warning" },
  loud: { color: "#B3400B", icon: "close-circle" },
  critical: { color: "#B91C1C", arc: "#DC2F2F", icon: "warning" },
};

export const type = {
  title: { fontSize: 34, fontWeight: "700", letterSpacing: 0.3, color: colors.text },
  heading: { fontSize: 20, fontWeight: "600", color: colors.text },
  body: { fontSize: 17, color: colors.text },
  soft: { fontSize: 15, lineHeight: 20, color: colors.textSoft },
  small: { fontSize: 13, lineHeight: 18, color: colors.textSoft },
  number: { fontVariant: ["tabular-nums"] },
};
