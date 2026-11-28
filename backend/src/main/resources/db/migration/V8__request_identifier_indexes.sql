CREATE INDEX IF NOT EXISTS idx_visit_requests_uuid
  ON visit_requests(uuid);
CREATE INDEX IF NOT EXISTS idx_visit_requests_request_code
  ON visit_requests(request_code);
