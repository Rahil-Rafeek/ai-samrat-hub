package com.aisamrat.examhub.entity;

import jakarta.persistence.*;

@Entity
@Table(
        name = "examination_batch_statuses",
        uniqueConstraints = @UniqueConstraint(
                name = "uk_examination_batch",
                columnNames = {"examination_id", "batch_key"}
        )
)
public class ExaminationBatchStatus {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "examination_id", nullable = false)
    private Examination examination;

    @Column(name = "batch_key", nullable = false, length = 50)
    private String batchKey;

    @Column(name = "batch_name", nullable = false, length = 150)
    private String batchName;

    @Column(nullable = false)
    private boolean active = false;

    public ExaminationBatchStatus() {}

    public ExaminationBatchStatus(Examination examination, String batchKey, String batchName) {
        this.examination = examination;
        this.batchKey = batchKey;
        this.batchName = batchName;
    }

    public Long getId() { return id; }
    public Examination getExamination() { return examination; }
    public String getBatchKey() { return batchKey; }
    public String getBatchName() { return batchName; }
    public boolean isActive() { return active; }
    public void setActive(boolean active) { this.active = active; }
}
