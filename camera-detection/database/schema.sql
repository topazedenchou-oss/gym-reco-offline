-- ============================================================================
-- Base de données : factory_surveillance_db
-- Module : camera-detection (Surveillance Usine / Drone / Véhicules)
-- Compatible MySQL 8+ / MariaDB 10.4+ (XAMPP / phpMyAdmin)
-- ============================================================================

CREATE DATABASE IF NOT EXISTS factory_surveillance_db
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE factory_surveillance_db;

CREATE TABLE IF NOT EXISTS authorized_persons (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  badge_code VARCHAR(32) NOT NULL UNIQUE,
  full_name VARCHAR(120) NOT NULL,
  department VARCHAR(80) NULL,
  role ENUM('employee', 'supervisor', 'visitor', 'driver') NOT NULL DEFAULT 'employee',
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_persons_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS person_embeddings (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  person_id INT UNSIGNED NOT NULL,
  embedding_vector JSON NOT NULL,
  vector_dim SMALLINT UNSIGNED NOT NULL DEFAULT 1024,
  embedding_hash CHAR(64) NOT NULL UNIQUE,
  quality_score FLOAT NOT NULL DEFAULT 0.0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_person_embeddings
    FOREIGN KEY (person_id) REFERENCES authorized_persons(id) ON DELETE CASCADE,
  INDEX idx_person_emb_pid (person_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS authorized_vehicles (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  plate_number VARCHAR(32) NOT NULL UNIQUE,
  vehicle_type ENUM('truck', 'car', 'bus', 'motorcycle', 'van') NOT NULL DEFAULT 'truck',
  company_name VARCHAR(120) NULL,
  driver_name VARCHAR(120) NULL,
  is_authorized TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_vehicle_plate (plate_number)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS camera_sources (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  source_code VARCHAR(40) NOT NULL UNIQUE,
  name VARCHAR(100) NOT NULL,
  source_kind ENUM('drone', 'fixed_camera', 'gate_camera', 'plate_camera') NOT NULL DEFAULT 'fixed_camera',
  zone_name VARCHAR(120) NOT NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS surveillance_events (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  track_key VARCHAR(96) NOT NULL UNIQUE,
  entity_category ENUM('person', 'vehicle') NOT NULL,
  object_label VARCHAR(40) NOT NULL,
  person_id INT UNSIGNED NULL,
  vehicle_id INT UNSIGNED NULL,
  camera_id INT UNSIGNED NULL,
  detected_plate VARCHAR(32) NULL,
  access_status ENUM('authorized', 'unknown', 'unauthorized', 'plate_pending') NOT NULL DEFAULT 'unknown',
  confidence_score FLOAT NULL,
  liveness_score FLOAT NULL,
  bbox_json JSON NULL,
  capture_path VARCHAR(255) NULL,
  seen_count INT UNSIGNED NOT NULL DEFAULT 1,
  first_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_surv_person FOREIGN KEY (person_id) REFERENCES authorized_persons(id) ON DELETE SET NULL,
  CONSTRAINT fk_surv_vehicle FOREIGN KEY (vehicle_id) REFERENCES authorized_vehicles(id) ON DELETE SET NULL,
  CONSTRAINT fk_surv_camera FOREIGN KEY (camera_id) REFERENCES camera_sources(id) ON DELETE SET NULL,
  INDEX idx_surv_category (entity_category),
  INDEX idx_surv_status (access_status),
  INDEX idx_surv_last_seen (last_seen_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS surveillance_settings (
  setting_key VARCHAR(64) PRIMARY KEY,
  setting_value VARCHAR(255) NOT NULL,
  description VARCHAR(255) NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
