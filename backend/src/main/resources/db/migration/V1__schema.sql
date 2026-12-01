CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE employees (
    id BIGSERIAL PRIMARY KEY,
    full_name VARCHAR(150) NOT NULL CHECK (char_length(full_name) BETWEEN 2 AND 150),
    department VARCHAR(100) NOT NULL CHECK (char_length(department) BETWEEN 2 AND 100),
    role VARCHAR(20) NOT NULL
        CHECK (role IN ('SECURITY', 'HR', 'IT', 'FINANCE', 'SALES', 'OTHER')),
    uuid UUID NOT NULL UNIQUE,
    active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE visitors (
    id BIGSERIAL PRIMARY KEY,
    full_name VARCHAR(150) NOT NULL CHECK (char_length(full_name) BETWEEN 2 AND 150),
    document_type VARCHAR(20) NOT NULL
        CHECK (document_type IN ('PASSPORT', 'DRIVER_LICENSE', 'MILITARY_ID', 'OTHER')),
    document_number VARCHAR(30) NOT NULL CHECK (char_length(document_number) BETWEEN 1 AND 30)
);

CREATE TABLE visit_requests (
    id BIGSERIAL PRIMARY KEY,
    visitor_id BIGINT NOT NULL REFERENCES visitors(id) ON DELETE RESTRICT,
    host_id BIGINT NOT NULL REFERENCES employees(id) ON DELETE RESTRICT,
    purpose TEXT NOT NULL CHECK (char_length(purpose) BETWEEN 5 AND 1000),
    visit_date DATE NOT NULL CHECK (visit_date <= CURRENT_DATE + INTERVAL '6 months'),
    time_from TIME NOT NULL,
    time_to TIME NOT NULL,
    status VARCHAR(20) NOT NULL
        CHECK (status IN ('SUBMITTED', 'ISSUED', 'COMPLETED', 'CANCELLED')),
    pass_number VARCHAR(30) UNIQUE,
    arrived_at TIMESTAMP,
    left_at TIMESTAMP,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    uuid UUID NOT NULL UNIQUE,
    request_code VARCHAR(20) NOT NULL UNIQUE,
    guest_count INT NOT NULL DEFAULT 1 CHECK (guest_count BETWEEN 1 AND 50),
    needs_escort BOOLEAN NOT NULL DEFAULT FALSE,
    version BIGINT NOT NULL DEFAULT 0,
    archived BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
    CHECK (time_from < time_to),
    CHECK (time_from >= TIME '08:00' AND time_to <= TIME '20:00'),
    CHECK ((time_to - time_from) BETWEEN INTERVAL '15 minutes' AND INTERVAL '12 hours'),
    CHECK (left_at IS NULL OR (arrived_at IS NOT NULL AND left_at >= arrived_at)),
    CHECK ((status IN ('ISSUED', 'COMPLETED') AND pass_number IS NOT NULL AND pass_number ~ '^PASS-[0-9]{3,6}$')
        OR (status IN ('SUBMITTED', 'CANCELLED') AND pass_number IS NULL))
);

CREATE TABLE users (
    id BIGSERIAL PRIMARY KEY,
    uuid UUID NOT NULL UNIQUE,
    email VARCHAR(255) NOT NULL UNIQUE,
    name VARCHAR(150) NOT NULL CHECK (char_length(name) BETWEEN 2 AND 150),
    password_hash VARCHAR(255) NOT NULL,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
    failed_attempts INT NOT NULL DEFAULT 0,
    locked_until TIMESTAMP NULL
);

CREATE TABLE visit_notes (
    id BIGSERIAL PRIMARY KEY,
    uuid UUID NOT NULL UNIQUE,
    request_id BIGINT NOT NULL REFERENCES visit_requests(id) ON DELETE CASCADE,
    author_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    text TEXT NOT NULL CHECK (char_length(text) BETWEEN 1 AND 2000),
    pinned BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE visit_tags (
    id BIGSERIAL PRIMARY KEY,
    name VARCHAR(50) NOT NULL UNIQUE CHECK (char_length(name) BETWEEN 1 AND 50)
);

CREATE TABLE visit_request_tags (
    request_id BIGINT NOT NULL REFERENCES visit_requests(id) ON DELETE CASCADE,
    tag_id BIGINT NOT NULL REFERENCES visit_tags(id) ON DELETE CASCADE,
    PRIMARY KEY (request_id, tag_id)
);

CREATE TABLE user_roles (
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role VARCHAR(20) NOT NULL
        CHECK (role IN ('VIEWER', 'OPERATOR', 'ADMIN')),
    PRIMARY KEY (user_id, role)
);

CREATE TABLE refresh_sessions (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_hash VARCHAR(255) NOT NULL UNIQUE,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    expires_at TIMESTAMP NOT NULL,
    revoked_at TIMESTAMP NULL,
    ip VARCHAR(45),
    user_agent VARCHAR(500)
);

CREATE TABLE audit_events (
    id BIGSERIAL PRIMARY KEY,
    user_id BIGINT NULL REFERENCES users(id) ON DELETE SET NULL,
    event_type VARCHAR(50) NOT NULL,
    entity_type VARCHAR(50) NOT NULL,
    entity_uuid UUID NULL,
    created_at TIMESTAMP NOT NULL DEFAULT NOW(),
    description TEXT,
    correlation_id VARCHAR(36)
);

CREATE SEQUENCE visit_request_code_seq START 1;
CREATE SEQUENCE pass_number_seq START 1;
