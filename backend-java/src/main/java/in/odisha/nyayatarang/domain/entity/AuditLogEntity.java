package in.odisha.nyayatarang.domain.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "audit_logs")
public class AuditLogEntity {

    @Id
    private String id;

    @Column(name = "event_type", nullable = false)
    private String eventType;

    @Column(name = "ref_id", nullable = false)
    private String refId;

    @Column(name = "outbound_bytes", nullable = false)
    private long outboundBytes;

    @Column(name = "egress_blocked", nullable = false)
    private boolean egressBlocked;

    @Column(name = "payload_summary", nullable = false)
    private String payloadSummary;

    @Column(name = "created_at", nullable = false)
    private String createdAt;

    public AuditLogEntity() {}

    public String getId() { return id; }
    public void setId(String id) { this.id = id; }
    public String getEventType() { return eventType; }
    public void setEventType(String eventType) { this.eventType = eventType; }
    public String getRefId() { return refId; }
    public void setRefId(String refId) { this.refId = refId; }
    public long getOutboundBytes() { return outboundBytes; }
    public void setOutboundBytes(long outboundBytes) { this.outboundBytes = outboundBytes; }
    public boolean isEgressBlocked() { return egressBlocked; }
    public void setEgressBlocked(boolean egressBlocked) { this.egressBlocked = egressBlocked; }
    public String getPayloadSummary() { return payloadSummary; }
    public void setPayloadSummary(String payloadSummary) { this.payloadSummary = payloadSummary; }
    public String getCreatedAt() { return createdAt; }
    public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }
}
