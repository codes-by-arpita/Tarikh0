package in.odisha.tarikh0.config;

import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

/**
 * Typed HTTP RestClient bridge to the local Python FastAPI sidecar (:8000).
 */
@Configuration
public class RestClientConfig {

    @Bean
    public RestClient mlSidecarRestClient(
            @Value("${tarikh0.sidecar.base-url}") String baseUrl,
            @Value("${tarikh0.sidecar.connect-timeout-ms:3000}") int connectTimeoutMs,
            @Value("${tarikh0.sidecar.read-timeout-ms:10000}") int readTimeoutMs) {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofMillis(connectTimeoutMs));
        factory.setReadTimeout(Duration.ofMillis(readTimeoutMs));

        String normalizedBaseUrl = baseUrl == null ? "" : baseUrl.trim();
        while (normalizedBaseUrl.endsWith("/")) {
            normalizedBaseUrl = normalizedBaseUrl.substring(0, normalizedBaseUrl.length() - 1);
        }
        if (!normalizedBaseUrl.isEmpty()
                && !normalizedBaseUrl.startsWith("http://")
                && !normalizedBaseUrl.startsWith("https://")) {
            normalizedBaseUrl = "http://" + normalizedBaseUrl;
        }

        return RestClient.builder()
                .baseUrl(normalizedBaseUrl)
                .requestFactory(factory)
                .build();
    }
}
