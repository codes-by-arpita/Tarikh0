package in.odisha.tarikh0.pdf;

import in.odisha.tarikh0.domain.dto.ContractsDto.WaveScheduleResponse;
import in.odisha.tarikh0.domain.dto.ContractsDto.WaveSlotDto;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.stream.Collectors;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.springframework.stereotype.Service;

/**
 * Exports Judge-approved Wave Cause-Lists grouped by Courtroom -> 60-min Wave (10:30-16:00)
 * using Apache PDFBox 3.x with automatic pagination and a 10 MB size guard.
 */
@Service
public class WaveCauseListExporter {

    private static final int MAX_PDF_BYTES = 10 * 1024 * 1024;
    private static final float MARGIN_X = 42f;
    private static final float START_Y = 790f;
    private static final float MIN_Y = 54f;

    public byte[] exportPdf(WaveScheduleResponse schedule) {
        if (schedule == null) {
            throw new IllegalArgumentException("WaveScheduleResponse must not be null.");
        }

        List<WaveSlotDto> slots = schedule.waves() == null ? List.of() : schedule.waves();
        Map<String, Map<String, List<WaveSlotDto>>> grouped = slots.stream()
                .sorted(Comparator.comparing((WaveSlotDto s) -> safe(s.courtId()))
                        .thenComparingInt(WaveSlotDto::waveIndex))
                .collect(Collectors.groupingBy(
                        s -> safe(s.courtId()),
                        TreeMap::new,
                        Collectors.groupingBy(
                                slot -> formatWaveBucket(slot.waveIndex(), slot.waveLabel()),
                                TreeMap::new,
                                Collectors.toList())));

        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDType1Font regular = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
            PDType1Font bold = new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);

            PdfCursor cursor = new PdfCursor(doc, regular, bold);
            cursor.writeLine("Tarikh0 - District Court Wave Cause-List", 14f, true, 20f);
            cursor.writeLine(
                    "Docket: " + safe(schedule.docketId())
                            + " | Date: " + safe(schedule.scheduleDate())
                            + " | VC Booth Cap: " + schedule.vcBoothCap()
                            + " | Clashes: " + schedule.clashesBefore() + " -> " + schedule.clashesAfter(),
                    9.5f, false, 18f);

            for (Map.Entry<String, Map<String, List<WaveSlotDto>>> courtEntry : grouped.entrySet()) {
                cursor.writeLine("Courtroom: " + safe(courtEntry.getKey()), 12f, true, 16f);
                for (Map.Entry<String, List<WaveSlotDto>> waveEntry : courtEntry.getValue().entrySet()) {
                    cursor.writeLine("Wave " + safe(waveEntry.getKey()), 10.5f, true, 14f);
                    cursor.writeLine("CNR                 | Advocate | Tier | Mins | JailVC | Status", 9f, true, 13f);
                    for (WaveSlotDto slot : waveEntry.getValue()) {
                        String row = String.format("%-19s | %-8s | T%-3d | %-4d | %-6s | %s",
                                safe(slot.cnr()),
                                safe(slot.advocateId()),
                                slot.urgencyTier(),
                                slot.estMins(),
                                slot.needsJailVc() ? "YES" : "NO",
                                safe(slot.status()));
                        cursor.writeLine(row, 9f, false, 13f);
                    }
                }
            }

            if (schedule.overflowCases() != null && !schedule.overflowCases().isEmpty()) {
                cursor.writeWrappedLine(
                        "Unallocated / Next-Day Carryover: " + String.join(", ", schedule.overflowCases()),
                        9.5f, false, 14f, 92);
            }

            cursor.close();
            doc.save(out);
            byte[] pdfBytes = out.toByteArray();
            if (pdfBytes.length > MAX_PDF_BYTES) {
                throw new IllegalStateException("Generated Wave Cause-List PDF exceeds 10 MB limit.");
            }
            return pdfBytes;
        } catch (IOException ex) {
            throw new IllegalStateException("Failed to render Wave Cause-List PDF", ex);
        }
    }

    private static final String[] WAVE_BUCKETS = {
        "10:30-11:30", "11:30-12:30", "12:30-13:30", "14:00-15:00", "15:00-16:00", "16:00-17:00"
    };

    private static String formatWaveBucket(int waveIndex, String waveLabel) {
        if (waveLabel != null && !waveLabel.isBlank()) {
            return waveIndex + " (" + waveLabel + ")";
        }
        if (waveIndex >= 0 && waveIndex < WAVE_BUCKETS.length) {
            return WAVE_BUCKETS[waveIndex];
        }
        int startMin = 10 * 60 + 30 + (waveIndex * 60) + (waveIndex >= 3 ? 30 : 0);
        int endMin = startMin + 60;
        return String.format("%02d:%02d-%02d:%02d", startMin / 60, startMin % 60, endMin / 60, endMin % 60);
    }

    static String safe(String raw) {
        if (raw == null) {
            return "";
        }
        StringBuilder sb = new StringBuilder(raw.length());
        for (int i = 0; i < raw.length(); i++) {
            char ch = raw.charAt(i);
            sb.append(ch >= 32 && ch <= 126 ? ch : ' ');
        }
        return sb.toString();
    }

    static final class PdfCursor {
        private final PDDocument doc;
        private final PDType1Font regular;
        private final PDType1Font bold;
        private PDPageContentStream cs;
        private float y;
        private int pageNumber = 0;

        PdfCursor(PDDocument doc, PDType1Font regular, PDType1Font bold) throws IOException {
            this.doc = doc;
            this.regular = regular;
            this.bold = bold;
            nextPage();
        }

        void writeLine(String text, float fontSize, boolean useBold, float leading) throws IOException {
            if (y < MIN_Y) {
                nextPage();
            }
            cs.beginText();
            cs.setFont(useBold ? bold : regular, fontSize);
            cs.newLineAtOffset(MARGIN_X, y);
            cs.showText(safe(text));
            cs.endText();
            y -= leading;
        }

        void writeWrappedLine(String text, float fontSize, boolean useBold, float leading, int maxCharsPerLine)
                throws IOException {
            String cleaned = safe(text).trim();
            if (cleaned.isEmpty()) {
                return;
            }
            int limit = Math.max(20, maxCharsPerLine);
            int idx = 0;
            while (idx < cleaned.length()) {
                int end = Math.min(cleaned.length(), idx + limit);
                if (end < cleaned.length()) {
                    int space = cleaned.lastIndexOf(' ', end);
                    if (space > idx) {
                        end = space;
                    }
                }
                writeLine(cleaned.substring(idx, end).trim(), fontSize, useBold, leading);
                idx = end;
                while (idx < cleaned.length() && cleaned.charAt(idx) == ' ') {
                    idx++;
                }
            }
        }

        private void nextPage() throws IOException {
            if (cs != null) {
                cs.close();
            }
            PDPage page = new PDPage(PDRectangle.A4);
            doc.addPage(page);
            pageNumber++;
            cs = new PDPageContentStream(doc, page);
            cs.beginText();
            cs.setFont(regular, 9f);
            cs.newLineAtOffset(270f, 28f);
            cs.showText("Page " + pageNumber);
            cs.endText();
            y = START_Y;
        }

        void close() throws IOException {
            if (cs != null) {
                cs.close();
                cs = null;
            }
        }
    }
}
