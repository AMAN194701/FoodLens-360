import type { Language } from '../i18n/locale.ts';
import {
  cookingLabels,
  dietLabels,
  durationLabels,
  mealSlotLabels,
  plannerGoalLabels,
} from '../../../shared/planner.ts';
import type { MealPlan } from '../../../shared/planner.ts';
import { localizePlannedMeal, localizeSafetyCopy } from '../../../shared/planner-i18n.ts';

export const plannerPdfFilename = 'FoodLens360-Weekly-Meal-Plan.pdf';

const A4_PT_WIDTH = 595.28;
const A4_PT_HEIGHT = 841.89;
const CANVAS_WIDTH = 1240;
const CANVAS_HEIGHT = 1754;
const MARGIN_X = 72;
const CONTENT_WIDTH = CANVAS_WIDTH - MARGIN_X * 2;
const FONT_STACK = '"Noto Sans Gujarati", "Kohinoor Gujarati", "Gujarati Sangam MN", "Noto Sans Devanagari", "Kohinoor Devanagari", "Devanagari Sangam MN", Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif';

function pdfStringLiteral(text: string): string {
  if (/^[\x20-\x7E]*$/.test(text)) {
    return `(${text.replace(/[()\\]/g, '\\$&')})`;
  }
  const hex: string[] = ['FEFF'];
  for (let i = 0; i < text.length; i++) {
    hex.push(text.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0'));
  }
  return `<${hex.join('')}>`;
}

/** Encode one or more raw JPEG images into a valid multi-page A4 %PDF-1.4 binary. */
export function buildPdfFromJpegPages(
  pages: { bytes: Uint8Array; width: number; height: number }[],
  title = 'FoodLens 360 Weekly Meal Plan',
): Uint8Array {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let offset = 0;
  const offsets: number[] = [0];

  const pushBytes = (bytes: Uint8Array) => {
    chunks.push(bytes);
    offset += bytes.byteLength;
  };
  const pushStr = (text: string) => pushBytes(enc.encode(text));

  pushStr('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');

  const startObj = (id: number) => {
    offsets[id] = offset;
    pushStr(`${id} 0 obj\n`);
  };

  const pageIds: number[] = [];
  let nextId = 3; // 1 = Catalog, 2 = Pages, 3 = Info

  const infoId = nextId++;
  startObj(infoId);
  pushStr(`<< /Title ${pdfStringLiteral(title)} /Creator (FoodLens 360) /Producer (FoodLens 360 Client PDF) >>\nendobj\n`);

  for (let i = 0; i < pages.length; i++) {
    const imgId = nextId++;
    const contentId = nextId++;
    const pageId = nextId++;
    pageIds.push(pageId);
    const { bytes, width, height } = pages[i]!;

    startObj(imgId);
    pushStr(`<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.byteLength} >>\nstream\n`);
    pushBytes(bytes);
    pushStr('\nendstream\nendobj\n');

    const drawCmd = `q\n${A4_PT_WIDTH} 0 0 ${A4_PT_HEIGHT} 0 0 cm\n/Im0 Do\nQ\n`;
    const drawBytes = enc.encode(drawCmd);
    startObj(contentId);
    pushStr(`<< /Length ${drawBytes.byteLength} >>\nstream\n`);
    pushBytes(drawBytes);
    pushStr('endstream\nendobj\n');

    startObj(pageId);
    pushStr(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${A4_PT_WIDTH} ${A4_PT_HEIGHT}] /Resources << /XObject << /Im0 ${imgId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj\n`,
    );
  }

  startObj(1);
  pushStr('<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

  startObj(2);
  pushStr(`<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] >>\nendobj\n`);

  const xrefOffset = offset;
  const maxObj = offsets.length;
  pushStr(`xref\n0 ${maxObj}\n0000000000 65535 f \n`);
  for (let id = 1; id < maxObj; id++) {
    const pos = String(offsets[id] ?? 0).padStart(10, '0');
    pushStr(`${pos} 00000 n \n`);
  }
  pushStr(`trailer\n<< /Size ${maxObj} /Root 1 0 R /Info ${infoId} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`);

  const out = new Uint8Array(offset);
  let cursor = 0;
  for (const chunk of chunks) {
    out.set(chunk, cursor);
    cursor += chunk.byteLength;
  }
  return out;
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return [''];
  const lines: string[] = [];
  let line = words[0]!;
  for (let i = 1; i < words.length; i++) {
    const test = `${line} ${words[i]}`;
    if (ctx.measureText(test).width <= maxWidth) {
      line = test;
    } else {
      lines.push(line);
      line = words[i]!;
    }
  }
  lines.push(line);
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill?: string,
  stroke?: string,
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

function drawBrandMark(ctx: CanvasRenderingContext2D, x: number, y: number, size: number) {
  drawRoundedRect(ctx, x, y, size, size, 12, '#17633e');
  ctx.save();
  ctx.translate(x + size / 2, y + size / 2);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2.8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-8, 8);
  ctx.bezierCurveTo(-10, -4, 0, -10, 10, -10);
  ctx.bezierCurveTo(10, 0, 4, 10, -8, 8);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-8, 8);
  ctx.lineTo(4, -4);
  ctx.stroke();
  ctx.restore();
}

function decodeDataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(',')[1] ?? '';
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

export async function generateMealPlanPdfBlob(
  plan: MealPlan,
  language: Language,
  t: (key: string) => string,
): Promise<Blob> {
  if (document.fonts?.ready) await document.fonts.ready;

  const canvases: HTMLCanvasElement[] = [];
  let canvas!: HTMLCanvasElement;
  let ctx!: CanvasRenderingContext2D;
  let y = 0;

  const drawPageHeader = (firstPage: boolean) => {
    canvas = document.createElement('canvas');
    canvas.width = CANVAS_WIDTH;
    canvas.height = CANVAS_HEIGHT;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Canvas 2D context unavailable for PDF generation.');
    ctx = context;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

    // Subtle top brand bar
    drawBrandMark(ctx, MARGIN_X, 52, 46);
    ctx.fillStyle = '#104a2f';
    ctx.font = `700 28px ${FONT_STACK}`;
    ctx.fillText('FoodLens 360', MARGIN_X + 60, 82);

    ctx.fillStyle = '#53645a';
    ctx.font = `500 18px ${FONT_STACK}`;
    const docLabel = t('Personalized Weekly Meal Plan');
    ctx.fillText(docLabel, MARGIN_X + 60, 106);

    ctx.textAlign = 'right';
    ctx.fillText(plan.createdAt.slice(0, 10), CANVAS_WIDTH - MARGIN_X, 82);
    ctx.textAlign = 'left';

    ctx.strokeStyle = '#d8e3da';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(MARGIN_X, 122);
    ctx.lineTo(CANVAS_WIDTH - MARGIN_X, 122);
    ctx.stroke();

    y = 148;
    if (!firstPage) return;

    // Metadata summary strip
    const goalText = t(plannerGoalLabels[plan.safety.effectiveGoal].label);
    const durText = t(durationLabels[plan.intake.duration].label);
    const dietText = t(dietLabels[plan.intake.diet]);
    const cookText = t(cookingLabels[plan.intake.cooking]);
    const summaryLine1 = `${t('Primary goal')}: ${goalText}   •   ${t('Duration')}: ${durText}   •   ${t('Dietary preference')}: ${dietText}`;
    const summaryLine2 = `${plan.intake.mealsPerDay} ${t('meals/day')}   •   ${cookText}`;

    drawRoundedRect(ctx, MARGIN_X, y, CONTENT_WIDTH, 86, 12, '#eef6f0', '#cfe2d3');
    ctx.fillStyle = '#104a2f';
    ctx.font = `600 20px ${FONT_STACK}`;
    ctx.fillText(summaryLine1, MARGIN_X + 20, y + 34);
    ctx.fillStyle = '#384c40';
    ctx.font = `500 17px ${FONT_STACK}`;
    ctx.fillText(summaryLine2, MARGIN_X + 20, y + 66);
    y += 108;

    // Multi-week note when applicable
    if (durationLabels[plan.intake.duration].weeks > 1) {
      ctx.font = `500 17px ${FONT_STACK}`;
      const reviewNote = t(durationLabels[plan.intake.duration].reviewNote);
      const lines = wrapLines(ctx, `${durText}: ${reviewNote}`, CONTENT_WIDTH - 40);
      const boxH = lines.length * 24 + 28;
      drawRoundedRect(ctx, MARGIN_X, y, CONTENT_WIDTH, boxH, 10, '#f7f8f4', '#d8e3da');
      ctx.fillStyle = '#202e25';
      lines.forEach((line, idx) => ctx.fillText(line, MARGIN_X + 20, y + 30 + idx * 24));
      y += boxH + 18;
    }

    canvases.push(canvas);
  };

  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight <= CANVAS_HEIGHT - 96) return;
    drawPageHeader(false);
    canvases.push(canvas);
  };

  drawPageHeader(true);

  for (const dayEntry of plan.days) {
    // Prepare rows first so day heading stays with at least the first meal
    const rows = dayEntry.meals.map((rawMeal) => {
      const meal = localizePlannedMeal(rawMeal, language);
      const slotLine = `${t(mealSlotLabels[meal.slot])} · ${meal.timingHint}`;
      ctx.font = `600 19px ${FONT_STACK}`;
      const nameLines = wrapLines(ctx, meal.name, CONTENT_WIDTH - 290);
      ctx.font = `400 16px ${FONT_STACK}`;
      const portionLines = wrapLines(ctx, `${t('Portion')}: ${meal.portion}`, CONTENT_WIDTH - 290);
      const height = Math.max(54, nameLines.length * 25 + portionLines.length * 22 + 22);
      return { slotLine, nameLines, portionLines, height };
    });

    ensureSpace(46 + (rows[0]?.height ?? 60));

    drawRoundedRect(ctx, MARGIN_X, y, CONTENT_WIDTH, 38, 8, '#17633e');
    ctx.fillStyle = '#ffffff';
    ctx.font = `600 20px ${FONT_STACK}`;
    ctx.fillText(t(dayEntry.day), MARGIN_X + 16, y + 26);
    y += 46;

    for (const row of rows) {
      ensureSpace(row.height + 8);
      drawRoundedRect(ctx, MARGIN_X, y, CONTENT_WIDTH, row.height, 8, '#ffffff', '#dce6de');

      ctx.fillStyle = '#17633e';
      ctx.font = `600 16px ${FONT_STACK}`;
      const slotLines = wrapLines(ctx, row.slotLine, 225);
      slotLines.forEach((line, idx) => ctx.fillText(line, MARGIN_X + 16, y + 26 + idx * 21));

      ctx.fillStyle = '#14261c';
      ctx.font = `600 19px ${FONT_STACK}`;
      row.nameLines.forEach((line, idx) => ctx.fillText(line, MARGIN_X + 260, y + 26 + idx * 25));

      ctx.fillStyle = '#47594e';
      ctx.font = `400 16px ${FONT_STACK}`;
      const portionTop = y + 28 + row.nameLines.length * 25;
      row.portionLines.forEach((line, idx) => ctx.fillText(line, MARGIN_X + 260, portionTop + idx * 22));

      y += row.height + 8;
    }
    y += 12;
  }

  // Important safety & affordability block at end of planner
  const safetyCopy = localizeSafetyCopy(plan, language);
  const noteTextLines = [
    safetyCopy.medicalDisclaimer,
    safetyCopy.allergenNotice,
    safetyCopy.budgetNotice,
    ...plan.safety.unconfirmedPackagedWarnings,
  ].flatMap((entry) => wrapLines(ctx, `• ${entry}`, CONTENT_WIDTH - 40));

  ctx.font = `400 15px ${FONT_STACK}`;
  const safetyBoxH = 44 + noteTextLines.length * 22 + 16;
  ensureSpace(safetyBoxH + 10);

  drawRoundedRect(ctx, MARGIN_X, y, CONTENT_WIDTH, safetyBoxH, 10, '#fff9e9', '#e3d5ac');
  ctx.fillStyle = '#6f4812';
  ctx.font = `600 18px ${FONT_STACK}`;
  ctx.fillText(t('Important nutrition & safety notes'), MARGIN_X + 20, y + 30);

  ctx.fillStyle = '#3f2e14';
  ctx.font = `400 15px ${FONT_STACK}`;
  noteTextLines.forEach((line, idx) => ctx.fillText(line, MARGIN_X + 20, y + 58 + idx * 22));

  // Page numbers on every page footer
  const totalPages = canvases.length;
  canvases.forEach((pageCanvas, idx) => {
    const pCtx = pageCanvas.getContext('2d')!;
    pCtx.fillStyle = '#53645a';
    pCtx.font = `500 15px ${FONT_STACK}`;
    pCtx.fillText('ICMR–NIN Dietary Guidelines · FoodLens 360', MARGIN_X, CANVAS_HEIGHT - 42);
    pCtx.textAlign = 'right';
    pCtx.fillText(`${idx + 1} / ${totalPages}`, CANVAS_WIDTH - MARGIN_X, CANVAS_HEIGHT - 42);
    pCtx.textAlign = 'left';
  });

  const jpegPages = canvases.map((pageCanvas) => ({
    bytes: decodeDataUrlToBytes(pageCanvas.toDataURL('image/jpeg', 0.9)),
    width: pageCanvas.width,
    height: pageCanvas.height,
  }));

  const pdfBytes = buildPdfFromJpegPages(jpegPages, t('FoodLens 360 Weekly Meal Plan'));
  return new Blob([pdfBytes as unknown as ArrayBuffer], { type: 'application/pdf' });
}
