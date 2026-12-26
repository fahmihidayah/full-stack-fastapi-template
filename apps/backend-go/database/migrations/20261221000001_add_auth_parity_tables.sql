-- +goose Up
-- +goose StatementBegin
ALTER TABLE users
    ALTER COLUMN hashed_password DROP NOT NULL;

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS email_verified_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS scopes TEXT[] NOT NULL DEFAULT ARRAY['app'],
    ADD COLUMN IF NOT EXISTS last_authenticated_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS user_identities
(
    id               UUID PRIMARY KEY,
    user_id          UUID         NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    provider         VARCHAR(64)  NOT NULL,
    provider_user_id VARCHAR(255) NOT NULL,
    email            VARCHAR(255),
    created_at       TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at       TIMESTAMPTZ  NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT uq_user_identities_provider_subject UNIQUE (provider, provider_user_id)
);

CREATE INDEX IF NOT EXISTS idx_user_identities_user_id ON user_identities (user_id);

CREATE TABLE IF NOT EXISTS confirmation_tokens
(
    id          UUID PRIMARY KEY,
    user_id     UUID        NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    token_hash  VARCHAR(64) NOT NULL UNIQUE,
    expires_at  TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_confirmation_tokens_user_id ON confirmation_tokens (user_id);
CREATE INDEX IF NOT EXISTS idx_confirmation_tokens_expires_at ON confirmation_tokens (expires_at);
-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin
DROP TABLE IF EXISTS confirmation_tokens;
DROP TABLE IF EXISTS user_identities;

ALTER TABLE users
    DROP COLUMN IF EXISTS last_authenticated_at,
    DROP COLUMN IF EXISTS scopes,
    DROP COLUMN IF EXISTS email_verified_at;

UPDATE users SET hashed_password = '' WHERE hashed_password IS NULL;
ALTER TABLE users
    ALTER COLUMN hashed_password SET NOT NULL;
-- +goose StatementEnd
