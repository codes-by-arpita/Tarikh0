package in.odisha.nyayatarang.domain.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

@Entity
@Table(name = "intake_tickets")
public class IntakeTicketEntity {

    @Id
    @Column(name = "ticket_id")
    private String ticketId;

    @Column(name = "channel", nullable = false)
    private String channel;

    @Column(name = "sealed_cover", nullable = false)
    private boolean sealedCover;

    @Column(name = "eligibility_status", nullable = false)
    private String eligibilityStatus;

    @Column(name = "gates_json", nullable = false)
    private String gatesJson;

    @Column(name = "audio_anchors_json")
    private String audioAnchorsJson;

    @Column(name = "pla_consent_logged", nullable = false)
    private boolean plaConsentLogged;

    @Column(name = "pla_consent_at")
    private String plaConsentAt;

    @Column(name = "rule_bundle_hash", nullable = false)
    private String ruleBundleHash;

    @Column(name = "lsms_packet_path")
    private String lsmsPacketPath;

    @Column(name = "created_at", nullable = false)
    private String createdAt;

    public IntakeTicketEntity() {}

    public String getTicketId() { return ticketId; }
    public void setTicketId(String ticketId) { this.ticketId = ticketId; }
    public String getChannel() { return channel; }
    public void setChannel(String channel) { this.channel = channel; }
    public boolean isSealedCover() { return sealedCover; }
    public void setSealedCover(boolean sealedCover) { this.sealedCover = sealedCover; }
    public String getEligibilityStatus() { return eligibilityStatus; }
    public void setEligibilityStatus(String eligibilityStatus) { this.eligibilityStatus = eligibilityStatus; }
    public String getGatesJson() { return gatesJson; }
    public void setGatesJson(String gatesJson) { this.gatesJson = gatesJson; }
    public String getAudioAnchorsJson() { return audioAnchorsJson; }
    public void setAudioAnchorsJson(String audioAnchorsJson) { this.audioAnchorsJson = audioAnchorsJson; }
    public boolean isPlaConsentLogged() { return plaConsentLogged; }
    public void setPlaConsentLogged(boolean plaConsentLogged) { this.plaConsentLogged = plaConsentLogged; }
    public String getPlaConsentAt() { return plaConsentAt; }
    public void setPlaConsentAt(String plaConsentAt) { this.plaConsentAt = plaConsentAt; }
    public String getRuleBundleHash() { return ruleBundleHash; }
    public void setRuleBundleHash(String ruleBundleHash) { this.ruleBundleHash = ruleBundleHash; }
    public String getLsmsPacketPath() { return lsmsPacketPath; }
    public void setLsmsPacketPath(String lsmsPacketPath) { this.lsmsPacketPath = lsmsPacketPath; }
    public String getCreatedAt() { return createdAt; }
    public void setCreatedAt(String createdAt) { this.createdAt = createdAt; }
}
