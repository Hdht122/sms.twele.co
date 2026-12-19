export interface ExportableReceiptRow {
  label: string;
  value: string;
  highlight?: boolean;
}

export interface ExportableReceiptData {
  brandTitle: string;
  amountFormatted: string;
  status: 'successful' | 'pending' | 'refunded' | 'failed';
  statusLabel: string;
  transactionType: string;
  paymentMethod: string;
  transactionNo: string;
  transactionDate: string;
  extraRows: ExportableReceiptRow[];
}

export type ReceiptExportFormat = 'pdf' | 'image';

export interface ReceiptExportOutcome {
  status: 'shared' | 'downloaded' | 'cancelled';
  filename: string;
}

function loadImageSafe(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function sanitizeRefForFilename(ref: string): string {
  const cleaned = ref.replace(/[^A-Za-z0-9_-]/g, '').slice(-16);
  return cleaned || Date.now().toString(36);
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapTextToWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const clean = (text || '—').trim();
  if (!clean) return ['—'];
  if (ctx.measureText(clean).width <= maxWidth) return [clean];

  const lines: string[] = [];
  const words = clean.split(/\s+/);
  let current = '';

  const pushBrokenWord = (word: string) => {
    let chunk = '';
    for (const ch of word) {
      if (ctx.measureText(chunk + ch).width > maxWidth && chunk.length > 0) {
        lines.push(chunk);
        chunk = ch;
      } else {
        chunk += ch;
      }
    }
    if (chunk) current = chunk;
  };

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        current = '';
      }
      if (ctx.measureText(word).width <= maxWidth) {
        current = word;
      } else {
        pushBrokenWord(word);
      }
    }
  }
  if (current) lines.push(current);
  return lines.length > 0 ? lines : [clean];
}

function getStatusPalette(status: ExportableReceiptData['status']) {
  switch (status) {
    case 'successful':
      return { bg: '#DCFCE7', border: '#86EFAC', text: '#15803D', icon: 'check' as const };
    case 'refunded':
      return { bg: '#EDE9FE', border: '#C4B5FD', text: '#6D28D9', icon: 'refund' as const };
    case 'failed':
      return { bg: '#FFE4E6', border: '#FDA4AF', text: '#BE123C', icon: 'fail' as const };
    default:
      return { bg: '#FEF3C7', border: '#FCD34D', text: '#B45309', icon: 'clock' as const };
  }
}

function drawStatusGlyph(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  color: string,
  icon: 'check' | 'refund' | 'fail' | 'clock'
) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 2.2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Outer ring
  ctx.beginPath();
  ctx.arc(cx, cy, 8.5, 0, Math.PI * 2);
  ctx.stroke();

  if (icon === 'check') {
    ctx.beginPath();
    ctx.moveTo(cx - 3.8, cy + 0.2);
    ctx.lineTo(cx - 1, cy + 3);
    ctx.lineTo(cx + 4.2, cy - 2.8);
    ctx.stroke();
  } else if (icon === 'fail') {
    ctx.beginPath();
    ctx.moveTo(cx - 3.2, cy - 3.2);
    ctx.lineTo(cx + 3.2, cy + 3.2);
    ctx.moveTo(cx + 3.2, cy - 3.2);
    ctx.lineTo(cx - 3.2, cy + 3.2);
    ctx.stroke();
  } else if (icon === 'clock') {
    ctx.beginPath();
    ctx.moveTo(cx, cy - 4);
    ctx.lineTo(cx, cy + 0.5);
    ctx.lineTo(cx + 3.2, cy + 2.2);
    ctx.stroke();
  } else {
    // Refund arrow
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0.3, Math.PI * 1.65);
    ctx.stroke();
  }
  ctx.restore();
}

export async function renderOfficialReceiptCanvas(
  data: ExportableReceiptData
): Promise<HTMLCanvasElement> {
  const DPR = 2;
  const W = 680;
  const OUTER_PAD = 28;
  const CARD_X = OUTER_PAD;
  const CARD_W = W - OUTER_PAD * 2;
  const INNER_PAD = 36;
  const CONTENT_X = CARD_X + INNER_PAD;
  const CONTENT_W = CARD_W - INNER_PAD * 2;
  const VALUE_MAX_W = Math.floor(CONTENT_W * 0.58);

  const allRows: ExportableReceiptRow[] = [
    ...data.extraRows,
    { label: 'Transaction Type', value: data.transactionType },
    { label: 'Payment Method', value: data.paymentMethod },
    { label: 'Transaction No.', value: data.transactionNo },
    { label: 'Transaction Date', value: data.transactionDate },
  ];

  // Wait briefly for web fonts if available, without blocking
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    try {
      await Promise.race([
        document.fonts.ready,
        new Promise((resolve) => window.setTimeout(resolve, 350)),
      ]);
    } catch {
      // Ignore font load errors
    }
  }

  const logoImg =
    (await loadImageSafe('/pwa-512x512.png')) || (await loadImageSafe('/email-logo.png'));

  // Measure pass to compute exact canvas height
  const measureCanvas = document.createElement('canvas');
  const mctx = measureCanvas.getContext('2d')!;
  const rowMetrics = allRows.map((row) => {
    mctx.font = row.highlight
      ? '700 16px "JetBrains Mono", ui-monospace, monospace'
      : '600 15px "Public Sans", -apple-system, BlinkMacSystemFont, sans-serif';
    const lines = wrapTextToWidth(mctx, row.value, row.highlight ? VALUE_MAX_W - 20 : VALUE_MAX_W);
    const height = Math.max(26, lines.length * 22) + (row.highlight ? 14 : 6);
    return { row, lines, height };
  });

  const HEADER_H = 128;
  const HERO_H = 188;
  const DIVIDER_H = 38;
  const SECTION_TITLE_H = 44;
  const ROWS_H = rowMetrics.reduce((sum, m) => sum + m.height + 16, 0);
  const FOOTER_H = 98;
  const CARD_H = HEADER_H + HERO_H + DIVIDER_H + SECTION_TITLE_H + ROWS_H + FOOTER_H + 12;
  const H = OUTER_PAD * 2 + CARD_H;

  const canvas = document.createElement('canvas');
  canvas.width = W * DPR;
  canvas.height = H * DPR;
  const ctx = canvas.getContext('2d')!;
  ctx.scale(DPR, DPR);

  // Soft outer lavender-white backdrop (gives bank-receipt frame when viewed as PNG)
  const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
  bgGrad.addColorStop(0, '#F3EEFF');
  bgGrad.addColorStop(1, '#F7F6FB');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  // Main crisp white official receipt card with soft shadow
  ctx.save();
  ctx.shadowColor = 'rgba(91, 33, 182, 0.12)';
  ctx.shadowBlur = 28;
  ctx.shadowOffsetY = 10;
  ctx.fillStyle = '#FFFFFF';
  drawRoundedRect(ctx, CARD_X, OUTER_PAD, CARD_W, CARD_H, 26);
  ctx.fill();
  ctx.restore();

  // Clip inside receipt card
  ctx.save();
  drawRoundedRect(ctx, CARD_X, OUTER_PAD, CARD_W, CARD_H, 26);
  ctx.clip();

  // Official Purple Brand Header Banner with subtle bottom curve
  const headerTop = OUTER_PAD;
  const headerGrad = ctx.createLinearGradient(CARD_X, headerTop, CARD_X + CARD_W, headerTop + HEADER_H);
  headerGrad.addColorStop(0, '#743DE3');
  headerGrad.addColorStop(1, '#5B21B6');
  ctx.fillStyle = headerGrad;
  ctx.beginPath();
  ctx.moveTo(CARD_X, headerTop);
  ctx.lineTo(CARD_X + CARD_W, headerTop);
  ctx.lineTo(CARD_X + CARD_W, headerTop + HEADER_H - 18);
  ctx.quadraticCurveTo(
    CARD_X + CARD_W * 0.5,
    headerTop + HEADER_H + 14,
    CARD_X,
    headerTop + HEADER_H - 18
  );
  ctx.closePath();
  ctx.fill();

  // Soft decorative highlight arc in header
  ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.beginPath();
  ctx.arc(CARD_X + CARD_W - 40, headerTop + 14, 96, 0, Math.PI * 2);
  ctx.fill();

  // Twele SMS Logo + Wordmark on header left
  const logoSize = 52;
  const logoX = CONTENT_X;
  const logoY = headerTop + 34;
  ctx.save();
  drawRoundedRect(ctx, logoX, logoY, logoSize, logoSize, 14);
  ctx.clip();
  if (logoImg) {
    ctx.drawImage(logoImg, logoX, logoY, logoSize, logoSize);
  } else {
    ctx.fillStyle = '#4C1D95';
    ctx.fillRect(logoX, logoY, logoSize, logoSize);
  }
  ctx.restore();

  // Subtle white ring around logo
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, logoX, logoY, logoSize, logoSize, 14);
  ctx.stroke();

  // Brand name: "Twele" white + "SMS" logo-matched purple #D49BFF
  const titleX = logoX + logoSize + 14;
  ctx.textBaseline = 'middle';
  ctx.font = '700 24px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('Twele ', titleX, logoY + 18);
  const tweleWidth = ctx.measureText('Twele ').width;
  ctx.fillStyle = '#D49BFF';
  ctx.fillText('SMS', titleX + tweleWidth, logoY + 18);

  ctx.font = '500 12.5px "Public Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.86)';
  ctx.fillText('sms.twele.co', titleX, logoY + 40);

  // Right header title: "Transaction Receipt"
  ctx.textAlign = 'right';
  ctx.font = '700 15px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('Transaction Receipt', CARD_X + CARD_W - INNER_PAD, logoY + 20);
  ctx.font = '500 12px "Public Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = 'rgba(233, 213, 255, 0.92)';
  ctx.fillText('Official E-Receipt', CARD_X + CARD_W - INNER_PAD, logoY + 39);
  ctx.textAlign = 'left';

  // Hero Summary Section (Service Title, Bold Naira Amount, Semantic Status Badge)
  const heroCenterX = CARD_X + CARD_W / 2;
  let cursorY = headerTop + HEADER_H + 34;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 18px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = '#334155';
  const safeBrandTitle =
    data.brandTitle.length > 42 ? `${data.brandTitle.slice(0, 41)}…` : data.brandTitle;
  ctx.fillText(safeBrandTitle, heroCenterX, cursorY);

  cursorY += 46;
  ctx.font = '800 40px "JetBrains Mono", "Plus Jakarta Sans", ui-monospace, monospace';
  ctx.fillStyle = '#0F172A';
  ctx.fillText(data.amountFormatted, heroCenterX, cursorY);

  // Status Badge
  cursorY += 48;
  const palette = getStatusPalette(data.status);
  ctx.font = '700 14.5px "Public Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  const statusTextWidth = ctx.measureText(data.statusLabel).width;
  const badgeW = statusTextWidth + 52;
  const badgeH = 34;
  const badgeX = heroCenterX - badgeW / 2;
  const badgeY = cursorY - badgeH / 2;

  ctx.fillStyle = palette.bg;
  drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, 17);
  ctx.fill();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  drawStatusGlyph(ctx, badgeX + 20, cursorY, palette.text, palette.icon);
  ctx.fillStyle = palette.text;
  ctx.textAlign = 'left';
  ctx.fillText(data.statusLabel, badgeX + 36, cursorY + 0.5);

  // Perforated Dotted Bank-Receipt Divider
  const dividerY = headerTop + HEADER_H + HERO_H + DIVIDER_H / 2;
  ctx.save();
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(CARD_X + 22, dividerY);
  ctx.lineTo(CARD_X + CARD_W - 22, dividerY);
  ctx.stroke();
  ctx.restore();

  // Ticket side notches
  ctx.fillStyle = '#F5F2FC';
  ctx.beginPath();
  ctx.arc(CARD_X, dividerY, 13, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(CARD_X + CARD_W, dividerY, 13, 0, Math.PI * 2);
  ctx.fill();

  // Transaction Details Section Heading
  cursorY = dividerY + 34;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.font = '700 16px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = '#0F172A';
  ctx.fillText('Transaction Details', CONTENT_X, cursorY);

  cursorY += 34;

  // Itemized Transaction Rows
  rowMetrics.forEach((metric, index) => {
    const { row, lines, height } = metric;

    // Label on left
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.font = '500 14.5px "Public Sans", -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = '#64748B';
    ctx.fillText(row.label, CONTENT_X, cursorY + (row.highlight ? 6 : 2));

    // Value on right
    if (row.highlight) {
      ctx.font = '700 16px "JetBrains Mono", ui-monospace, monospace';
      const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width));
      const boxW = Math.min(VALUE_MAX_W, maxLineW + 22);
      const boxH = lines.length * 22 + 12;
      const boxX = CONTENT_X + CONTENT_W - boxW;
      ctx.fillStyle = '#F5F3FF';
      drawRoundedRect(ctx, boxX, cursorY, boxW, boxH, 9);
      ctx.fill();
      ctx.strokeStyle = '#DDD6FE';
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = '#6D28D9';
      ctx.textAlign = 'right';
      lines.forEach((line, li) => {
        ctx.fillText(line, boxX + boxW - 11, cursorY + 7 + li * 22);
      });
    } else {
      ctx.font = '600 15px "Public Sans", -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillStyle = '#0F172A';
      ctx.textAlign = 'right';
      lines.forEach((line, li) => {
        ctx.fillText(line, CONTENT_X + CONTENT_W, cursorY + 2 + li * 22);
      });
    }

    cursorY += height + 8;

    // Subtle hairline separator between rows
    if (index < rowMetrics.length - 1) {
      ctx.strokeStyle = '#F1F5F9';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(CONTENT_X, cursorY);
      ctx.lineTo(CONTENT_X + CONTENT_W, cursorY);
      ctx.stroke();
      cursorY += 8;
    }
  });

  // Official Footer Band
  const footerY = OUTER_PAD + CARD_H - FOOTER_H;
  ctx.fillStyle = '#F8F7FD';
  ctx.fillRect(CARD_X, footerY, CARD_W, FOOTER_H);

  ctx.strokeStyle = '#EDE9FE';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(CARD_X, footerY);
  ctx.lineTo(CARD_X + CARD_W, footerY);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 13px "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = '#5B21B6';
  ctx.fillText('Official Electronic Receipt · Twele SMS', heroCenterX, footerY + 32);

  ctx.font = '500 12px "Public Sans", -apple-system, BlinkMacSystemFont, sans-serif';
  ctx.fillStyle = '#64748B';
  ctx.fillText(
    'Generated electronically via sms.twele.co — Non-editable proof of transaction',
    heroCenterX,
    footerY + 56
  );

  const generatedStamp = new Date().toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  ctx.font = '500 11px "JetBrains Mono", ui-monospace, monospace';
  ctx.fillStyle = '#94A3B8';
  ctx.fillText(`Issued ${generatedStamp}`, heroCenterX, footerY + 78);

  // Restore clip & draw subtle outer border around card
  ctx.restore();
  ctx.strokeStyle = '#E9D5FF';
  ctx.lineWidth = 1.2;
  drawRoundedRect(ctx, CARD_X, OUTER_PAD, CARD_W, CARD_H, 26);
  ctx.stroke();

  return canvas;
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Could not generate receipt image.'));
      },
      'image/png',
      1.0
    );
  });
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export async function exportAndShareReceipt(
  data: ExportableReceiptData,
  format: ReceiptExportFormat
): Promise<ReceiptExportOutcome> {
  const canvas = await renderOfficialReceiptCanvas(data);
  const shortRef = sanitizeRefForFilename(data.transactionNo);

  let blob: Blob;
  let filename: string;
  let mimeType: string;

  if (format === 'image') {
    blob = await canvasToBlob(canvas);
    filename = `TweleSMS-Receipt-${shortRef}.png`;
    mimeType = 'image/png';
  } else {
    // Proportional single-page non-editable PDF matching the official receipt aspect ratio
    const { jsPDF } = await import('jspdf');
    const pdfWidthPt = 420;
    const pdfHeightPt = Math.round((canvas.height / canvas.width) * pdfWidthPt);
    const pdf = new jsPDF({
      orientation: 'portrait',
      unit: 'pt',
      format: [pdfWidthPt, pdfHeightPt],
      compress: true,
    });
    const pngDataUrl = canvas.toDataURL('image/png', 1.0);
    pdf.addImage(pngDataUrl, 'PNG', 0, 0, pdfWidthPt, pdfHeightPt, undefined, 'FAST');
    blob = pdf.output('blob');
    filename = `TweleSMS-Receipt-${shortRef}.pdf`;
    mimeType = 'application/pdf';
  }

  const file = new File([blob], filename, { type: mimeType });

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function'
  ) {
    try {
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: `Twele SMS Receipt — ${data.brandTitle}`,
        });
        return { status: 'shared', filename };
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return { status: 'cancelled', filename };
      }
      // Fall through to instant download on unsupported share targets
    }
  }

  triggerBrowserDownload(blob, filename);
  return { status: 'downloaded', filename };
}
