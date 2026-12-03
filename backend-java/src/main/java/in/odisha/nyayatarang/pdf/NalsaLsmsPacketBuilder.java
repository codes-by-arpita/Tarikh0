package in.odisha.nyayatarang.pdf;

import in.odisha.nyayatarang.domain.dto.ContractsDto.GateResultDto;
import in.odisha.nyayatarang.domain.dto.ContractsDto.IntakeEvaluationResponse;
import in.odisha.nyayatarang.pdf.WaveCauseListExporter.PdfCursor;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Map;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.springframework.stereotype.Service;

/**
 * Builds NALSA LSMS schema-mapped JSON metadata and a consolidated PDF packet
 * strictly capped at <= 10 MB for scourtapp.nic.in/lsams submission.
 */
@Service
public class NalsaLsmsPacketBuilder {

    private static final int MAX_PDF_BYTES = 10 * 1024 * 1024;

    public byte[] buildPacketPdf(IntakeEvaluationResponse intake) {
        if (intake == null) {
            throw new IllegalArgumentException("IntakeEvaluationResponse must not be null.");
        }
        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDType1Font regular = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
            PDType1Font bold = new PDType1Font(Standard14Fonts.FontName.HELVETICA_BOLD);

            PdfCursor cursor = new PdfCursor(doc, regular, bold);
            cursor.writeLine("NALSA LSMS Legal Aid Intake Packet", 14f, true, 20f);
            cursor.writeLine(
                    "Ticket ID: " + WaveCauseListExporter.safe(intake.ticketId())
                            + " | Channel: " + WaveCauseListExporter.safe(intake.channel())
                            + " | Sealed Cover: " + intake.sealedCover(),
                    9.5f, false, 15f);
            cursor.writeLine("Rule Bundle Hash: " + WaveCauseListExporter.safe(intake.ruleBundleHash()), 9f, false, 18f);

            cursor.writeLine("Redacted Intake Summary (Nipun-Safe)", 11f, true, 15f);
            cursor.writeWrappedLine(intake.redactedSummary(), 9.5f, false, 14f, 92);

            cursor.writeLine("Deterministic Statutory Gate Evaluation", 11f, true, 15f);
            if (intake.gateResults() != null) {
                for (GateResultDto gate : intake.gateResults()) {
                    cursor.writeLine(
                            WaveCauseListExporter.safe(gate.ruleId())
                                    + " | " + WaveCauseListExporter.safe(gate.status())
                                    + " -> " + WaveCauseListExporter.safe(gate.nextStep()),
                            9.5f, false, 14f);
                }
            }

            cursor.close();
            doc.save(out);
            byte[] pdfBytes = out.toByteArray();
            if (pdfBytes.length > MAX_PDF_BYTES) {
                throw new IllegalStateException("NALSA LSMS packet PDF exceeds 10 MB cap (" + pdfBytes.length + " bytes).");
            }
            return pdfBytes;
        } catch (IOException ex) {
            throw new IllegalStateException("Failed to build NALSA LSMS packet PDF", ex);
        }
    }

    public Map<String, Object> buildPacketMetadata(IntakeEvaluationResponse intake, int pdfSizeBytes) {
        if (intake == null) {
            throw new IllegalArgumentException("IntakeEvaluationResponse must not be null.");
        }
        if (pdfSizeBytes < 0) {
            throw new IllegalArgumentException("pdfSizeBytes must not be negative.");
        }
        if (pdfSizeBytes > MAX_PDF_BYTES) {
            throw new IllegalStateException("NALSA LSMS packet PDF exceeds 10 MB cap.");
        }
        Map<String, Object> payload = new LinkedHashMap<>();
        payload.put("ticketId", intake.ticketId());
        payload.put("targetPortal", "scourtapp.nic.in/lsams");
        payload.put("channel", intake.channel());
        payload.put("sealedCover", intake.sealedCover());
        payload.put("ttlExpired", intake.ttlExpired());
        payload.put("ruleBundleHash", intake.ruleBundleHash());
        payload.put("maxPdfSizeMb", 10);
        payload.put("pdfSizeBytes", pdfSizeBytes);
        payload.put("gateResults", intake.gateResults());
        payload.put("sourceMode", "SANDBOX_ADAPTER_v2026.12");
        return payload;
    }
}
