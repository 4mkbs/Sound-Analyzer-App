import { printToFileAsync } from "expo-print";
import { shareAsync } from "expo-sharing";

/** Makes a PDF and opens the share sheet. */
export async function savePdf(html) {
  const { uri } = await printToFileAsync({ html });
  await shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf" });
}
