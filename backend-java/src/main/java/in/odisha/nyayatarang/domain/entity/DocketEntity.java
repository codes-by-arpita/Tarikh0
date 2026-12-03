package in.odisha.nyayatarang.domain.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "dockets")
public class DocketEntity {

    @Id
    private String id;

    @Column(name = "schedule_date", nullable = false)
    private String scheduleDate;

    @Column(name = "district_name", nullable = false)
    private String districtName;

    @Column(name = "source_filename", nullable = false)
    private String sourceFilename;

    @Column(name = "total_cases", nullable = false)
    private int totalCases;

    @Column(name = "ready_count", nullable = false)
    private int readyCount;

    @Column(name = "passover_count", nullable = false)
    private int passoverCount;

    @Column(name = "solve_time_ms")
    private Long solveTimeMs;

    @Column(name = "metrics_json")
    private String metricsJson;

    @Column(name = "created_at", nullable = false)
    private String createdAt;

    public DocketEntity() {}

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getScheduleDate() { return scheduleDate; }
    public void setScheduleDate(String scheduleDate) { this.scheduleDate = scheduleDate; }
    public String getDistrictName() { return districtName; }
    public void setDistrictName(String districtName) { this.districtName = districtName; }
    public String getSourceFilename() { return sourceFilename; }
    public void setSourceFilename(String sourceFilename) { this.sourceFilename = sourceFilename; }
    public int getTotalCases() { return totalCases; }
    public void setTotalCases(int totalCases) { this.totalCases = totalCases; }
    public int getReadyCount() { return readyCount; }
    public void setReadyCount(int readyCount) { this.readyCount = readyCount; }
    public int getPassoverCount() { return passoverCount; }
    public void setPassoverCount(int passoverCount) { this.passoverCount = passoverCount; }
    public Long getSolveTimeMs() { return solveTimeMs; }
    public void setSolveTimeMs(Long solveTimeMs) { this.solveTimeMs = solveTimeMs; }
    public String getMetricsJson() { return metricsJson; }
    public void setMetricsJson(String metricsJson) { this.metricsJson = metricsJson; }
    public String getCreatedAt() { return createdAt; }
    public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }
}
