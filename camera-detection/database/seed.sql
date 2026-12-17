-- ============================================================================
-- Données de test : factory_surveillance_db (phpMyAdmin / MySQL)
-- ============================================================================

USE factory_surveillance_db;

INSERT INTO camera_sources (source_code, name, source_kind, zone_name, is_active)
VALUES
  ('DRONE-USINE-01', 'Drone Patrouille Nord', 'drone', 'Cour Logistique & Quais', 1),
  ('CAM-PORTAIL-01', 'Caméra Entrée Usine', 'gate_camera', 'Portail Principal', 1),
  ('CAM-PORTAIL-BAS', 'Caméra Plaque Portail (Avant Bas)', 'plate_camera', 'Portail Bas - Date & Immatriculation', 1),
  ('CAM-ATELIER-02', 'Caméra Hall Production', 'fixed_camera', 'Atelier Assemblage', 1)
ON DUPLICATE KEY UPDATE
  name = VALUES(name),
  source_kind = VALUES(source_kind),
  zone_name = VALUES(zone_name);

INSERT INTO authorized_persons (badge_code, full_name, department, role, is_active)
VALUES
  ('EMP-101', 'Nabil Mansouri', 'Logistique', 'supervisor', 1),
  ('EMP-102', 'Lina Benyamina', 'Sécurité Usine', 'employee', 1)
ON DUPLICATE KEY UPDATE
  full_name = VALUES(full_name),
  department = VALUES(department),
  role = VALUES(role);

INSERT INTO authorized_vehicles (plate_number, vehicle_type, company_name, driver_name, is_authorized)
VALUES
  ('TRK4582DZ', 'truck', 'TransLog Usine', 'Karim Brahimi', 1),
  ('1245811616', 'truck', 'Fret Express', 'Samir Touati', 1),
  ('AB123CD', 'car', 'Maintenance Interne', 'Nabil Mansouri', 1)
ON DUPLICATE KEY UPDATE
  vehicle_type = VALUES(vehicle_type),
  company_name = VALUES(company_name),
  is_authorized = VALUES(is_authorized);

INSERT INTO surveillance_settings (setting_key, setting_value, description)
VALUES
  ('match_threshold', '0.60', 'Seuil minimal de similarité cosinus pour identifier un employé'),
  ('unknown_reid_threshold', '0.58', 'Seuil cosinus pour associer une personne inconnue au même track'),
  ('dedup_window_sec', '180', 'Fenêtre (secondes) pendant laquelle une personne/véhicule reste un track unique'),
  ('object_min_confidence', '0.35', 'Confiance minimale CenterNet pour détecter truck/car/person')
ON DUPLICATE KEY UPDATE
  description = VALUES(description);
