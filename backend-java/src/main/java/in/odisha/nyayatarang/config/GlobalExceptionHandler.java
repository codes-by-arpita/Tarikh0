package in.odisha.nyayatarang.config;

import java.net.URI;
import java.util.LinkedHashMap;
import java.util.Map;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClientResponseException;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

/**
 * Maps sidecar timeouts, malformed files, and validation failures to RFC 7807 ProblemDetail.
 */
@RestControllerAdvice
public class GlobalExceptionHandler extends ResponseEntityExceptionHandler {

    @Override
    protected ResponseEntity<Object> handleMethodArgumentNotValid(
            MethodArgumentNotValidException ex,
            HttpHeaders headers,
            HttpStatusCode status,
            WebRequest request) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(
                HttpStatus.BAD_REQUEST,
                "Request validation failed for one or more fields.");
        pd.setTitle("Validation Error");
        pd.setType(URI.create("https://nyayatarang.odisha.gov.in/errors/validation"));
        Map<String, String> fieldErrors = new LinkedHashMap<>();
        for (FieldError fe : ex.getBindingResult().getFieldErrors()) {
            fieldErrors.put(fe.getField(), fe.getDefaultMessage());
        }
        pd.setProperty("fieldErrors", fieldErrors);
        return handleExceptionInternal(ex, pd, headers, HttpStatus.BAD_REQUEST, request);
    }

    @ExceptionHandler(ResourceAccessException.class)
    public ProblemDetail handleSidecarTimeout(ResourceAccessException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(
                HttpStatus.GATEWAY_TIMEOUT,
                "Local Python AI/Solver sidecar (:8000) unreachable or timed out.");
        pd.setTitle("Sidecar Gateway Timeout");
        pd.setType(URI.create("https://nyayatarang.odisha.gov.in/errors/sidecar-timeout"));
        return pd;
    }

    @ExceptionHandler(RestClientResponseException.class)
    public ProblemDetail handleSidecarHttpError(RestClientResponseException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(
                HttpStatus.BAD_GATEWAY,
                "Local Python AI/Solver sidecar (:8000) returned HTTP " + ex.getStatusCode().value() + ".");
        pd.setTitle("Sidecar Upstream Error");
        pd.setType(URI.create("https://nyayatarang.odisha.gov.in/errors/sidecar-upstream-error"));
        return pd;
    }

    @ExceptionHandler(IllegalArgumentException.class)
    public ProblemDetail handleMalformedInput(IllegalArgumentException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, ex.getMessage());
        pd.setTitle("Malformed Request or File");
        pd.setType(URI.create("https://nyayatarang.odisha.gov.in/errors/bad-request"));
        return pd;
    }

    @ExceptionHandler(IllegalStateException.class)
    public ProblemDetail handleIllegalState(IllegalStateException ex) {
        ProblemDetail pd = ProblemDetail.forStatusAndDetail(HttpStatus.UNPROCESSABLE_ENTITY, ex.getMessage());
        pd.setTitle("Domain Rule or Integrity Error");
        pd.setType(URI.create("https://nyayatarang.odisha.gov.in/errors/unprocessable"));
        return pd;
    }
}
