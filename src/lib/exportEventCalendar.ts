import { Capacitor } from "@capacitor/core";
import { Directory, Encoding, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { buildEventCalendar, type CalendarEventInput } from "./eventCalendar";

export async function shareEventCalendar(event: CalendarEventInput): Promise<boolean> {
  const content = buildEventCalendar(event);
  if (!content) throw new Error("Revisa la fecha y la hora del evento.");

  return shareCalendarFile(content, "evento.ics", "Guardar evento en el calendario");
}

export async function shareCalendarFile(content: string, filename: string, dialogTitle: string): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    const file = await Filesystem.writeFile({
      directory: Directory.Cache,
      path: Date.now() + "-" + filename,
      data: content,
      encoding: Encoding.UTF8,
    });
    try {
      await Share.share({ files: [file.uri], dialogTitle });
      return true;
    } catch (error) {
      if (error instanceof Error && /cancel/i.test(error.message)) return false;
      throw error;
    }
  }

  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([content], { type: "text/calendar;charset=utf-8" }));
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  return true;
}
