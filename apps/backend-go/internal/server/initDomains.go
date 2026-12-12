package server

import (
	"embed"
	"io/fs"
	"log"
	"net/http"

	"github.com/go-chi/chi/v5"

	"codeberg.org/gmhafiz/go8/internal/domain/authentication"
	authorHandler "codeberg.org/gmhafiz/go8/internal/domain/author/handler"
	authorRepo "codeberg.org/gmhafiz/go8/internal/domain/author/repository"
	authorUseCase "codeberg.org/gmhafiz/go8/internal/domain/author/usecase"
	bookHandler "codeberg.org/gmhafiz/go8/internal/domain/book/handler"
	bookRepo "codeberg.org/gmhafiz/go8/internal/domain/book/repository"
	bookUseCase "codeberg.org/gmhafiz/go8/internal/domain/book/usecase"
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
	s.initSwagger()
	s.initAuthentication()
	s.initAuthor()
	s.initHealth()
	s.initBook()

	// FastAPI-parity domains (JWT Auth + Users, Email/Utils, Media, Categories, Posts)
	userRepo := user.NewRepository(s.sqlx)
	authMW := middleware.AuthenticateJWT(s.cfg.Auth.SecretKey, userRepo)
	optionalAuthMW := middleware.OptionalJWT(s.cfg.Auth.SecretKey, userRepo)
	superuserMW := middleware.RequireSuperuser
	authRateLimiter := middleware.NewRateLimiter(s.cfg.Auth.RateLimitRequests, s.cfg.Auth.RateLimitWindow)

	mailer := email.NewService(s.cfg.Email, s.cfg.API.Name, s.cfg.API.FrontendHost)
	email.RegisterHTTPEndPoints(s.router, mailer, authMW, superuserMW)

	userSvc := user.NewService(userRepo, s.cfg.Auth, mailer)
	user.RegisterHTTPEndPoints(s.router, userSvc, authMW, superuserMW, authRateLimiter)

	s.initMedia(authMW)
	s.initCategory(authMW, superuserMW)
	s.initPost(authMW, optionalAuthMW)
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

//go:embed docs/*
var swaggerDocsAssetPath embed.FS

func (s *Server) initSwagger() {
	if s.Config().API.RunSwagger {
		docsPath, err := fs.Sub(swaggerDocsAssetPath, "docs")
		if err != nil {
			panic(err)
		}

		fileServer := http.FileServer(http.FS(docsPath))

		s.router.HandleFunc("/swagger", func(w http.ResponseWriter, r *http.Request) {
			http.Redirect(w, r, "/swagger/", http.StatusMovedPermanently)
		})
		s.router.Handle("/swagger/", http.StripPrefix("/swagger", middleware.ContentType(fileServer)))
		s.router.Handle("/swagger/*", http.StripPrefix("/swagger", middleware.ContentType(fileServer)))
	}
}

func (s *Server) initBook() {
	newBookRepo := bookRepo.New(s.sqlx)
	newBookUseCase := bookUseCase.New(newBookRepo)
	bookHandler.RegisterHTTPEndPoints(s.router, s.validator, newBookUseCase)
}

func (s *Server) initAuthor() {
	newAuthorRepo := authorRepo.New(s.ent)
	newLRUCache := authorRepo.NewLRUCache(newAuthorRepo)
	newRedisCache := authorRepo.NewRedisCache(newAuthorRepo, s.cache)
	newAuthorSearchRepo := authorRepo.NewSearch(s.ent)

	newAuthorUseCase := authorUseCase.New(
		s.cfg.Cache,
		newAuthorRepo,
		newAuthorSearchRepo,
		newLRUCache,
		newRedisCache,
	)
	authorHandler.RegisterHTTPEndPoints(s.router, s.validator, newAuthorUseCase)
}

func (s *Server) initAuthentication() {
	repo := authentication.NewRepo(s.ent, s.db, s.session)
	authentication.RegisterHTTPEndPoints(s.router, s.session, repo)
}

func (s *Server) initMedia(authMW func(http.Handler) http.Handler) {
	storageBackend, err := media.NewStorageBackend(s.cfg.Media)
	if err != nil {
		log.Fatalf("init media storage backend: %v", err)
	}
	mediaRepo := media.NewRepository(s.sqlx)
	mediaSvc := media.NewService(mediaRepo, storageBackend, s.cfg.Media)
	media.RegisterHTTPEndPoints(s.router, mediaSvc, s.cfg.Media.MaxFileSizeMB, authMW)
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
