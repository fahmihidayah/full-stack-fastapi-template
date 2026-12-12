package config

import (
	"github.com/kelseyhightower/envconfig"
)

type Media struct {
	StorageBackend          string `split_words:"true" default:"local"` // "local" or "s3"
	MaxFileSizeMB           int64  `split_words:"true" default:"10"`
	AutoConvertImagesToWebP bool   `split_words:"true" default:"false"`
	WebPQuality             int    `split_words:"true" default:"80"`

	LocalDir     string `split_words:"true" default:"uploads"`
	LocalBaseURL string `split_words:"true" default:""`

	S3Bucket                 string `split_words:"true" default:""`
	S3Region                 string `split_words:"true" default:"us-east-1"`
	S3EndpointURL            string `split_words:"true" default:""`
	S3AccessKeyID            string `split_words:"true" default:""`
	S3SecretAccessKey        string `split_words:"true" default:""`
	S3PublicURL              string `split_words:"true" default:""`
	S3PresignedURLExpireSecs int    `split_words:"true" default:"3600"`
}

func NewMedia() Media {
	var m Media
	envconfig.MustProcess("MEDIA", &m)
	return m
}
