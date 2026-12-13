package logger

import (
	"context"
	"io"
	"log/slog"
	"strings"

	chiMiddleware "github.com/go-chi/chi/v5/middleware"
	"go.opentelemetry.io/otel/trace"
)

const (
	keyTraceID   = "trace_id"
	keySpanID    = "span_id"
	keyRequestID = "request_id"
)

// Options configures the structured application logger.
type Options struct {
	Level  slog.Level
	Format string // "text" or "json"
}

type WithTraceID struct {
	h slog.Handler
}

// NewTraceHandler constructs a JSON slog handler enriched with trace_id, span_id, and request_id.
func NewTraceHandler(w io.Writer, opts *slog.HandlerOptions) *WithTraceID {
	if opts == nil {
		opts = &slog.HandlerOptions{}
	}
	return &WithTraceID{
		h: slog.NewJSONHandler(w, opts),
	}
}

// NewHandler constructs a text (dev-friendly) or json (prod) slog handler enriched with trace and request IDs.
func NewHandler(w io.Writer, cfg Options) *WithTraceID {
	handlerOpts := &slog.HandlerOptions{
		Level: cfg.Level,
	}
	var base slog.Handler
	if strings.EqualFold(cfg.Format, "text") {
		base = slog.NewTextHandler(w, handlerOpts)
	} else {
		base = slog.NewJSONHandler(w, handlerOpts)
	}
	return &WithTraceID{h: base}
}

// ParseLevel parses a log level string ("debug", "info", "warn", "error"). Defaults to Info.
func ParseLevel(raw string) slog.Level {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "debug":
		return slog.LevelDebug
	case "warn", "warning":
		return slog.LevelWarn
	case "error":
		return slog.LevelError
	default:
		return slog.LevelInfo
	}
}

func (t *WithTraceID) Enabled(ctx context.Context, level slog.Level) bool {
	return t.h.Enabled(ctx, level)
}

func (t *WithTraceID) Handle(ctx context.Context, r slog.Record) error {
	if reqID := chiMiddleware.GetReqID(ctx); reqID != "" {
		r.AddAttrs(slog.String(keyRequestID, reqID))
	}
	span := trace.SpanFromContext(ctx).SpanContext()
	if span.HasSpanID() {
		r.AddAttrs(
			slog.String(keyTraceID, span.TraceID().String()),
			slog.String(keySpanID, span.SpanID().String()),
		)
	}
	if r.Message != "" {
		trace.SpanFromContext(ctx).AddEvent(r.Message)
	}
	return t.h.Handle(ctx, r)
}

func (t *WithTraceID) WithAttrs(attrs []slog.Attr) slog.Handler {
	return &WithTraceID{h: t.h.WithAttrs(attrs)}
}

func (t *WithTraceID) WithGroup(name string) slog.Handler {
	return &WithTraceID{h: t.h.WithGroup(name)}
}
