-- ============================================================================
-- Jeu de données de test pour gym_reco_db (phpMyAdmin / MySQL)
-- ============================================================================

USE gym_reco_db;

INSERT INTO subscription_plans (name, duration_days, price_cents, allowed_zones, is_active)
VALUES
  ('Mensuel Classique', 30, 3500, 'musculation,cardio', 1),
  ('Trimestriel Premium', 90, 9000, 'all', 1),
  ('Annuel VIP', 365, 32000, 'all', 1)
ON DUPLICATE KEY UPDATE
  duration_days = VALUES(duration_days),
  price_cents = VALUES(price_cents),
  allowed_zones = VALUES(allowed_zones),
  is_active = VALUES(is_active);

INSERT INTO members (member_code, first_name, last_name, email, phone, status, biometric_consent, consent_date)
VALUES
  ('MBR-001', 'Amine', 'Benali', 'amine.benali@test.local', '0601020304', 'active', 1, NOW()),
  ('MBR-002', 'Sarah', 'Mansouri', 'sarah.mansouri@test.local', '0605060708', 'active', 1, NOW()),
  ('MBR-003', 'Karim', 'Toumi', 'karim.toumi@test.local', '0611223344', 'expired', 1, NOW()),
  ('MBR-004', 'Nadia', 'Khelifi', 'nadia.khelifi@test.local', '0655667788', 'active', 0, NULL)
ON DUPLICATE KEY UPDATE
  first_name = VALUES(first_name),
  last_name = VALUES(last_name),
  status = VALUES(status);

-- Abonnements de test (seulement si la table est vide pour éviter les doublons lors de ré-imports)
INSERT INTO subscriptions (member_id, plan_id, start_date, end_date, payment_status)
SELECT m.id, p.id, DATE_SUB(CURDATE(), INTERVAL 10 DAY), DATE_ADD(CURDATE(), INTERVAL 20 DAY), 'paid'
FROM members m
JOIN subscription_plans p ON p.name = 'Mensuel Classique'
WHERE m.member_code = 'MBR-001'
  AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.member_id = m.id);

INSERT INTO subscriptions (member_id, plan_id, start_date, end_date, payment_status)
SELECT m.id, p.id, DATE_SUB(CURDATE(), INTERVAL 15 DAY), DATE_ADD(CURDATE(), INTERVAL 75 DAY), 'overdue'
FROM members m
JOIN subscription_plans p ON p.name = 'Trimestriel Premium'
WHERE m.member_code = 'MBR-002'
  AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.member_id = m.id);

INSERT INTO subscriptions (member_id, plan_id, start_date, end_date, payment_status)
SELECT m.id, p.id, DATE_SUB(CURDATE(), INTERVAL 60 DAY), DATE_SUB(CURDATE(), INTERVAL 5 DAY), 'paid'
FROM members m
JOIN subscription_plans p ON p.name = 'Mensuel Classique'
WHERE m.member_code = 'MBR-003'
  AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.member_id = m.id);

INSERT INTO subscriptions (member_id, plan_id, start_date, end_date, payment_status)
SELECT m.id, p.id, CURDATE(), DATE_ADD(CURDATE(), INTERVAL 365 DAY), 'paid'
FROM members m
JOIN subscription_plans p ON p.name = 'Annuel VIP'
WHERE m.member_code = 'MBR-004'
  AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.member_id = m.id);

INSERT INTO kiosk_devices (device_code, name, location, is_active)
VALUES
  ('KIOSK-ENTREE-01', 'Borne Accueil Principale', 'Sas Entrée Rez-de-chaussée', 1)
ON DUPLICATE KEY UPDATE
  name = VALUES(name),
  location = VALUES(location),
  is_active = VALUES(is_active);

INSERT INTO system_settings (setting_key, setting_value, description)
VALUES
  ('match_threshold', '0.62', 'Seuil minimal de similarité cosinus pour identifier un membre (0.0 - 1.0)'),
  ('liveness_threshold', '0.50', 'Seuil minimal anti-usurpation / liveness (0.0 - 1.0)'),
  ('target_fps', '6', 'Fréquence cible d analyse vidéo côté client (images/seconde)'),
  ('capture_resolution', '720p', 'Résolution webcam cible (480p ou 720p)'),
  ('cooldown_ms', '3500', 'Délai minimum entre deux journalisations pour un même résultat (ms)')
ON DUPLICATE KEY UPDATE
  description = VALUES(description);
