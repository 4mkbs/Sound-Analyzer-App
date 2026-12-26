// Dark, layered like iOS: black page, raised cards. Text colours have at least
// 7:1 contrast on cards. The three series colours were checked for colour
// blindness on the card colour.
export const colors = {
  page: "#000000",
  card: "#1C1C1E",
  raised: "#2C2C2E",
  line: "#38383A",
  text: "#FFFFFF",
  textSoft: "#AEAEB2",
  accent: "#3987E5",
  accentText: "#7AB6FF",
  button: "#2468C8",
  record: "#D92D20",
  low: "#3987E5",
  mid: "#D95926",
  high: "#199E70",
};

/** Always shown with an icon and a word, never as colour alone. */
export const statusStyle = {
  good: { color: "#30C463", icon: "checkmark-circle" },
  warning: { color: "#F2B807", icon: "alert-circle" },
  borderline: { color: "#F2B807", icon: "alert-circle" },
  serious: { color: "#FF9544", icon: "warning" },
  loud: { color: "#FF9544", icon: "close-circle" },
  critical: { color: "#FF6961", icon: "warning" },
};

export const type = {
  title: { fontSize: 34, fontWeight: "700", letterSpacing: 0.3, color: colors.text },
  heading: { fontSize: 20, fontWeight: "600", color: colors.text },
  body: { fontSize: 17, color: colors.text },
  soft: { fontSize: 15, lineHeight: 20, color: colors.textSoft },
  small: { fontSize: 13, lineHeight: 18, color: colors.textSoft },
  number: { fontVariant: ["tabular-nums"] },
};
