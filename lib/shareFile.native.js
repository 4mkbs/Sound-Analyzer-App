import { File, Paths } from "expo-file-system";
import { shareAsync } from "expo-sharing";

/** Opens the share sheet for a file. `content` is text or bytes. */
export async function shareFile(name, content, type) {
  const file = new File(Paths.cache, name);
  file.create({ overwrite: true });
  file.write(content);
  await shareAsync(file.uri, { mimeType: type });
}
