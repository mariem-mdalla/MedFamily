import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { TranslationKeys } from '../i18n';
import { DoseLog } from '../types/database';
import { formatDateDDMMYYYY, formatTimeHHMM } from './dateUtils';

function escapeHtml(text: string | null | undefined): string {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export type ExportPdfReportParams = {
  logs: DoseLog[];
  profilesMap: Map<string, { name: string; color: string }>;
  householdName?: string;
  isRTL: boolean;
  lang?: 'fr' | 'ar' | 'en';
  t: TranslationKeys;
};

/**
 * Generates an HTML-based adherence report PDF and opens the native share sheet
 * (or falls back to print preview when sharing is unavailable).
 */
export async function exportDoseReportPdf({
  logs,
  profilesMap,
  householdName,
  isRTL,
  lang,
  t,
}: ExportPdfReportParams): Promise<void> {
  const takenCount = logs.filter((l) => l.status === 'taken').length;
  const skippedCount = logs.filter((l) => l.status === 'skipped').length;
  const totalCount = logs.length;
  const adherenceRateText =
    totalCount > 0 ? `${Math.round((takenCount / totalCount) * 100)}%` : '0%';
  const htmlLang = lang ?? (isRTL ? 'ar' : 'fr');

  const now = new Date();
  const generatedDate = `${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  const rowsHtml = logs
    .map((log) => {
      const personName = log.care_profile_id
        ? profilesMap.get(log.care_profile_id)?.name ?? t.removedPerson
        : t.removedPerson;
      const isTaken = log.status === 'taken';
      const statusLabel = isTaken ? t.taken : t.skipped;
      const statusColor = isTaken ? '#52796F' : '#8D99AE';

      return `
        <tr>
          <td>${escapeHtml(formatDateDDMMYYYY(log.occurrence_date))}</td>
          <td>${escapeHtml(formatTimeHHMM(log.time_local))}</td>
          <td><strong>${escapeHtml(log.medicine_name)}</strong></td>
          <td>${escapeHtml(personName)}</td>
          <td style="color: ${statusColor}; font-weight: 700;">${escapeHtml(statusLabel)}</td>
        </tr>
      `;
    })
    .join('');

  const html = `
    <!DOCTYPE html>
    <html dir="${isRTL ? 'rtl' : 'ltr'}" lang="${escapeHtml(htmlLang)}">
      <head>
        <meta charset="utf-8" />
        <style>
          body {
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
            padding: 28px;
            color: #1F2937;
            background: #FFFFFF;
            direction: ${isRTL ? 'rtl' : 'ltr'};
            text-align: ${isRTL ? 'right' : 'left'};
          }
          .header {
            border-bottom: 2px solid #52796F;
            padding-bottom: 14px;
            margin-bottom: 20px;
            text-align: ${isRTL ? 'right' : 'left'};
          }
          h1 {
            margin: 0 0 6px 0;
            font-size: 22px;
            color: #2F3E46;
          }
          .meta {
            font-size: 12px;
            color: #6B7280;
          }
          .summary-grid {
            display: flex;
            gap: 12px;
            margin-bottom: 22px;
          }
          .summary-card {
            flex: 1;
            background: #F4F7F5;
            border: 1px solid #D8E2DC;
            border-radius: 10px;
            padding: 12px;
            text-align: center;
          }
          .summary-value {
            font-size: 20px;
            font-weight: 800;
            color: #52796F;
          }
          .summary-label {
            font-size: 11px;
            color: #52606D;
            margin-top: 4px;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            font-size: 12px;
          }
          th {
            background: #52796F;
            color: #FFFFFF;
            text-align: ${isRTL ? 'right' : 'left'};
            padding: 10px 8px;
            font-weight: 700;
          }
          td {
            padding: 9px 8px;
            border-bottom: 1px solid #E5E7EB;
            text-align: ${isRTL ? 'right' : 'left'};
          }
          tr:nth-child(even) td {
            background: #F9FAFB;
          }
        </style>
      </head>
      <body>
        <div class="header">
          <h1>${escapeHtml(t.pdfReportTitle)}</h1>
          <div class="meta">
            ${householdName ? `${escapeHtml(householdName)} · ` : ''}${escapeHtml(t.pdfGeneratedOn)}: ${escapeHtml(generatedDate)}
          </div>
        </div>

        <div class="summary-grid">
          <div class="summary-card">
            <div class="summary-value">${totalCount}</div>
            <div class="summary-label">${escapeHtml(t.pdfTotalDoses)}</div>
          </div>
          <div class="summary-card">
            <div class="summary-value">${takenCount}</div>
            <div class="summary-label">${escapeHtml(t.taken)}</div>
          </div>
          <div class="summary-card">
            <div class="summary-value" style="color: #8D99AE;">${skippedCount}</div>
            <div class="summary-label">${escapeHtml(t.skipped)}</div>
          </div>
          <div class="summary-card">
            <div class="summary-value">${adherenceRateText}</div>
            <div class="summary-label">${escapeHtml(t.pdfAdherenceRate)}</div>
          </div>
        </div>

        <table>
          <thead>
            <tr>
              <th>${escapeHtml(t.pdfColDate)}</th>
              <th>${escapeHtml(t.pdfColTime)}</th>
              <th>${escapeHtml(t.pdfColMedicine)}</th>
              <th>${escapeHtml(t.pdfColPerson)}</th>
              <th>${escapeHtml(t.pdfColStatus)}</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
        </table>
      </body>
    </html>
  `;

  const { uri } = await Print.printToFileAsync({ html });

  try {
    const canShare = await Sharing.isAvailableAsync();
    if (canShare) {
      await Sharing.shareAsync(uri, {
        mimeType: 'application/pdf',
        dialogTitle: t.exportPdfReport,
        UTI: 'com.adobe.pdf',
      });
      return;
    }
  } catch (shareErr) {
    console.warn('Direct sharing failed, attempting scoped cache fallback:', shareErr);

    // Scoped cache fallback for platforms where direct file URI sharing is restricted
    try {
      const filename = `medfamily_report_${Date.now()}.pdf`;
      const cachedFile = new File(Paths.cache, filename);
      const srcFile = new File(uri);
      await srcFile.copy(cachedFile);

      if (cachedFile.exists) {
        if (await Sharing.isAvailableAsync()) {
          await Sharing.shareAsync(cachedFile.uri, {
            mimeType: 'application/pdf',
            dialogTitle: t.exportPdfReport,
            UTI: 'com.adobe.pdf',
          });
          return;
        }

        if (await File.canPreview(cachedFile)) {
          await File.preview(cachedFile, { title: t.pdfReportTitle, mimeType: 'application/pdf' });
          return;
        }
      }
    } catch (fallbackErr) {
      console.warn('Scoped cache fallback failed:', fallbackErr);
    }
  }

  // Final fallback: System print dialog
  await Print.printAsync({ html });
}
