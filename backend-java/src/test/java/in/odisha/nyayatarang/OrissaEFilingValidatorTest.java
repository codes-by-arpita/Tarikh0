package in.odisha.nyayatarang;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import in.odisha.nyayatarang.domain.dto.ContractsDto.DefectDto;
import in.odisha.nyayatarang.domain.dto.ContractsDto.DefectReportResponse;
import in.odisha.nyayatarang.domain.dto.ContractsDto.GateResultDto;
import in.odisha.nyayatarang.domain.dto.ContractsDto.IntakeEvaluationResponse;
import in.odisha.nyayatarang.domain.dto.ContractsDto.WaveScheduleResponse;
import in.odisha.nyayatarang.domain.dto.ContractsDto.WaveSlotDto;
import in.odisha.nyayatarang.pdf.NalsaLsmsPacketBuilder;
import in.odisha.nyayatarang.pdf.OrissaEFilingValidator;
import in.odisha.nyayatarang.pdf.WaveCauseListExporter;
import java.io.ByteArrayOutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDPageContentStream;
import org.apache.pdfbox.pdmodel.common.PDRectangle;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.pdmodel.font.PDType0Font;
import org.apache.pdfbox.pdmodel.font.PDType1Font;
import org.apache.pdfbox.pdmodel.font.Standard14Fonts;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class OrissaEFilingValidatorTest {

    @TempDir
    static Path tempDir;

    @DynamicPropertySource
    static void registerTempSqliteDb(DynamicPropertyRegistry registry) {
        String dbPath = tempDir.resolve("nyayatarang-pdf-test.db").toAbsolutePath().toString().replace('\\', '/');
        registry.add("spring.datasource.url",
                () -> "jdbc:sqlite:" + dbPath + "?journal_mode=WAL&busy_timeout=5000&foreign_keys=ON");
    }

    @Autowired
    private OrissaEFilingValidator validator;

    @Autowired
    private WaveCauseListExporter waveCauseListExporter;

    @Autowired
    private NalsaLsmsPacketBuilder lsmsPacketBuilder;

    @Autowired
    private MockMvc mockMvc;

    @Test
    void validVerdana12PtPaginatedPdfPassesAllChecks() throws Exception {
        byte[] pdfBytes = buildValidVerdanaPdf();
        Path cleanFile = tempDir.resolve("petition_clean_01.pdf");
        Files.write(cleanFile, pdfBytes);

        DefectReportResponse report = validator.validate(cleanFile.getFileName().toString(), Files.readAllBytes(cleanFile));

        assertThat(report.filename()).isEqualTo("petition_clean_01.pdf");
        assertThat(report.passed()).isTrue();
        assertThat(report.pageCount()).isEqualTo(2);
        assertThat(report.defects()).isEmpty();
        assertThat(report.sourceMode()).isEqualTo("LIVE_ENGINE");
    }

    @Test
    void brokenFilenameKrutiDevFontSizeAndMissingPaginationAreFlagged() throws Exception {
        byte[] brokenPdf = buildBrokenKruti10PtUnpaginatedPdf();
        String brokenFilename = "Case#42_very_long_filename_exceeding_45_chars_kruti_dev.pdf";

        DefectReportResponse report = validator.validate(brokenFilename, brokenPdf);

        assertThat(report.passed()).isFalse();
        assertThat(report.defects())
                .extracting(DefectDto::code)
                .contains(
                        "FILENAME_LENGTH",
                        "FORBIDDEN_SYMBOL",
                        "LEGACY_FONT_KRUTI",
                        "FONT_SIZE_NOT_12PT",
                        "MISSING_PAGINATION");
    }

    @Test
    void imageOnlyBlankTextPdfFlagsMissingOcrLayer() throws Exception {
        byte[] imageOnlyPdf;
        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDPage page = new PDPage(PDRectangle.A4);
            doc.addPage(page);
            try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                cs.addRect(50, 50, 200, 100);
                cs.stroke();
            }
            doc.save(out);
            imageOnlyPdf = out.toByteArray();
        }

        DefectReportResponse report = validator.validate("scanned_annexure.pdf", imageOnlyPdf);

        assertThat(report.passed()).isFalse();
        assertThat(report.defects())
                .extracting(DefectDto::code)
                .contains("MISSING_OCR_LAYER");
    }

    @Test
    void waveCauseListExporterGeneratesGroupedParseablePdfUnder10Mb() throws Exception {
        WaveScheduleResponse schedule = new WaveScheduleResponse(
                "dkt-wave-01",
                "2026-12-03",
                420L,
                18.0,
                0.0,
                40,
                16,
                95.0,
                21.0,
                120.0,
                170.0,
                3,
                null,
                "LIVE_ENGINE",
                "/api/dockets/dkt-wave-01/pdf",
                List.of(
                        new WaveSlotDto("s1", "ODGJ010004212026", "COURT_01", 0, "10:30", "ADV_01", 1, 18, true, true, "SCHEDULED", 0, null),
                        new WaveSlotDto("s2", "ODGJ020001882026", "COURT_02", 1, "11:30", "ADV_02", 2, 15, false, false, "SCHEDULED", 2, "CPC Order XVII Rule 1: 2/3 adjournments used")),
                List.of("ODGJ030009992026"));

        byte[] pdfBytes = waveCauseListExporter.exportPdf(schedule);

        assertThat(pdfBytes.length).isGreaterThan(500);
        assertThat(pdfBytes.length).isLessThanOrEqualTo(10 * 1024 * 1024);

        try (PDDocument parsed = Loader.loadPDF(pdfBytes)) {
            String text = new PDFTextStripper().getText(parsed);
            assertThat(text).contains("COURT_01");
            assertThat(text).contains("ODGJ010004212026");
            assertThat(text).contains("10:30");
            assertThat(text).contains("COURT_02");
            assertThat(text).contains("ODGJ020001882026");
        }
    }

    @Test
    void nalsaLsmsPacketBuilderEmitsSchemaMappedJsonAndPdfUnder10Mb() throws Exception {
        IntakeEvaluationResponse intake = new IntakeEvaluationResponse(
                "tkt-lsms-01",
                "FRONT_OFFICE",
                false,
                0L,
                false,
                0,
                List.of(),
                "Redacted summary for senior citizen legal aid applicant in Cuttack.",
                List.of(),
                List.of(),
                List.of(new GateResultDto(
                        "OD_LSA_SEC12_R16",
                        "Eligibility & Scrutiny",
                        "ELIGIBLE_RULE_16_2_EXEMPT",
                        "Eligible under Rule 16(2) senior citizen exemption",
                        "REG_7_SCRUTINY_COMMITTEE",
                        List.of("Odisha SLSA Amendment Rules 2017 Rule 16(2)"))),
                false,
                "c6c928e9ccbf318b5f435afb74b00ff8a3d6a5d57dbd7bb5f9d538df39ba138b",
                "/api/intake/tkt-lsms-01/lsms",
                "LIVE_ENGINE");

        byte[] packetPdf = lsmsPacketBuilder.buildPacketPdf(intake);
        Map<String, Object> packetJson = lsmsPacketBuilder.buildPacketMetadata(intake, packetPdf.length);

        assertThat(packetPdf.length).isGreaterThan(500);
        assertThat(packetPdf.length).isLessThanOrEqualTo(10 * 1024 * 1024);
        assertThat(packetJson.get("targetPortal")).isEqualTo("scourtapp.nic.in/lsams");
        assertThat(packetJson.get("sourceMode")).isEqualTo("SANDBOX_ADAPTER_v2026.12");
        assertThat(packetJson.get("ticketId")).isEqualTo("tkt-lsms-01");

        try (PDDocument parsed = Loader.loadPDF(packetPdf)) {
            String text = new PDFTextStripper().getText(parsed);
            assertThat(text).contains("tkt-lsms-01");
            assertThat(text).contains("ELIGIBLE_RULE_16_2_EXEMPT");
        }
    }

    @Test
    void moharirValidatePdfEndpointRunsRealValidatorAndSanitizesPath() throws Exception {
        byte[] validPdf = buildValidVerdanaPdf();
        MockMultipartFile file = new MockMultipartFile(
                "file", "../../evil\\clean_filing.pdf", "application/pdf", validPdf);

        mockMvc.perform(multipart("/api/moharir/validate-pdf").file(file))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.filename").value("clean_filing.pdf"))
                .andExpect(jsonPath("$.passed").value(true))
                .andExpect(jsonPath("$.pageCount").value(2))
                .andExpect(jsonPath("$.sourceMode").value("LIVE_ENGINE"));
    }

    @Test
    void windowsQuoteInFilenameReportsForbiddenSymbolInsteadOfCrashing() throws Exception {
        byte[] validPdf = buildValidVerdanaPdf();
        DefectReportResponse report = validator.validate("case\"quote.pdf", validPdf);

        assertThat(report.passed()).isFalse();
        assertThat(report.defects())
                .extracting(DefectDto::code)
                .contains("FORBIDDEN_SYMBOL");
    }

    @Test
    void emptyPdfBytesRejectedWithIllegalArgumentException() {
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> validator.validate("empty.pdf", new byte[0]))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("empty");
    }

    private static byte[] buildValidVerdanaPdf() throws Exception {
        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            Path verdanaPath = Path.of("C:\\Windows\\Fonts\\verdana.ttf");
            PDFont font = Files.exists(verdanaPath)
                    ? PDType0Font.load(doc, verdanaPath.toFile())
                    : new PDType1Font(Standard14Fonts.FontName.HELVETICA);

            for (int pageNum = 1; pageNum <= 2; pageNum++) {
                PDPage page = new PDPage(PDRectangle.A4);
                doc.addPage(page);
                try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                    cs.beginText();
                    cs.setFont(font, 12);
                    cs.newLineAtOffset(72, 740);
                    cs.showText("IN THE COURT OF CIVIL JUDGE SENIOR DIVISION CUTTACK");
                    cs.endText();

                    cs.beginText();
                    cs.setFont(font, 12);
                    cs.newLineAtOffset(280, 36);
                    cs.showText("Page " + pageNum);
                    cs.endText();
                }
            }
            doc.save(out);
            return out.toByteArray();
        }
    }

    private static byte[] buildBrokenKruti10PtUnpaginatedPdf() throws Exception {
        try (PDDocument doc = new PDDocument(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            PDType1Font krutiSimulated = new PDType1Font(Standard14Fonts.FontName.HELVETICA);
            krutiSimulated.getCOSObject().setName(COSName.BASE_FONT, "KrutiDev010");

            for (int i = 0; i < 2; i++) {
                PDPage page = new PDPage(PDRectangle.A4);
                doc.addPage(page);
                try (PDPageContentStream cs = new PDPageContentStream(doc, page)) {
                    cs.beginText();
                    cs.setFont(krutiSimulated, 10);
                    cs.newLineAtOffset(72, 720);
                    cs.showText("Legacy non-unicode filing body in 10pt without page numbers");
                    cs.endText();
                }
            }
            doc.save(out);
            return out.toByteArray();
        }
    }
}
