package in.odisha.tarikh0.domain.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "case_records")
public class CaseRecordEntity {

    @Id
    private String cnr;

    @Column(name = "docket_id", nullable = false)
    private String docketId;

    @Column(name = "court_id", nullable = false)
    private String courtId;

    @Column(name = "case_type", nullable = false)
    private String caseType;

    @Column(name = "stage", nullable = false)
    private String stage;

    @Column(name = "advocate_id", nullable = false)
    private String advocateId;

    @Column(name = "urgency_tier", nullable = false)
    private int urgencyTier;

    @Column(name = "est_mins", nullable = false)
    private int estMins;

    @Column(name = "needs_jail_vc", nullable = false)
    private boolean needsJailVc;

    @Column(name = "readiness_status", nullable = false)
    private String readinessStatus;

    @Column(name = "summons_source", nullable = false)
    private String summonsSource;

    @Column(name = "passover_reason")
    private String passoverReason;

    @Column(name = "adjournments_used", nullable = false)
    private int adjournmentsUsed;

    @Column(name = "advocate_ids")
    private String advocateIdsCsv;

    @Column(name = "filing_year")
    private Integer filingYear;

    @Column(name = "party_flags")
    private String partyFlagsCsv;

    @Column(name = "notified_locked")
    private Boolean notifiedLocked;

    @Column(name = "notified_wave")
    private Integer notifiedWave;

    public CaseRecordEntity() {}

    public String getCnr() { return cnr; }
    public void setCnr(String cnr) { this.cnr = cnr; }
    public String getDocketId() { return docketId; }
    public void setDocketId(String docketId) { this.docketId = docketId; }
    public String getCourtId() { return courtId; }
    public void setCourtId(String courtId) { this.courtId = courtId; }
    public String getCaseType() { return caseType; }
    public void setCaseType(String caseType) { this.caseType = caseType; }
    public String getStage() { return stage; }
    public void setStage(String stage) { this.stage = stage; }
    public String getAdvocateId() { return advocateId; }
    public void setAdvocateId(String advocateId) { this.advocateId = advocateId; }
    public int getUrgencyTier() { return urgencyTier; }
    public void setUrgencyTier(int urgencyTier) { this.urgencyTier = urgencyTier; }
    public int getEstMins() { return estMins; }
    public void setEstMins(int estMins) { this.estMins = estMins; }
    public boolean isNeedsJailVc() { return needsJailVc; }
    public void setNeedsJailVc(boolean needsJailVc) { this.needsJailVc = needsJailVc; }
    public String getReadinessStatus() { return readinessStatus; }
    public void setReadinessStatus(String readinessStatus) { this.readinessStatus = readinessStatus; }
    public String getSummonsSource() { return summonsSource; }
    public void setSummonsSource(String summonsSource) { this.summonsSource = summonsSource; }
    public String getPassoverReason() { return passoverReason; }
    public void setPassoverReason(String passoverReason) { this.passoverReason = passoverReason; }
    public int getAdjournmentsUsed() { return adjournmentsUsed; }
    public void setAdjournmentsUsed(int adjournmentsUsed) { this.adjournmentsUsed = adjournmentsUsed; }
    public String getAdvocateIdsCsv() { return advocateIdsCsv; }
    public void setAdvocateIdsCsv(String advocateIdsCsv) { this.advocateIdsCsv = advocateIdsCsv; }
    public Integer getFilingYear() { return filingYear; }
    public void setFilingYear(Integer filingYear) { this.filingYear = filingYear; }
    public String getPartyFlagsCsv() { return partyFlagsCsv; }
    public void setPartyFlagsCsv(String partyFlagsCsv) { this.partyFlagsCsv = partyFlagsCsv; }
    public Boolean getNotifiedLocked() { return notifiedLocked; }
    public void setNotifiedLocked(Boolean notifiedLocked) { this.notifiedLocked = notifiedLocked; }
    public Integer getNotifiedWave() { return notifiedWave; }
    public void setNotifiedWave(Integer notifiedWave) { this.notifiedWave = notifiedWave; }
}
