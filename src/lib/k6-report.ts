import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { K6_QUESTIONS, K6_RESPONSES, scoreK6 } from "./k6";

export async function createK6Report(answers: (number | null)[], context: [string, string][], date: string) {
  const result = scoreK6(answers);
  const doc = await PDFDocument.create();
  doc.setTitle("My wellbeing check-in");
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const serif = await doc.embedFont(StandardFonts.TimesRoman);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([595, 842]);
  const ink = rgb(.16, .19, .16);
  const olive = rgb(.29, .36, .26);
  const rule = rgb(.81, .84, .78);
  const line = (y: number) => page.drawLine({start: {x: 44, y}, end: {x: 551, y}, thickness: .6, color: rule});
  const write = (text: string, y: number, size = 11, font = regular, x = 44) =>
    page.drawText(text, {x, y, size, font, color: ink});
  const paragraph = (text: string, y: number) => {
    let row = "";
    for (const word of text.split(" ")) {
      const next = row ? row + " " + word : word;
      if (regular.widthOfTextAtSize(next, 11) > 497) {
        write(row, y);
        row = word;
        y -= 16;
      } else row = next;
    }
    write(row, y);
    return y - 16;
  };
  write("Manoyuti", 786, 22, serif);
  write(date, 790, 10, regular, 436);
  line(770);
  write("Your wellbeing check-in", 721, 34, serif);
  page.drawRectangle({x: 44, y: 620, width: 507, height: 77, color: rgb(.90, .93, .87)});
  write("K6 score", 668, 12, bold, 61);
  write("Past 30 days", 644, 11, regular, 61);
  page.drawText(result.score + " / 24", {x: 409, y: 644, size: 32, font: serif, color: olive});
  let y = paragraph(result.explanation, 593) - 8;
  y = paragraph("This screening score does not diagnose a condition or assess immediate safety. You can seek support at any score.", y) - 20;
  write("Your responses", y, 19, serif);
  for (const [i, question] of K6_QUESTIONS.entries()) {
    y -= 27;
    write(question, y);
    write(K6_RESPONSES.find(option => option.value === answers[i])!.label, y, 11, bold, 436);
    line(y - 8);
  }
  if (context.length) {
    y -= 44;
    write("Optional context", y, 18, serif);
    for (const [label, value] of context) {
      y -= 18;
      write(label, y, 10);
      write(value, y, 10, regular, 395);
    }
  }
  line(73);
  write("Private copy · Kessler Psychological Distress Scale (K6)", 54, 9, bold);
  write("Kessler et al. (2003), Archives of General Psychiatry, 60(2), 184–189. © Ronald C. Kessler, PhD.", 38, 9);
  return doc.save();
}
