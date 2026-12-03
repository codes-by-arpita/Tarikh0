package in.odisha.nyayatarang.config;

import jakarta.annotation.PostConstruct;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import javax.sql.DataSource;
import org.springframework.context.annotation.Configuration;

/**
 * Ensures the local SQLite data directory exists and enforces WAL mode,
 * busy timeout, and foreign key PRAGMAs on the single-writer connection.
 */
@Configuration
public class SqlitePragmaInitializer {

    static {
        try {
            Files.createDirectories(Path.of("./data"));
        } catch (IOException e) {
            throw new IllegalStateException("Failed to create local SQLite ./data directory", e);
        }
    }

    private final DataSource dataSource;

    public SqlitePragmaInitializer(DataSource dataSource) {
        this.dataSource = dataSource;
    }

    @PostConstruct
    public void applyPragmas() {
        try (Connection conn = dataSource.getConnection();
             Statement stmt = conn.createStatement()) {
            stmt.execute("PRAGMA journal_mode=WAL;");
            stmt.execute("PRAGMA synchronous=NORMAL;");
            stmt.execute("PRAGMA busy_timeout=5000;");
            stmt.execute("PRAGMA foreign_keys=ON;");
        } catch (SQLException e) {
            throw new IllegalStateException("Failed to initialize SQLite WAL PRAGMAs", e);
        }
    }
}
