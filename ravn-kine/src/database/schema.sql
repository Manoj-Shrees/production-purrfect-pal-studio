-- RAVN KINE: Production MySQL 8 Schema
-- Multi-Model AI Video Generator

CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(36) PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    username VARCHAR(100) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('admin', 'creator', 'user') DEFAULT 'creator',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_user_email (email),
    INDEX idx_user_role (role)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS inference_providers (
    id VARCHAR(50) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    type ENUM('local', 'cloud-gpu') NOT NULL DEFAULT 'local',
    backend ENUM('comfyui', 'mlx-native', 'diffusers-native') NOT NULL DEFAULT 'comfyui',
    endpoint_url VARCHAR(255) NOT NULL DEFAULT 'http://127.0.0.1:8188',
    ws_url VARCHAR(255) NOT NULL DEFAULT 'ws://127.0.0.1:8188/ws',
    is_active BOOLEAN DEFAULT TRUE,
    concurrency_limit INT DEFAULT 1,
    current_running_jobs INT DEFAULT 0,
    hardware_info JSON NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS ai_models (
    id VARCHAR(100) PRIMARY KEY,
    name VARCHAR(150) NOT NULL,
    version VARCHAR(50) NOT NULL,
    family VARCHAR(50) NOT NULL,
    description TEXT,
    provider_type ENUM('local', 'cloud-gpu') NOT NULL DEFAULT 'local',
    backend ENUM('comfyui', 'mlx-native', 'diffusers-native') NOT NULL DEFAULT 'comfyui',
    adapter_id VARCHAR(100) NOT NULL,
    workflow_template VARCHAR(255) NOT NULL,
    license VARCHAR(255) NOT NULL,
    license_url VARCHAR(500),
    commercial_use_allowed BOOLEAN DEFAULT FALSE,
    minimum_memory_gb INT NOT NULL DEFAULT 16,
    recommended_memory_gb INT NOT NULL DEFAULT 24,
    hardware_targets JSON NOT NULL,
    is_default BOOLEAN DEFAULT FALSE,
    enabled BOOLEAN DEFAULT FALSE,
    installed BOOLEAN DEFAULT FALSE,
    disk_size_bytes BIGINT DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_model_family (family),
    INDEX idx_model_enabled (enabled),
    INDEX idx_model_installed (installed)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS model_capabilities (
    id VARCHAR(36) PRIMARY KEY,
    model_id VARCHAR(100) NOT NULL UNIQUE,
    supported_modes JSON NOT NULL,
    resolutions JSON NOT NULL,
    frame_rates JSON NOT NULL,
    default_frame_rate INT DEFAULT 24,
    min_frames INT DEFAULT 25,
    max_frames INT DEFAULT 121,
    default_frames INT DEFAULT 97,
    frame_step INT DEFAULT 8,
    supported_precisions JSON NOT NULL,
    default_precision VARCHAR(50) DEFAULT 'q8_0',
    supports_seed BOOLEAN DEFAULT TRUE,
    supports_negative_prompt BOOLEAN DEFAULT TRUE,
    supports_motion_bucket BOOLEAN DEFAULT FALSE,
    supports_stg BOOLEAN DEFAULT FALSE,
    recommended_steps INT DEFAULT 30,
    min_steps INT DEFAULT 15,
    max_steps INT DEFAULT 50,
    recommended_cfg DECIMAL(4,2) DEFAULT 3.00,
    min_cfg DECIMAL(4,2) DEFAULT 1.00,
    max_cfg DECIMAL(4,2) DEFAULT 10.00,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (model_id) REFERENCES ai_models(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS model_installations (
    id VARCHAR(36) PRIMARY KEY,
    model_id VARCHAR(100) NOT NULL,
    status ENUM('not_installed', 'downloading', 'verifying', 'installed', 'failed', 'uninstalling') DEFAULT 'not_installed',
    bytes_downloaded BIGINT DEFAULT 0,
    bytes_total BIGINT DEFAULT 0,
    download_speed_bps BIGINT DEFAULT 0,
    error_message TEXT,
    local_path VARCHAR(500),
    started_at TIMESTAMP NULL,
    completed_at TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (model_id) REFERENCES ai_models(id) ON DELETE CASCADE,
    INDEX idx_install_status (status)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS video_generation_assets (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NULL,
    asset_type ENUM('reference_image', 'generated_video', 'preview_thumbnail', 'mask_image') NOT NULL,
    file_name VARCHAR(255) NOT NULL,
    file_path VARCHAR(500) NOT NULL,
    mime_type VARCHAR(100) NOT NULL,
    size_bytes BIGINT NOT NULL,
    width INT NULL,
    height INT NULL,
    duration_seconds DECIMAL(6,2) NULL,
    sha256_hash VARCHAR(64) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
    INDEX idx_asset_type (asset_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS video_generation_jobs (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NULL,
    model_id VARCHAR(100) NOT NULL,
    provider_id VARCHAR(50) NULL,
    mode ENUM('text-to-video', 'image-to-video', 'video-to-video') NOT NULL,
    prompt TEXT NOT NULL,
    negative_prompt TEXT NULL,
    reference_image_asset_id VARCHAR(36) NULL,
    status ENUM('queued', 'preparing', 'loading_model', 'denoising', 'decoding_vae', 'encoding_video', 'completed', 'failed', 'cancelled') NOT NULL DEFAULT 'queued',
    progress_percent INT DEFAULT 0,
    current_step INT DEFAULT 0,
    total_steps INT DEFAULT 30,
    resolution_id VARCHAR(50) NOT NULL,
    width INT NOT NULL,
    height INT NOT NULL,
    aspect_ratio VARCHAR(20) NOT NULL,
    frame_count INT NOT NULL DEFAULT 97,
    frame_rate INT NOT NULL DEFAULT 24,
    seed BIGINT NOT NULL,
    steps INT NOT NULL DEFAULT 30,
    cfg_scale DECIMAL(4,2) NOT NULL DEFAULT 3.00,
    stg_scale DECIMAL(4,2) NULL,
    parameters JSON NOT NULL,
    comfy_prompt_id VARCHAR(100) NULL,
    output_video_asset_id VARCHAR(36) NULL,
    output_thumbnail_asset_id VARCHAR(36) NULL,
    error_details TEXT NULL,
    execution_time_ms BIGINT NULL,
    started_at TIMESTAMP NULL,
    completed_at TIMESTAMP NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY (model_id) REFERENCES ai_models(id),
    FOREIGN KEY (provider_id) REFERENCES inference_providers(id) ON DELETE SET NULL,
    FOREIGN KEY (reference_image_asset_id) REFERENCES video_generation_assets(id) ON DELETE SET NULL,
    FOREIGN KEY (output_video_asset_id) REFERENCES video_generation_assets(id) ON DELETE SET NULL,
    INDEX idx_job_status (status),
    INDEX idx_job_created (created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS generation_job_events (
    id VARCHAR(36) PRIMARY KEY,
    job_id VARCHAR(36) NOT NULL,
    event_type VARCHAR(50) NOT NULL,
    stage VARCHAR(50) NOT NULL,
    progress INT DEFAULT 0,
    message VARCHAR(500) NULL,
    metadata JSON NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (job_id) REFERENCES video_generation_jobs(id) ON DELETE CASCADE,
    INDEX idx_event_job (job_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS generation_presets (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) NULL,
    name VARCHAR(100) NOT NULL,
    description VARCHAR(255) NULL,
    model_id VARCHAR(100) NOT NULL,
    parameters JSON NOT NULL,
    is_public BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (model_id) REFERENCES ai_models(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
