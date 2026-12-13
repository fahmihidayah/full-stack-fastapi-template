package server

import (
	"context"
	"log"
	"net/http"
	"strings"

	"github.com/go-chi/chi/v5"

	"codeberg.org/gmhafiz/go8/internal/domain/category"
	"codeberg.org/gmhafiz/go8/internal/domain/email"
	"codeberg.org/gmhafiz/go8/internal/domain/health"
	"codeberg.org/gmhafiz/go8/internal/domain/media"
	"codeberg.org/gmhafiz/go8/internal/domain/post"
	"codeberg.org/gmhafiz/go8/internal/domain/user"
	"codeberg.org/gmhafiz/go8/internal/middleware"
	"codeberg.org/gmhafiz/go8/internal/utility/respond"
)

func (s *Server) InitDomains() {
	s.initVersion()
	s.initHealth()

	// FastAPI-parity domains (JWT Auth + Users, Email/Utils, Media, Categories, Posts)
	userRepo := user.NewRepository(s.sqlx)
	refreshRepo := user.NewRefreshTokenRepository(s.sqlx)
	authMW := middleware.AuthenticateJWT(s.cfg.Auth.SecretKey, userRepo)
	optionalAuthMW := middleware.OptionalJWT(s.cfg.Auth.SecretKey, userRepo)
	superuserMW := middleware.RequireSuperuser

	var rlStore middleware.RateLimitStore
	switch {
	case s.cluster != nil:
		rlStore = middleware.NewRedisRateLimitStore(s.cluster, "ratelimit:auth:")
	case s.cache != nil:
		rlStore = middleware.NewRedisRateLimitStore(s.cache, "ratelimit:auth:")
	default:
		rlStore = middleware.NewMemoryRateLimitStore()
	}
	authRateLimiter := middleware.NewRateLimiterWithStore(
		rlStore,
		s.cfg.Auth.RateLimitRequests,
		s.cfg.Auth.RateLimitWindow,
		s.cfg.Auth.TrustedProxies...,
	)

	var dbPing func(ctx context.Context) error
	if s.sqlx != nil {
		dbPing = func(ctx context.Context) error {
			var one int
			return s.sqlx.GetContext(ctx, &one, "SELECT 1")
		}
	}

	mailer := email.NewService(s.cfg.Email, s.cfg.API.Name, s.cfg.API.FrontendHost)
	email.RegisterHTTPEndPoints(s.router, mailer, authMW, superuserMW, dbPing)

	mediaSvc := s.initMedia(authMW)

	userSvc := user.NewService(userRepo, s.cfg.Auth, mailer, mediaSvc).WithRefreshTokens(refreshRepo)
	user.RegisterHTTPEndPoints(s.router, userSvc, authMW, superuserMW, authRateLimiter)
	if strings.EqualFold(s.cfg.API.Env, "development") {
		user.RegisterPrivateEndpoints(s.router, userSvc)
	}

	s.initCategory(authMW, superuserMW)
	s.initPost(authMW, optionalAuthMW)
	s.initOpenAPI()
}

func (s *Server) initVersion() {
	s.router.Route("/version", func(router chi.Router) {
		router.Use(middleware.JSON)

		router.Get("/", func(w http.ResponseWriter, r *http.Request) {
			respond.JSON(w, http.StatusOK, map[string]string{"version": s.Version})
		})
	})
}

func (s *Server) initHealth() {
	newHealthRepo := health.NewRepo(s.sqlx)
	newHealthUseCase := health.New(newHealthRepo)
	health.RegisterHTTPEndPoints(s.router, newHealthUseCase)
}

func (s *Server) initMedia(authMW func(http.Handler) http.Handler) *media.Service {
	storageBackend, err := media.NewStorageBackend(s.cfg.Media)
	if err != nil {
		log.Fatalf("init media storage backend: %v", err)
	}
	mediaRepo := media.NewRepository(s.sqlx)
	mediaSvc := media.NewService(mediaRepo, storageBackend, s.cfg.Media)
	media.RegisterHTTPEndPoints(s.router, mediaSvc, s.cfg.Media.MaxFileSizeMB, authMW)
	return mediaSvc
}

func (s *Server) initCategory(
	authMW func(http.Handler) http.Handler,
	superuserMW func(http.Handler) http.Handler,
) {
	catRepo := category.NewRepository(s.sqlx)
	catSvc := category.NewService(catRepo)
	category.RegisterHTTPEndPoints(s.router, catSvc, authMW, superuserMW)
}

func (s *Server) initPost(
	authMW func(http.Handler) http.Handler,
	optionalAuthMW func(http.Handler) http.Handler,
) {
	postRepo := post.NewRepository(s.sqlx)
	postSvc := post.NewService(postRepo)
	post.RegisterHTTPEndPoints(s.router, postSvc, authMW, optionalAuthMW)
}
