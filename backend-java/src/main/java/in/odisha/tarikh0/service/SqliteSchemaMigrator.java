package in.odisha.tarikh0.service;

import jakarta.annotation.PostConstruct;
import java.sql.Connection;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import javax.sql.DataSource;
import org.springframework.stereotype.Component;

/**
 * Ensures new columns added to CaseRecordEntity and WaveSlotEntity exist
 * on pre-existing SQLite WAL databases created before schema.sql updates.
 */
@Component
public class SqliteSchemaMigrator {

    private final DataSource dataSource;

    public SqliteSchemaMigrator(DataSource dataSource) {
        this.dataSource = dataSource;
    }

    @PostConstruct
    public void migrate() {
        ensureColumns("case_records", Map.of(
                "advocate_ids", "TEXT",
                "filing_year", "INTEGER",
                "party_flags", "TEXT",
                "notified_locked", "INTEGER DEFAULT 0",
                "notified_wave", "INTEGER"));
        ensureColumns("wave_slots", Map.of(
                "schedule_reason", "TEXT"));
    }

    private void ensureColumns(String tableName, Map<String, String> requiredColumns) {
        try (Connection conn = dataSource.getConnection();
                Statement stmt = conn.createStatement()) {
            Set<String> existing = new HashSet<>();
            try (ResultSet rs = stmt.executeQuery("PRAGMA table_info(" + tableName + ")")) {
                while (rs.next()) {
                    existing.add(rs.getString("name").toLowerCase());
                }
            }
            if (existing.isEmpty()) {
                return;
            }
            for (Map.Entry<String, String> entry : requiredColumns.entrySet()) {
                if (!existing.contains(entry.getKey().toLowerCase())) {
                    stmt.execute("ALTER TABLE " + tableName + " ADD COLUMN " + entry.getKey() + " " + entry.getValue());
                }
            }
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to migrate SQLite table " + tableName, ex);
        }
    }
}
