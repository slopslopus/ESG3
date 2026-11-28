SELECT setval('pass_number_seq',
    COALESCE((SELECT MAX(CAST(SUBSTRING(pass_number FROM 6) AS INTEGER))
              FROM visit_requests
              WHERE pass_number ~ '^PASS-[0-9]+$'), 0));
