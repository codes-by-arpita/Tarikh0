package in.odisha.nyayatarang.config;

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
            @Value("${nyayatarang.sidecar.base-url}") String baseUrl,
            @Value("${nyayatarang.sidecar.connect-timeout-ms:3000}") int connectTimeoutMs,
            @Value("${nyayatarang.sidecar.read-timeout-ms:10000}") int readTimeoutMs) {
        SimpleClientHttpRequestFactory factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(Duration.ofMillis(connectTimeoutMs));
        factory.setReadTimeout(Duration.ofMillis(readTimeoutMs));

        return RestClient.builder()
                .baseUrl(baseUrl)
                .requestFactory(factory)
                .build();
    }
}
