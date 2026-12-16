-- Ravn Media Streaming Database Schema (MySQL 8.0+)
-- Designed with ravn_ table prefixes so it safely shares the production MySQL database cleanly.

-- 1. Ravn Users Table
CREATE TABLE IF NOT EXISTS ravn_users (
    id VARCHAR(64) PRIMARY KEY,
    username VARCHAR(100) NOT NULL UNIQUE,
    email VARCHAR(191) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    avatar_url VARCHAR(500) NULL,
    role ENUM('admin', 'user') DEFAULT 'user',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. Ravn Media Libraries Table
CREATE TABLE IF NOT EXISTS ravn_libraries (
    id VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL,
    name VARCHAR(120) NOT NULL,
    type ENUM('movies', 'tv', 'music', 'home_videos') DEFAULT 'movies',
    folder_path VARCHAR(1024) NOT NULL,
    is_public BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_ravn_lib_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. Ravn Media Items Table (Supports uploaded & scanned Audio/Video files)
CREATE TABLE IF NOT EXISTS ravn_media_items (
    id VARCHAR(64) PRIMARY KEY,
    library_id VARCHAR(64) NOT NULL DEFAULT 'lib_purrfect_uploads',
    title VARCHAR(255) NOT NULL,
    original_title VARCHAR(255) NULL,
    tagline VARCHAR(255) NULL,
    file_path VARCHAR(1024) NOT NULL,
    file_size BIGINT NOT NULL DEFAULT 0,
    duration_seconds DOUBLE DEFAULT 0,
    container_format VARCHAR(50) NOT NULL DEFAULT 'mp4',
    media_type ENUM('video', 'audio') DEFAULT 'video',
    video_codec VARCHAR(50) NULL,
    audio_codec VARCHAR(50) NULL,
    resolution VARCHAR(32) NULL DEFAULT '4K UHD',
    width INT DEFAULT 0,
    height INT DEFAULT 0,
    framerate DOUBLE DEFAULT 0,
    bitrate INT DEFAULT 0,
    hdr_format VARCHAR(50) NULL,
    audio_channels VARCHAR(50) DEFAULT '5.1 Surround',
    thumbnail_url VARCHAR(1024) NULL,
    backdrop_url VARCHAR(1024) NULL,
    release_year INT NULL DEFAULT 2026,
    genre VARCHAR(255) NULL,
    category_name VARCHAR(120) DEFAULT 'Latest Releases',
    maturity_rating VARCHAR(20) DEFAULT 'TV-MA',
    match_percentage INT DEFAULT 98,
    overview TEXT NULL,
    director VARCHAR(255) NULL,
    cast_members TEXT NULL,
    audio_languages TEXT NULL,
    subtitle_languages TEXT NULL,
    is_3d BOOLEAN DEFAULT FALSE,
    vr_mode VARCHAR(64) DEFAULT '2D Standard',
    is_featured BOOLEAN DEFAULT FALSE,
    is_top10 BOOLEAN DEFAULT FALSE,
    trending_rank INT NULL,
    is_original BOOLEAN DEFAULT TRUE,
    is_new_release BOOLEAN DEFAULT TRUE,
    drm_type VARCHAR(64) NULL,
    view_count INT DEFAULT 0,
    tmdb_id INT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_ravn_library (library_id),
    INDEX idx_ravn_media_type (media_type),
    INDEX idx_ravn_featured (is_featured)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. Ravn Media Tracks (Multiple Audio & Subtitle Streams per File)
CREATE TABLE IF NOT EXISTS ravn_media_tracks (
    id VARCHAR(64) PRIMARY KEY,
    media_item_id VARCHAR(64) NOT NULL,
    track_index INT NOT NULL,
    track_type ENUM('video', 'audio', 'subtitle') NOT NULL,
    codec VARCHAR(50) NOT NULL,
    language VARCHAR(32) DEFAULT 'und',
    title VARCHAR(120) NULL,
    channels INT DEFAULT 2,
    is_default BOOLEAN DEFAULT FALSE,
    is_forced BOOLEAN DEFAULT FALSE,
    external_file_path VARCHAR(1024) NULL,
    INDEX idx_ravn_track_media (media_item_id),
    FOREIGN KEY (media_item_id) REFERENCES ravn_media_items(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. Ravn Watch History & Cross-Device Resume Progress
CREATE TABLE IF NOT EXISTS ravn_watch_history (
    id VARCHAR(128) PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL DEFAULT 'default_user',
    media_item_id VARCHAR(64) NOT NULL,
    current_time_seconds DOUBLE NOT NULL DEFAULT 0,
    duration_seconds DOUBLE NOT NULL DEFAULT 0,
    completed BOOLEAN DEFAULT FALSE,
    last_watched_device VARCHAR(120) NULL,
    last_watched_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    UNIQUE KEY uq_ravn_user_media (user_id, media_item_id),
    FOREIGN KEY (media_item_id) REFERENCES ravn_media_items(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. Ravn Playlists
CREATE TABLE IF NOT EXISTS ravn_playlists (
    id VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL DEFAULT 'default_user',
    name VARCHAR(120) NOT NULL,
    description TEXT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. Ravn Playlist Items
CREATE TABLE IF NOT EXISTS ravn_playlist_items (
    id VARCHAR(64) PRIMARY KEY,
    playlist_id VARCHAR(64) NOT NULL,
    media_item_id VARCHAR(64) NOT NULL,
    sort_order INT NOT NULL DEFAULT 0,
    added_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (playlist_id) REFERENCES ravn_playlists(id) ON DELETE CASCADE,
    FOREIGN KEY (media_item_id) REFERENCES ravn_media_items(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. Ravn Device Registry (Remote Control, AirPlay & Device Handoff)
CREATE TABLE IF NOT EXISTS ravn_devices (
    id VARCHAR(128) PRIMARY KEY,
    user_id VARCHAR(64) NOT NULL DEFAULT 'default_user',
    device_token VARCHAR(255) NOT NULL,
    device_name VARCHAR(120) NOT NULL,
    device_type ENUM('ios', 'macos', 'tvos', 'visionos', 'web') NOT NULL,
    is_online BOOLEAN DEFAULT FALSE,
    last_seen_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. Ravn Viewer Profiles (Netflix-style "Who's Watching?")
CREATE TABLE IF NOT EXISTS ravn_viewer_profiles (
    id VARCHAR(64) PRIMARY KEY,
    user_id VARCHAR(64) NULL,
    device_id VARCHAR(120) NULL,
    name VARCHAR(120) NOT NULL,
    avatar_color_hex VARCHAR(20) NOT NULL DEFAULT '#E50914',
    avatar_icon_name VARCHAR(50) NOT NULL DEFAULT 'popcorn.fill',
    is_kids BOOLEAN DEFAULT FALSE,
    preferred_audio_lang VARCHAR(20) DEFAULT 'en',
    preferred_subtitle_lang VARCHAR(20) DEFAULT 'off',
    sound_profile VARCHAR(50) DEFAULT 'subBassBloom',
    preloader_style VARCHAR(50) DEFAULT 'orbitalCosmos',
    last_active_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_ravn_profile_device (device_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. Ravn Curated Homepage Catalog Persistence
CREATE TABLE IF NOT EXISTS ravn_homepage_catalog (
    id VARCHAR(64) PRIMARY KEY,
    catalog_json LONGTEXT NOT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. Ravn Private Streaming Access Tokens (Managed by Purrfect Pal Studio Admin App)
CREATE TABLE IF NOT EXISTS ravn_stream_tokens (
    id VARCHAR(64) PRIMARY KEY,
    label VARCHAR(160) NOT NULL,
    token_value VARCHAR(128) NOT NULL UNIQUE,
    token_prefix VARCHAR(24) NOT NULL,
    is_active BOOLEAN DEFAULT TRUE,
    max_concurrent_streams INT DEFAULT 3,
    expires_at DATETIME NULL,
    last_used_at DATETIME NULL,
    created_by VARCHAR(120) DEFAULT 'Purrfect Pal Admin',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    INDEX idx_ravn_stream_token_active (is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 12. Ravn Runtime API & Streaming Configuration (Managed by Purrfect Pal Studio Admin App)
CREATE TABLE IF NOT EXISTS ravn_api_settings (
    setting_key VARCHAR(120) PRIMARY KEY,
    setting_value LONGTEXT NOT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
