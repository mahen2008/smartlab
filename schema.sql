CREATE DATABASE IF NOT EXISTS `smartlab` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `smartlab`;

CREATE TABLE IF NOT EXISTS labs (id VARCHAR(10) PRIMARY KEY, name VARCHAR(100) NOT NULL, room VARCHAR(100) NOT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS technicians (name VARCHAR(80) PRIMARY KEY) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS counters (name VARCHAR(20) PRIMARY KEY, val INT NOT NULL DEFAULT 0) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS devices (
  id VARCHAR(20) PRIMARY KEY,
  lab_id VARCHAR(10) NOT NULL,
  type ENUM('PC','PRJ','SW','PRN') NOT NULL,
  name VARCHAR(100) NOT NULL,
  spec VARCHAR(200) NOT NULL DEFAULT '-',
  status ENUM('Baik','Perlu Perawatan','Dalam Perbaikan','Rusak') NOT NULL DEFAULT 'Baik',
  bought DATE NOT NULL,
  last_maint DATE NOT NULL,
  CONSTRAINT fk_dev_lab FOREIGN KEY (lab_id) REFERENCES labs(id),
  INDEX idx_dev_lab (lab_id),
  INDEX idx_dev_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS bookings (
  id VARCHAR(20) PRIMARY KEY,
  lab_id VARCHAR(10) NOT NULL,
  date DATE NOT NULL,
  hour_from TINYINT NOT NULL,
  hour_to TINYINT NOT NULL,
  purpose VARCHAR(150) NOT NULL,
  booked_by VARCHAR(80) NOT NULL,
  CONSTRAINT fk_bk_lab FOREIGN KEY (lab_id) REFERENCES labs(id),
  INDEX idx_bookings_lab_date (lab_id, date)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS tickets (
  id VARCHAR(20) PRIMARY KEY,
  device_id VARCHAR(20) NOT NULL,
  title VARCHAR(120) NOT NULL,
  priority ENUM('Rendah','Sedang','Tinggi') NOT NULL,
  status ENUM('Baru','Ditugaskan','Dikerjakan','Selesai') NOT NULL DEFAULT 'Baru',
  tech VARCHAR(80) NOT NULL DEFAULT '',
  created DATE NOT NULL,
  CONSTRAINT fk_tk_dev FOREIGN KEY (device_id) REFERENCES devices(id),
  INDEX idx_tk_dev_status (device_id, status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ticket_history (
  id BIGINT AUTO_INCREMENT PRIMARY KEY,
  ticket_id VARCHAR(20) NOT NULL,
  date DATE NOT NULL,
  note VARCHAR(1200) NOT NULL,
  CONSTRAINT fk_th_tk FOREIGN KEY (ticket_id) REFERENCES tickets(id) ON DELETE CASCADE,
  INDEX idx_th_tk (ticket_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS reports (
  id VARCHAR(20) PRIMARY KEY,
  device_id VARCHAR(20) NOT NULL,
  severity ENUM('Ringan','Sedang','Berat') NOT NULL,
  description VARCHAR(1000) NOT NULL,
  reported_by VARCHAR(80) NOT NULL,
  date DATE NOT NULL,
  ticket_id VARCHAR(20) NOT NULL,
  CONSTRAINT fk_rp_dev FOREIGN KEY (device_id) REFERENCES devices(id),
  CONSTRAINT fk_rp_tk FOREIGN KEY (ticket_id) REFERENCES tickets(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS maintenance (
  id VARCHAR(20) PRIMARY KEY,
  device_id VARCHAR(20) NOT NULL,
  date DATE NOT NULL,
  type VARCHAR(40) NOT NULL,
  tech VARCHAR(80) NOT NULL,
  note VARCHAR(1200) NOT NULL,
  CONSTRAINT fk_mt_dev FOREIGN KEY (device_id) REFERENCES devices(id),
  INDEX idx_mt_dev (device_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
