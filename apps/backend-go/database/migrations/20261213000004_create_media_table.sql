-- +goose Up
-- +goose StatementBegin
CREATE TABLE IF NOT EXISTS media
(
    id                UUID PRIMARY KEY,
    filename          VARCHAR(255) NOT NULL,
    original_filename VARCHAR(255) NOT NULL,
    content_type      VARCHAR(255) NOT NULL,
    size              BIGINT       NOT NULL CHECK (size >= 0),
    storage_backend   VARCHAR(50)  NOT NULL,
    storage_key       VARCHAR(512) NOT NULL UNIQUE,
    width             INTEGER CHECK (width IS NULL OR width >= 1),
    height            INTEGER CHECK (height IS NULL OR height >= 1),
    alt_text          VARCHAR(255),
    owner_id          UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    created_at        TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_media_owner_id ON media (owner_id);
CREATE INDEX IF NOT EXISTS idx_media_content_type ON media (content_type);
CREATE INDEX IF NOT EXISTS idx_media_created_at ON media (created_at DESC);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE IF EXISTS media;
-- +goose StatementEnd
