package in.odisha.tarikh0.pdf;

import in.odisha.tarikh0.domain.dto.ContractsDto.DefectDto;
import in.odisha.tarikh0.domain.dto.ContractsDto.DefectReportResponse;
import java.io.IOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDResources;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.pdfbox.text.TextPosition;
import org.springframework.stereotype.Service;

/**
 * Validates PDFs against the Orissa District Court e-Filing Rules, 2024
 * using Apache PDFBox 3.x (filename length/symbols, embedded fonts, 12pt size,
 * extractable OCR text layer, and bottom-margin sequential pagination).
 */
@Service
public class OrissaEFilingValidator {

    private static final int MAX_FILENAME_BASE_LENGTH = 45;
    private static final Pattern FORBIDDEN_SYMBOLS = Pattern.compile("[\"'#%]");
    private static final Pattern LEGACY_ODIA_FONTS = Pattern.compile("(kruti|devlys|akruti)", Pattern.CASE_INSENSITIVE);
    private static final Pattern ALLOWED_UNICODE_FONTS = Pattern.compile(
            "(verdana|noto\\s*sans\\s*(?:oriya|odia)|kalinga|nirmala)",
            Pattern.CASE_INSENSITIVE);
    private static final float REQUIRED_FONT_SIZE_PT = 12.0f;
    private static final float FONT_SIZE_TOLERANCE_PT = 0.75f;

    public DefectReportResponse validate(String rawFilename, byte[] pdfBytes) {
        String sanitizedName = sanitizeFilename(rawFilename);
        List<DefectDto> defects = new ArrayList<>();

        validateFilename(sanitizedName, defects);

        if (pdfBytes != null && pdfBytes.length == 0) {
            throw new IllegalArgumentException("Uploaded PDF file is empty.");
        }

        if (pdfBytes == null) {
            return new DefectReportResponse(
                    sanitizedName,
                    defects.isEmpty(),
                    0,
                    Instant.now().toString(),
                    "LIVE_ENGINE",
                    List.copyOf(defects));
        }

        int pageCount;
        try (PDDocument document = Loader.loadPDF(pdfBytes)) {
            pageCount = document.getNumberOfPages();
            if (pageCount == 0) {
                defects.add(new DefectDto(
                        "EMPTY_PDF",
                        "ERROR",
                        null,
                        "PDF document contains 0 pages.",
                        "Orissa District Court e-Filing Rules 2024 Rule 6"));
            }
            for (int pageNum = 1; pageNum <= pageCount; pageNum++) {
                PDPage page = document.getPage(pageNum - 1);
                inspectPageFonts(page, pageNum, defects);
                String pageText = extractPageText(document, pageNum);
                if (pageText.isBlank()) {
                    defects.add(new DefectDto(
                            "MISSING_OCR_LAYER",
                            "ERROR",
                            pageNum,
                            "Page " + pageNum + " contains no extractable text layer (un-OCR'd image scan).",
                            "Orissa District Court e-Filing Rules 2024 Rule 6(3)"));
                } else {
                    inspectPageFontSize(document, pageNum, defects);
                    inspectPagePagination(pageText, pageNum, defects);
                }
            }
        } catch (IOException ex) {
            throw new IllegalArgumentException("Malformed or unreadable PDF document: " + ex.getMessage(), ex);
        }

        return new DefectReportResponse(
                sanitizedName,
                defects.isEmpty(),
                pageCount,
                Instant.now().toString(),
                "LIVE_ENGINE",
                List.copyOf(defects));
    }

    public static String sanitizeFilename(String rawFilename) {
        if (rawFilename == null || rawFilename.isBlank()) {
            throw new IllegalArgumentException("A PDF file or non-blank filename must be provided.");
        }
        String normalized = rawFilename.replace('\0', ' ').replace('\\', '/').trim();
        int lastSlash = normalized.lastIndexOf('/');
        String baseName = (lastSlash >= 0) ? normalized.substring(lastSlash + 1).trim() : normalized;
        if (baseName.isEmpty()) {
            throw new IllegalArgumentException("Filename could not be resolved.");
        }
        return baseName;
    }

    private static void validateFilename(String filename, List<DefectDto> defects) {
        String baseName = filename.toLowerCase(Locale.ROOT).endsWith(".pdf")
                ? filename.substring(0, filename.length() - 4)
                : filename;
        if (baseName.length() > MAX_FILENAME_BASE_LENGTH) {
            defects.add(new DefectDto(
                    "FILENAME_LENGTH",
                    "ERROR",
                    null,
                    "Filename base '" + baseName + "' is " + baseName.length()
                            + " chars (max " + MAX_FILENAME_BASE_LENGTH + " chars excluding .pdf).",
                    "Orissa District Court e-Filing Rules 2024 Rule 4(a)"));
        }
        if (FORBIDDEN_SYMBOLS.matcher(filename).find()) {
            defects.add(new DefectDto(
                    "FORBIDDEN_SYMBOL",
                    "ERROR",
                    null,
                    "Filename contains forbidden characters (\" ' # %): " + filename,
                    "Orissa District Court e-Filing Rules 2024 Rule 4(b)"));
        }
    }

    private static void inspectPageFonts(PDPage page, int pageNum, List<DefectDto> defects) throws IOException {
        PDResources resources = page.getResources();
        if (resources == null) {
            return;
        }
        boolean hasAnyFont = false;
        boolean hasLegacyFont = false;
        boolean hasAllowedUnicodeFont = false;
        StringBuilder detectedFonts = new StringBuilder();

        for (COSName fontKey : resources.getFontNames()) {
            PDFont font = resources.getFont(fontKey);
            if (font == null) {
                continue;
            }
            hasAnyFont = true;
            String baseName = stripSubsetPrefix(font.getName());
            String descriptorName = (font.getFontDescriptor() != null)
                    ? stripSubsetPrefix(font.getFontDescriptor().getFontName())
                    : "";
            String combined = (baseName + " " + descriptorName).trim();
            if (!detectedFonts.isEmpty()) {
                detectedFonts.append(", ");
            }
            detectedFonts.append(baseName.isEmpty() ? descriptorName : baseName);

            if (LEGACY_ODIA_FONTS.matcher(combined).find()) {
                hasLegacyFont = true;
            }
            if (ALLOWED_UNICODE_FONTS.matcher(combined).find()) {
                hasAllowedUnicodeFont = true;
            }
        }

        if (hasLegacyFont) {
            defects.add(new DefectDto(
                    "LEGACY_FONT_KRUTI",
                    "ERROR",
                    pageNum,
                    "Legacy non-Unicode font detected on page " + pageNum + " (" + detectedFonts + "). Convert to Unicode Odia / Verdana.",
                    "Orissa District Court e-Filing Rules 2024 Rule 5(2)"));
        } else if (hasAnyFont && !hasAllowedUnicodeFont) {
            defects.add(new DefectDto(
                    "MISSING_VERDANA_OR_UNICODE_ODIA",
                    "WARNING",
                    pageNum,
                    "Page " + pageNum + " uses non-standard font(s) (" + detectedFonts
                            + "); expected Verdana or Unicode Odia (Noto Sans Oriya/Odia, Kalinga, Nirmala).",
                    "Orissa District Court e-Filing Rules 2024 Rule 5(1)"));
        }
    }

    private static String extractPageText(PDDocument document, int pageNum) throws IOException {
        PDFTextStripper stripper = new PDFTextStripper();
        stripper.setStartPage(pageNum);
        stripper.setEndPage(pageNum);
        return stripper.getText(document);
    }

    private static void inspectPageFontSize(PDDocument document, int pageNum, List<DefectDto> defects) throws IOException {
        List<Float> non12PtSizes = new ArrayList<>();
        int[] glyphCounts = new int[2]; // [0] = total non-blank, [1] = non-12pt
        PDFTextStripper sizeStripper = new PDFTextStripper() {
            @Override
            protected void writeString(String text, List<TextPosition> textPositions) throws IOException {
                for (TextPosition tp : textPositions) {
                    String unicode = tp.getUnicode();
                    if (unicode == null || unicode.isBlank()) {
                        continue;
                    }
                    glyphCounts[0]++;
                    float pt = tp.getFontSizeInPt();
                    if (pt > 0.0f && Math.abs(pt - REQUIRED_FONT_SIZE_PT) > FONT_SIZE_TOLERANCE_PT) {
                        glyphCounts[1]++;
                        if (!non12PtSizes.contains(pt)) {
                            non12PtSizes.add(pt);
                        }
                    }
                }
                super.writeString(text, textPositions);
            }
        };
        sizeStripper.setStartPage(pageNum);
        sizeStripper.setEndPage(pageNum);
        sizeStripper.getText(document);

        // Allow minor headers/footers/page numbers; flag when non-12pt text is substantial (>25% or >=15 glyphs).
        if (!non12PtSizes.isEmpty() && (glyphCounts[1] >= 15 || (glyphCounts[0] > 0 && (glyphCounts[1] * 1.0 / glyphCounts[0]) > 0.25))) {
            defects.add(new DefectDto(
                    "FONT_SIZE_NOT_12PT",
                    "ERROR",
                    pageNum,
                    "Page " + pageNum + " contains substantial text at non-12pt size(s): " + non12PtSizes + ".",
                    "Orissa District Court e-Filing Rules 2024 Rule 5(1)"));
        }
    }

    private static void inspectPagePagination(String pageText, int pageNum, List<DefectDto> defects) {
        List<String> nonEmptyLines = pageText.lines()
                .map(String::trim)
                .filter(l -> !l.isEmpty())
                .toList();
        if (nonEmptyLines.isEmpty()) {
            return;
        }
        int startIdx = Math.max(0, nonEmptyLines.size() - 3);
        String bottomRegion = String.join(" ", nonEmptyLines.subList(startIdx, nonEmptyLines.size()));
        Pattern pageNumPattern = Pattern.compile(
                "(?i)(?:^|\\b)(?:page\\s*)?" + pageNum + "(?:\\s*(?:/|of)\\s*\\d+)?(?:\\b|$)");
        if (!pageNumPattern.matcher(bottomRegion).find()) {
            defects.add(new DefectDto(
                    "MISSING_PAGINATION",
                    "WARNING",
                    pageNum,
                    "Sequential page number " + pageNum + " missing from bottom margin.",
                    "Orissa District Court e-Filing Rules 2024 Rule 7"));
        }
    }

    private static String stripSubsetPrefix(String fontName) {
        if (fontName == null) {
            return "";
        }
        int plusIdx = fontName.indexOf('+');
        return (plusIdx >= 0 && plusIdx + 1 < fontName.length())
                ? fontName.substring(plusIdx + 1)
                : fontName;
    }
}
