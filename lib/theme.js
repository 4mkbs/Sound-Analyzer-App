import { Platform } from "react-native";

// Frosted glass over coloured light. The glass is tinted dark, so that white
// text and the three series colours stay readable over every light.
export const colors = {
  page: "#172650",
  card: "rgba(9, 15, 38, 0.56)",
  edge: "rgba(255, 255, 255, 0.14)",
  edgeTop: "rgba(255, 255, 255, 0.34)", // light falls from above
  raised: "rgba(255, 255, 255, 0.13)",
  line: "rgba(255, 255, 255, 0.14)",
  text: "#FFFFFF",
  textSoft: "#D3DAE8",
  accent: "#4F9CF2",
  accentText: "#8FC2FF",
  button: "#2468C8",
  record: "#D92D20",
  low: "#4F9CF2",
  mid: "#EE7440",
  high: "#22B07F",
};

export const glass = {
  backgroundColor: colors.card,
  borderWidth: 1,
  borderColor: colors.edge,
  borderTopColor: colors.edgeTop,
  // Phones skip the blur here: the lights behind the cards are already soft,
  // and blurring many cards on every frame would slow the plots down
  ...Platform.select({
    web: {
      backdropFilter: "blur(28px) saturate(150%)",
      boxShadow: "0 10px 30px rgba(0, 0, 0, 0.28)",
    },
  }),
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
