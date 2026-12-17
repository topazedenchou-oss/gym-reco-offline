-- ============================================================================
-- Base de données : gym_reco_db
-- Compatible MySQL 8+ / MariaDB 10.4+ (XAMPP / phpMyAdmin)
-- Mode offline : Reconnaissance & Identification Faciale en Salle de Sport
-- ============================================================================

CREATE DATABASE IF NOT EXISTS gym_reco_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE gym_reco_db;

CREATE TABLE IF NOT EXISTS members (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_code VARCHAR(32) NOT NULL UNIQUE,
  first_name VARCHAR(80) NOT NULL,
  last_name VARCHAR(80) NOT NULL,
  email VARCHAR(160) NULL UNIQUE,
  phone VARCHAR(32) NULL,
  photo_path VARCHAR(255) NULL,
  status ENUM('active', 'suspended', 'expired', 'pending') NOT NULL DEFAULT 'active',
  biometric_consent TINYINT(1) NOT NULL DEFAULT 0,
  consent_date DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_members_status (status),
  INDEX idx_members_consent (biometric_consent)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS face_embeddings (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_id INT UNSIGNED NOT NULL,
  embedding_vector JSON NOT NULL,
  vector_dim SMALLINT UNSIGNED NOT NULL DEFAULT 1024,
  model_version VARCHAR(64) NOT NULL DEFAULT 'human-faceres-v1',
  embedding_hash CHAR(64) NOT NULL UNIQUE,
  quality_score FLOAT NOT NULL DEFAULT 0.0,
  is_primary TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_embeddings_member
    FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE,
  INDEX idx_embeddings_member (member_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS subscription_plans (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(80) NOT NULL UNIQUE,
  duration_days INT UNSIGNED NOT NULL,
  price_cents INT UNSIGNED NOT NULL,
  allowed_zones VARCHAR(120) NOT NULL DEFAULT 'all',
  is_active TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS subscriptions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_id INT UNSIGNED NOT NULL,
  plan_id INT UNSIGNED NOT NULL,
  start_date DATE NOT NULL,
  end_date DATE NOT NULL,
  payment_status ENUM('paid', 'pending', 'overdue', 'cancelled') NOT NULL DEFAULT 'paid',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sub_member FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE CASCADE,
  CONSTRAINT fk_sub_plan FOREIGN KEY (plan_id) REFERENCES subscription_plans(id) ON DELETE RESTRICT,
  INDEX idx_sub_member_dates (member_id, end_date, payment_status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS kiosk_devices (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  device_code VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(80) NOT NULL,
  location VARCHAR(120) NOT NULL,
  api_key_hash CHAR(64) NULL,
  last_seen_at DATETIME NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS access_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  member_id INT UNSIGNED NULL,
  kiosk_id INT UNSIGNED NULL,
  recognition_status ENUM(
    'granted',
    'denied_expired',
    'denied_unpaid',
    'denied_suspended',
    'denied_unknown',
    'denied_spoof'
  ) NOT NULL,
  confidence_score FLOAT NULL,
  liveness_score FLOAT NULL,
  processing_ms INT UNSIGNED NULL,
  snapshot_path VARCHAR(255) NULL,
  reason VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_logs_member FOREIGN KEY (member_id) REFERENCES members(id) ON DELETE SET NULL,
  CONSTRAINT fk_logs_kiosk FOREIGN KEY (kiosk_id) REFERENCES kiosk_devices(id) ON DELETE SET NULL,
  INDEX idx_logs_created (created_at),
  INDEX idx_logs_status (recognition_status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS system_settings (
  setting_key VARCHAR(64) PRIMARY KEY,
  setting_value VARCHAR(255) NOT NULL,
  description VARCHAR(255) NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE OR REPLACE VIEW v_member_access_status AS
SELECT
  m.id AS member_id,
  m.member_code,
  m.first_name,
  m.last_name,
  m.email,
  m.phone,
  m.status AS member_status,
  m.biometric_consent,
  m.consent_date,
  s.id AS subscription_id,
  sp.name AS plan_name,
  sp.allowed_zones,
  s.start_date,
  s.end_date,
  s.payment_status,
  (SELECT COUNT(*) FROM face_embeddings fe WHERE fe.member_id = m.id) AS embeddings_count
FROM members m
LEFT JOIN subscriptions s
  ON s.id = (
    SELECT s2.id FROM subscriptions s2
    WHERE s2.member_id = m.id
    ORDER BY s2.end_date DESC, s2.id DESC
    LIMIT 1
  )
LEFT JOIN subscription_plans sp ON sp.id = s.plan_id;
