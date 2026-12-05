package in.odisha.tarikh0.domain.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "wave_slots")
public class WaveSlotEntity {

    @Id
    private String id;

    @Column(name = "docket_id", nullable = false)
    private String docketId;

    @Column(name = "cnr", nullable = false)
    private String cnr;

    @Column(name = "court_id", nullable = false)
    private String courtId;

    @Column(name = "wave_index", nullable = false)
    private int waveIndex;

    @Column(name = "wave_label", nullable = false)
    private String waveLabel;

    @Column(name = "notified_locked", nullable = false)
    private boolean notifiedLocked;

    @Column(name = "status", nullable = false)
    private String status;

    @Column(name = "schedule_reason")
    private String scheduleReason;

    public WaveSlotEntity() {}

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getDocketId() { return docketId; }
    public void setDocketId(String docketId) { this.docketId = docketId; }
    public String getCnr() { return cnr; }
    public void setCnr(String cnr) { this.cnr = cnr; }
    public String getCourtId() { return courtId; }
    public void setCourtId(String courtId) { this.courtId = courtId; }
    public int getWaveIndex() { return waveIndex; }
    public void setWaveIndex(int waveIndex) { this.waveIndex = waveIndex; }
    public String getWaveLabel() { return waveLabel; }
    public void setWaveLabel(String waveLabel) { this.waveLabel = waveLabel; }
    public boolean isNotifiedLocked() { return notifiedLocked; }
    public void setNotifiedLocked(boolean notifiedLocked) { this.notifiedLocked = notifiedLocked; }
    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }
    public String getScheduleReason() { return scheduleReason; }
    public void setScheduleReason(String scheduleReason) { this.scheduleReason = scheduleReason; }
}
