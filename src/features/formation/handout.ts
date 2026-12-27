import { jsPDF } from "jspdf";
import {
  dateLabel,
  destinations,
  detail,
  reference,
  resourceFor,
  stepDays,
  type Catalog,
  type Draft,
  type Lang,
  type Sermon,
} from "./model";

export type SheetProps = {
  draft: Draft;
  group: string;
  catalog: Catalog | null;
  lang: Lang;
  sermon: Sermon | null;
};

export function handout({ draft, group, catalog, lang, sermon }: SheetProps, images: string[]) {
  const es = lang === "es";
  const doc = new jsPDF({ unit: "pt", format: "letter", compress: true });
  const purple = "#4f40bd",
    dark = "#202a22",
    muted = "#51594e";
  const tidy = (v: string) => v.replace(/\s+/g, " ").trim();
  doc.setProperties({ title: tidy(draft.title), author: "Tchurch" });
  let image = 0;
  draft.weeks.forEach((week, i) => {
    if (i) doc.addPage();
    const entry = resourceFor(week, catalog);
    const gold = Boolean(entry);
    const accent = gold ? "#f1c948" : purple;
    const weekName = (es ? "Semana " : "Week ") + (i + 1);
    const links = destinations(week, catalog, lang, sermon);
    doc.setFillColor(accent).rect(0, 0, 612, 67, "F");
    doc
      .setFont("helvetica", "bold")
      .setTextColor(gold ? dark : "#ffffff")
      .setFontSize(26)
      .text(gold ? "VARONES" : "Tchurch", 42, 42);
    if (gold) doc.setFontSize(11).text("con Isaac Soto", 179, 41);
    doc.setFontSize(12).text(weekName, 570, 40, { align: "right" });
    let y = 95;
    const add = (text: string, size: number, font: string, style: string, color: string, max = 528) => {
      if (!text) return;
      doc.setFont(font, style).setFontSize(size).setTextColor(color);
      const lines: string[] = doc.splitTextToSize(tidy(text), max);
      for (const line of lines) {
        if (y + size > 746) {
          doc.addPage();
          y = 52;
        }
        doc.text(line, 42, y);
        y += size * 1.24;
      }
      y += 6;
    };
    add(group + " · " + dateLabel(stepDays(draft.firstDay, i * 7), lang), 12, "helvetica", "bold", muted);
    add(draft.title + (draft.title === week.name ? "" : " · " + week.name), 12, "helvetica", "normal", muted);
    y += 11;
    add(entry?.title || sermon?.title || reference(week, catalog) || week.name, 26, "times", "bold", dark);
    add(detail(week, catalog) || (sermon ? reference(week, catalog) : ""), 12, "helvetica", "normal", muted);
    if (links.length) {
      if (y + 176 > 740) {
        doc.addPage();
        y = 52;
      }
      const cell = 528 / links.length;
      const side = Math.min(116, cell - 10);
      doc.setDrawColor("#d8d9cd").line(42, y, 570, y);
      y += 10;
      links.forEach((link) => {
        const data = images[image++];
        if (!data || data.length < 500) throw new Error("QR_PENDING");
        const x = 42 + (cell - side) / 2 + cell * links.indexOf(link);
        doc.addImage(data, "PNG", x, y, side, side);
        doc.setFont("helvetica", "bold").setFontSize(10.5).setTextColor(dark);
        const lines = doc.splitTextToSize(link.title, cell - 8);
        doc.text(lines, x + side / 2, y + side + 10, { align: "center" });
        doc.link(x, y, side, side + 36, { url: link.url });
      });
      y += side + 52;
    }
    if (y + 68 > 746) {
      doc.addPage();
      y = 52;
    }
    add(es ? "PARA CONVERSAR" : "FOR DISCUSSION", 11, "helvetica", "bold", muted);
    add(week.question, 15, "times", "normal", dark);
    if (y + 48 < 738) {
      y += 12;
      add(es ? "NOTAS" : "NOTES", 10, "helvetica", "bold", muted);
      for (; y < 735; y += 26) doc.setDrawColor("#d6d6cc").line(42, y, 570, y);
    }
    doc.setFont("helvetica", "bold").setFontSize(10).setTextColor(purple).text("Tchurch", 42, 760);
    if (gold) doc.setTextColor(muted).text("varonespodcast.com", 570, 760, { align: "right" });
  });
  return doc.output("blob");
}
