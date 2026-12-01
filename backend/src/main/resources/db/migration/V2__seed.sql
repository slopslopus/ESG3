INSERT INTO employees (full_name, department, role, uuid, active) VALUES
    ('Ivanov Ivan Ivanovich', 'Security', 'SECURITY', gen_random_uuid(), TRUE),
    ('Petrova Anna Sergeevna', 'HR', 'HR', gen_random_uuid(), TRUE),
    ('Sidorov Petr Nikolaevich', 'IT', 'IT', gen_random_uuid(), TRUE),
    ('Kuznetsova Olga Pavlovna', 'Finance', 'FINANCE', gen_random_uuid(), TRUE),
    ('Smirnov Alexey Dmitrievich', 'Sales', 'SALES', gen_random_uuid(), TRUE);

INSERT INTO visitors (full_name, document_type, document_number) VALUES
    ('Fedorov Fedor Fedorovich', 'PASSPORT', '1001 100001'),
    ('Mikhailova Maria Ivanovna', 'PASSPORT', '1002 100002'),
    ('Novikov Nikolay Petrovich', 'DRIVER_LICENSE', '1003 100003'),
    ('Egorova Elena Andreevna', 'PASSPORT', '1004 100004'),
    ('Pavlov Pavel Pavlovich', 'MILITARY_ID', '1005 100005');

INSERT INTO visit_requests (visitor_id, host_id, purpose, visit_date, time_from, time_to, status, pass_number, arrived_at, left_at, uuid, request_code, guest_count, needs_escort, version, archived, updated_at) VALUES
    (1, 1, 'Contract signing', CURRENT_DATE - 4, '10:00', '11:00', 'COMPLETED', 'PASS-001', CURRENT_DATE - 4 + TIME '10:02', CURRENT_DATE - 4 + TIME '10:55', gen_random_uuid(), 'VR-000001', 1, FALSE, 0, FALSE, NOW()),
    (2, 2, 'Job interview', CURRENT_DATE - 3, '14:00', '15:00', 'COMPLETED', 'PASS-002', CURRENT_DATE - 3 + TIME '13:58', CURRENT_DATE - 3 + TIME '15:05', gen_random_uuid(), 'VR-000002', 1, FALSE, 0, FALSE, NOW()),
    (3, 3, 'Server maintenance', CURRENT_DATE - 2, '09:00', '12:00', 'COMPLETED', 'PASS-003', CURRENT_DATE - 2 + TIME '09:00', CURRENT_DATE - 2 + TIME '11:50', gen_random_uuid(), 'VR-000003', 1, FALSE, 0, FALSE, NOW()),
    (4, 4, 'Audit meeting', CURRENT_DATE, '11:00', '12:30', 'ISSUED', 'PASS-004', CURRENT_DATE + TIME '10:58', NULL, gen_random_uuid(), 'VR-000004', 1, FALSE, 0, FALSE, NOW()),
    (5, 5, 'Product demo', CURRENT_DATE, '15:00', '16:00', 'ISSUED', 'PASS-005', CURRENT_DATE + TIME '14:55', NULL, gen_random_uuid(), 'VR-000005', 1, FALSE, 0, FALSE, NOW()),
    (1, 2, 'HR documents', CURRENT_DATE + 3, '10:00', '10:30', 'SUBMITTED', NULL, NULL, NULL, gen_random_uuid(), 'VR-000006', 1, FALSE, 0, FALSE, NOW()),
    (2, 3, 'Software presentation', CURRENT_DATE + 4, '12:00', '13:00', 'SUBMITTED', NULL, NULL, NULL, gen_random_uuid(), 'VR-000007', 1, FALSE, 0, FALSE, NOW()),
    (3, 4, 'Budget approval', CURRENT_DATE + 5, '09:30', '10:30', 'SUBMITTED', NULL, NULL, NULL, gen_random_uuid(), 'VR-000008', 1, FALSE, 0, FALSE, NOW()),
    (4, 5, 'Partnership talks', CURRENT_DATE + 6, '14:00', '15:30', 'SUBMITTED', NULL, NULL, NULL, gen_random_uuid(), 'VR-000009', 1, FALSE, 0, FALSE, NOW()),
    (5, 1, 'Delivery of equipment', CURRENT_DATE + 7, '09:00', '10:00', 'SUBMITTED', NULL, NULL, NULL, gen_random_uuid(), 'VR-000010', 1, FALSE, 0, FALSE, NOW()),
    (1, 3, 'Cancelled meeting', CURRENT_DATE + 1, '16:00', '17:00', 'CANCELLED', NULL, NULL, NULL, gen_random_uuid(), 'VR-000011', 1, FALSE, 0, FALSE, NOW()),
    (2, 4, 'Rescheduled visit', CURRENT_DATE + 2, '11:00', '12:00', 'CANCELLED', NULL, NULL, NULL, gen_random_uuid(), 'VR-000012', 1, FALSE, 0, FALSE, NOW());

SELECT setval('visit_request_code_seq',
    COALESCE((SELECT MAX(CAST(SUBSTRING(request_code FROM 4) AS INTEGER))
              FROM visit_requests
              WHERE request_code ~ '^VR-[0-9]+$'), 0));

SELECT setval('pass_number_seq',
    COALESCE((SELECT MAX(CAST(SUBSTRING(pass_number FROM 6) AS INTEGER))
              FROM visit_requests
              WHERE pass_number ~ '^PASS-[0-9]+$'), 0));
