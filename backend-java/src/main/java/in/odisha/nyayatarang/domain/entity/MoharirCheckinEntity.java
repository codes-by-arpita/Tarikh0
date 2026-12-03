package in.odisha.nyayatarang.domain.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "moharir_checkins")
public class MoharirCheckinEntity {

    @Id
    private String id;

    @Column(name = "cnr", nullable = false)
    private String cnr;

    @Column(name = "clerk_welfare_id", nullable = false)
    private String clerkWelfareId;

    @Column(name = "party_present", nullable = false)
    private boolean partyPresent;

    @Column(name = "witness_present", nullable = false)
    private boolean witnessPresent;

    @Column(name = "checked_in_at", nullable = false)
    private String checkedInAt;

    @Column(name = "client_request_id", nullable = false, unique = true)
    private String clientRequestId;

    public MoharirCheckinEntity() {}

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getCnr() { return cnr; }
    public void setCnr(String cnr) { this.cnr = cnr; }
    public String getClerkWelfareId() { return clerkWelfareId; }
    public void setClerkWelfareId(String clerkWelfareId) { this.clerkWelfareId = clerkWelfareId; }
    public boolean isPartyPresent() { return partyPresent; }
    public void setPartyPresent(boolean partyPresent) { this.partyPresent = partyPresent; }
    public boolean isWitnessPresent() { return witnessPresent; }
    public void setWitnessPresent(boolean witnessPresent) { this.witnessPresent = witnessPresent; }
    public String getCheckedInAt() { return checkedInAt; }
    public void setCheckedInAt(String checkedInAt) { this.checkedInAt = checkedInAt; }
    public String getClientRequestId() { return clientRequestId; }
    public void setClientRequestId(String clientRequestId) { this.clientRequestId = clientRequestId; }
}
