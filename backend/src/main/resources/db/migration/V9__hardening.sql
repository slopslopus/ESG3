-- V9: hardening follow-ups that must not touch V1-V8 checksums.
-- 1. visitors.document_number: backfill legacy NULLs, then enforce NOT NULL + length 1..30.
-- 2. visit_request_code_seq: advance from MAX(request_code), forward-only.
-- 3. B-tree lookup indexes for note authors, session expiry and audit entity links.

UPDATE visitors
SET document_number = '0000 000000'
WHERE document_number IS NULL;

ALTER TABLE visitors ALTER COLUMN document_number SET NOT NULL;

ALTER TABLE visitors ADD CONSTRAINT ck_visitors_document_number
    CHECK (char_length(document_number) BETWEEN 1 AND 30);

SELECT setval('visit_request_code_seq',
    GREATEST(
        (SELECT last_value FROM visit_request_code_seq),
        COALESCE((SELECT MAX(CAST(SUBSTRING(request_code FROM 4) AS INTEGER))
                  FROM visit_requests
                  WHERE request_code ~ '^VR-[0-9]+$'), 0)));

CREATE INDEX IF NOT EXISTS idx_visit_notes_author
    ON visit_notes(author_id);
CREATE INDEX IF NOT EXISTS idx_refresh_sessions_expires
    ON refresh_sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_audit_events_entity_uuid
    ON audit_events(entity_uuid);
