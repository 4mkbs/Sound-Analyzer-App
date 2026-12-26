// Colours of audio equipment: a silver console, the lit dial and red needle of
// a VU meter, and a green signal lamp. The three series colours were checked
// for contrast and colour blindness on the card colour.
export const colors = {
  page: "#D3D6D0",
  hole: "#B9BDB5",
  card: "#F4F5F1",
  edge: "#C3C7BF",
  raised: "#E3E6DF",
  track: "#DADDD5",
  line: "#D5D8D0",
  text: "#1C1F1D",
  textSoft: "#4E544F",
  onButton: "#FFFFFF",
  accent: "#1F7A55",
  accentText: "#17654A",
  button: "#1B6B4B",
  record: "#C2321A",
  low: "#8A2F52",
  mid: "#C07A00",
  high: "#1F7A55",
  dial: "#F8E3A1",
  dialEdge: "#DDBF6A",
  dialInk: "#33290F",
  needle: "#C2321A",
};

/** Always shown with an icon and a word, never as colour alone. */
export const statusStyle = {
  good: { color: "#1B7A50", icon: "checkmark-circle" },
  warning: { color: "#946000", icon: "alert-circle" },
  borderline: { color: "#946000", icon: "alert-circle" },
  serious: { color: "#B8430F", icon: "warning" },
  loud: { color: "#B8430F", icon: "close-circle" },
  critical: { color: "#B3201B", icon: "warning" },
};

export const type = {
  title: { fontSize: 34, fontWeight: "700", letterSpacing: 0.3, color: colors.text },
  heading: { fontSize: 20, fontWeight: "600", color: colors.text },
  body: { fontSize: 17, color: colors.text },
  soft: { fontSize: 15, lineHeight: 20, color: colors.textSoft },
  small: { fontSize: 13, lineHeight: 18, color: colors.textSoft },
  number: { fontVariant: ["tabular-nums"] },
};
