-- ============================================
-- إنشاء رخص تجريبية للاختبار
-- ============================================

USE catchpos_management;

-- رخصة شهرية (30 يوم)
INSERT INTO licenses (license_key, type, expires_at, features, status) 
VALUES 
('TEST-MONTHLY-001', 'monthly', DATE_ADD(NOW(), INTERVAL 1 MONTH), '["pos","reports"]', 'active'),
('TEST-MONTHLY-002', 'monthly', DATE_ADD(NOW(), INTERVAL 1 MONTH), '["pos","reports","inventory"]', 'active');

-- رخصة سنوية (365 يوم)
INSERT INTO licenses (license_key, type, expires_at, features, status) 
VALUES 
('TEST-YEARLY-001', 'yearly', DATE_ADD(NOW(), INTERVAL 1 YEAR), '["pos","reports","inventory","analytics"]', 'active'),
('TEST-YEARLY-002', 'yearly', DATE_ADD(NOW(), INTERVAL 1 YEAR), '["pos","reports","inventory","analytics","api"]', 'active');

-- رخصة مدى الحياة
INSERT INTO licenses (license_key, type, expires_at, features, status) 
VALUES 
('TEST-LIFETIME-001', 'lifetime', NULL, '["pos","reports","inventory","analytics","api","custom"]', 'active'),
('TEST-LIFETIME-002', 'lifetime', NULL, '["pos","reports","inventory","analytics","api","custom","support"]', 'active');

-- عرض الرخص المُنشأة
SELECT 
    license_key,
    type,
    expires_at,
    features,
    status,
    created_at
FROM licenses
ORDER BY created_at DESC;


