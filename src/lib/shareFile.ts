/** All URIs shared with another app must be rooted in the export staging directory. */
export function sharedFilePath(filename: string) {
  const leaf = Array.from(filename.normalize("NFC"), (character) =>
    character.charCodeAt(0) < 32 || /[\\/:*?"<>|]/.test(character) ? "-" : character
  ).join("").trim().replace(/^\.+/, "").trim();
  return `exports/${crypto.randomUUID()}/${leaf || "archivo"}`;
}
