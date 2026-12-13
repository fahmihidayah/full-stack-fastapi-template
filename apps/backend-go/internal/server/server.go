package server

import (
	"context"
	"database/sql"
	"fmt"
	"log"
	"log/slog"
	"math"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"reflect"
	"runtime"
	"strings"
	"syscall"

	"github.com/go-chi/chi/v5"
	chiMiddleware "github.com/go-chi/chi/v5/middleware"
	_ "github.com/jackc/pgx/v5"
	"github.com/jmoiron/sqlx"
	"github.com/jwalton/gchalk"
	_ "github.com/lib/pq"
	"github.com/redis/go-redis/extra/redisotel/v9"
	"github.com/redis/go-redis/v9"
	"github.com/rs/cors"
	"golang.org/x/mod/modfile"

	"codeberg.org/gmhafiz/go8/config"
	"codeberg.org/gmhafiz/go8/database"
	"codeberg.org/gmhafiz/go8/internal/middleware"
	"codeberg.org/gmhafiz/go8/logger"
	db "codeberg.org/gmhafiz/go8/third_party/database"
	"codeberg.org/gmhafiz/go8/third_party/otlp"
	redisLib "codeberg.org/gmhafiz/go8/third_party/redis"
)

type Server struct {
	Version string
	cfg     *config.Config

	db   *sql.DB
	sqlx *sqlx.DB

	cache   *redis.Client
	cluster *redis.ClusterClient

	otlp *middleware.Config

	cors   *cors.Cors
	router *chi.Mux

	httpServer *http.Server
}

type Options func(opts *Server) error

func New(opts ...Options) *Server {
	s := defaultServer()

	for _, opt := range opts {
		err := opt(s)
		if err != nil {
			log.Fatalln(err)
		}
	}
	return s
}

func WithVersion(version string) Options {
	return func(opts *Server) error {
		log.Printf("Starting API version: %s\n", version)
		opts.Version = version
		return nil
	}
}

func WithConfig(cfg *config.Config) Options {
	return func(opts *Server) error {
		opts.cfg = cfg
		return nil
	}
}

func defaultServer() *Server {
	return &Server{
		cfg:    config.New(),
		router: chi.NewRouter(),
	}
}

func (s *Server) Init() {
	s.initLog()
	if err := s.cfg.Auth.ValidateSecrets(s.cfg.API.Env, s.cfg.Database.Pass); err != nil {
		log.Fatalln(err)
	}
	if err := s.cfg.Admin.ValidateSecrets(s.cfg.API.Env); err != nil {
		log.Fatalln(err)
	}
	s.setCors()
	s.newOpenTelemetry()
	s.newRedis()
	s.NewDatabase()
	s.newRouter()
	s.setGlobalMiddleware()
	s.InitDomains()
}

func (s *Server) initLog() {
	format := s.cfg.API.LogFormat
	if format == "" {
		if strings.EqualFold(s.cfg.API.Env, "development") {
			format = "text"
		} else {
			format = "json"
		}
	}
	slog.SetDefault(slog.New(logger.NewHandler(
		os.Stdout,
		logger.Options{
			Level:  logger.ParseLevel(s.cfg.API.LogLevel),
			Format: format,
		},
	)))
}

func (s *Server) setCors() {
	origins := s.cfg.Cors.AllowedOrigins
	if len(origins) == 0 && s.cfg.API.FrontendHost != "" {
		origins = []string{s.cfg.API.FrontendHost}
	}
	s.cors = cors.New(
		cors.Options{
			AllowedOrigins: origins,
			AllowedMethods: []string{
				http.MethodHead,
				http.MethodGet,
				http.MethodPost,
				http.MethodPut,
				http.MethodPatch,
				http.MethodDelete,
			},
			AllowedHeaders:   []string{"*"},
			AllowCredentials: true,
		})
}

func (s *Server) newOpenTelemetry() {
	ctx := context.Background()

	otlpConfig := s.cfg.OpenTelemetry

	if !otlpConfig.Enable {
		log.Println("not enabling otlp")
		return
	}

	log.Println("connecting to otlp...")

	shutdown := otlp.SetupOTLPExporter(ctx, s.cfg.OpenTelemetry)

	s.otlp = &middleware.Config{
		Cancel: shutdown,
	}
}

func (s *Server) newRedis() {
	if !s.cfg.Cache.Enable {
		return
	}

	if len(s.cfg.Cache.Hosts) > 0 {
		s.cluster = redisLib.NewCluster(s.cfg.Cache)
	} else {
		s.cache = redisLib.New(s.cfg.Cache)

		if err := redisotel.InstrumentTracing(s.cache); err != nil {
			panic(err)
		}
		if err := redisotel.InstrumentMetrics(s.cache); err != nil {
			panic(err)
		}
	}
}

func (s *Server) NewDatabase() {
	if s.cfg.Database.Driver == "" {
		log.Fatal("please fill in database credentials in .env file or set in environment variable")
	}

	s.sqlx = db.NewSqlx(s.cfg.Database)
	s.sqlx.SetMaxOpenConns(s.cfg.Database.MaxConnectionPool)
	s.sqlx.SetMaxIdleConns(s.cfg.Database.MaxIdleConnections)
	s.sqlx.SetConnMaxLifetime(s.cfg.Database.ConnectionsMaxLifeTime)
	s.db = s.sqlx.DB
}

func (s *Server) newRouter() {
	s.router = chi.NewRouter()
}

func (s *Server) setGlobalMiddleware() {
	s.router.NotFound(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusNotFound)
		_, _ = w.Write([]byte(`{"detail":"Not found"}`))
	})
	s.router.Use(chiMiddleware.RequestID)
	s.router.Use(middleware.RequestIDHeader)
	s.router.Use(middleware.SecurityHeaders)
	s.router.Use(s.cors.Handler)
	s.router.Use(middleware.Otlp(s.cfg.OpenTelemetry.Enable))
	s.router.Use(middleware.Audit)
	if s.cfg.API.RequestLog {
		s.router.Use(middleware.RequestLogger)
	}
	s.router.Use(middleware.Recovery)
}

func (s *Server) Migrate() {
	log.Println("migrating...")

	var databaseURL string
	switch s.cfg.Database.Driver {
	case "postgres":
		databaseURL = fmt.Sprintf("%s://%s:%s@%s:%d/%s?sslmode=%s",
			s.cfg.Database.Driver,
			s.cfg.Database.User,
			s.cfg.Database.Pass,
			s.cfg.Database.Host,
			s.cfg.Database.Port,
			s.cfg.Database.Name,
			s.cfg.Database.SslMode,
		)
	case "mysql":
		databaseURL = fmt.Sprintf("%s:%s@(%s:%d)/%s?parseTime=true",
			s.cfg.Database.User,
			s.cfg.Database.Pass,
			s.cfg.Database.Host,
			s.cfg.Database.Port,
			s.cfg.Database.Name,
		)
	}

	migrator := database.Migrator(s.db, database.WithDSN(databaseURL))
	migrator.Up()

	log.Println("done migration.")
}

func (s *Server) Run() {
	s.httpServer = &http.Server{
		Addr:              s.cfg.API.Host + ":" + s.cfg.API.Port,
		Handler:           s.router,
		ReadHeaderTimeout: s.cfg.API.ReadHeaderTimeout,
	}

	go func() {
		start(s)
	}()

	_ = gracefulShutdown(context.Background(), s)
}

func (s *Server) Config() *config.Config {
	return s.cfg
}

func (s *Server) Router() *chi.Mux {
	return s.router
}

// PrintAllRegisteredRoutes prints all registered routes from Chi router.
func (s *Server) PrintAllRegisteredRoutes(exceptions ...string) {
	walkFunc := func(method string, path string, handler http.Handler, middlewares ...func(http.Handler) http.Handler) error {
		for _, val := range exceptions {
			if strings.HasPrefix(path, val) {
				return nil
			}
		}

		switch method {
		case "GET":
			fmt.Printf("%s", gchalk.Green(fmt.Sprintf("%-8s", method)))
		case "POST", "PUT", "PATCH":
			fmt.Printf("%s", gchalk.Yellow(fmt.Sprintf("%-8s", method)))
		case "DELETE":
			fmt.Printf("%s", gchalk.Red(fmt.Sprintf("%-8s", method)))
		default:
			fmt.Printf("%s", gchalk.White(fmt.Sprintf("%-8s", method)))
		}

		fmt.Printf("%s", strPad(path, 35, "-", "RIGHT"))
		fmt.Printf("%s\n", strPad(getHandler(getModName(), handler), 60, "-", "LEFT"))

		return nil
	}
	if err := chi.Walk(s.router, walkFunc); err != nil {
		fmt.Print(err)
	}
}

func strPad(input string, padLength int, padString string, padType string) string {
	var output string

	inputLength := len(input)
	padStringLength := len(padString)

	if inputLength >= padLength {
		return input
	}

	repeat := math.Ceil(float64(1) + (float64(padLength-padStringLength))/float64(padStringLength))

	switch padType {
	case "RIGHT":
		output = input + strings.Repeat(padString, int(repeat))
		output = output[:padLength]
	case "LEFT":
		output = strings.Repeat(padString, int(repeat)) + input
		output = output[len(output)-padLength:]
	case "BOTH":
		length := (float64(padLength - inputLength)) / float64(2)
		repeat = math.Ceil(length / float64(padStringLength))
		output = strings.Repeat(padString, int(repeat))[:int(math.Floor(float64(length)))] + input + strings.Repeat(padString, int(repeat))[:int(math.Ceil(float64(length)))]
	}

	return output
}

func getHandler(projectName string, handler http.Handler) (funcName string) {
	funcName = runtime.FuncForPC(reflect.ValueOf(handler).Pointer()).Name()
	base := filepath.Base(funcName)

	nameSplit := strings.Split(funcName, "")
	if len(nameSplit) > len(projectName) {
		names := nameSplit[len(projectName):]
		path := strings.Join(names, "")
		pathSplit := strings.Split(path, "/")
		if len(pathSplit) > 1 {
			path = strings.Join(pathSplit[:len(pathSplit)-1], "/")
		}

		sFull := strings.Split(base, ".")
		s := sFull[len(sFull)-1:]
		s = strings.Split(s[0], "")
		if len(s) <= 4 && len(sFull) >= 3 {
			s = sFull[len(sFull)-3 : len(sFull)-2]
			return "@" + gchalk.Blue(strings.Join(s, ""))
		}
		if len(s) > 3 {
			s = s[:len(s)-3]
		}
		return path + "@" + gchalk.Blue(strings.Join(s, ""))
	}
	return base
}

func getModName() string {
	goModBytes, err := os.ReadFile("go.mod")
	if err != nil {
		return ""
	}
	return modfile.ModulePath(goModBytes)
}

func start(s *Server) {
	log.Printf("Serving at %s:%s\n", s.cfg.API.Host, s.cfg.API.Port)
	err := s.httpServer.ListenAndServe()
	if err != nil && err != http.ErrServerClosed {
		log.Fatal(err)
	}
}

func gracefulShutdown(ctx context.Context, s *Server) error {
	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)

	<-quit

	log.Println("Shutting down...")

	ctx, shutdown := context.WithTimeout(ctx, s.Config().API.GracefulTimeout)
	defer shutdown()

	if s.httpServer != nil {
		if err := s.httpServer.Shutdown(ctx); err != nil {
			log.Println(err)
		}
	}
	s.closeResources(ctx)

	return nil
}

func (s *Server) closeResources(ctx context.Context) {
	if s.sqlx != nil {
		_ = s.sqlx.Close()
	}
	if s.cluster != nil {
		_ = s.cluster.Close()
	}
	if s.cache != nil {
		_ = s.cache.Close()
	}
	if s.otlp != nil && s.otlp.Cancel != nil {
		s.otlp.Cancel()
	}
}
