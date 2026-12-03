package main

import (
	"embed"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

//go:embed seed.json
var seedFile embed.FS

var errNotFound = errors.New("资源不存在")

type App struct {
	store     *Store
	uploadDir string
	webDir    string
}

func main() {
	addr := flag.String("addr", "127.0.0.1:8787", "listen address")
	dataPath := flag.String("data", "data/state.json", "state file path")
	webDir := flag.String("web", "../web", "frontend directory")
	uploadDir := flag.String("uploads", "uploads", "upload directory")
	flag.Parse()

	seed, err := seedFile.ReadFile("seed.json")
	if err != nil {
		log.Fatal(err)
	}
	store, err := NewStore(*dataPath, seed)
	if err != nil {
		log.Fatalf("open store: %v", err)
	}
	if err := os.MkdirAll(*uploadDir, 0o755); err != nil {
		log.Fatal(err)
	}
	app := &App{store: store, uploadDir: *uploadDir, webDir: *webDir}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/health", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, map[string]any{"ok": true, "time": time.Now().Format(time.RFC3339)})
	})
	mux.HandleFunc("GET /api/meta", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, app.Meta())
	})
	mux.HandleFunc("GET /api/dashboard", func(w http.ResponseWriter, r *http.Request) {
		days := queryInt(r, "days", 7)
		writeJSON(w, http.StatusOK, app.Dashboard(days, queryString(r, "platform", "all")))
	})
	mux.HandleFunc("GET /api/creatives", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, app.ListCreatives(
			queryInt(r, "days", 7),
			queryString(r, "q", ""),
			queryString(r, "platform", "all"),
			queryString(r, "type", "all"),
			queryString(r, "status", "all"),
			queryString(r, "sort", "spend"),
		))
	})
	mux.HandleFunc("POST /api/creatives", func(w http.ResponseWriter, r *http.Request) {
		payload, err := readJSON(r)
		if err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		result, err := app.CreateCreative(payload)
		if err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		writeJSON(w, http.StatusCreated, result)
	})
	mux.HandleFunc("GET /api/creatives/{id}", func(w http.ResponseWriter, r *http.Request) {
		creative := app.GetCreative(r.PathValue("id"))
		if creative == nil {
			writeError(w, http.StatusNotFound, errNotFound)
			return
		}
		writeJSON(w, http.StatusOK, creative)
	})
	mux.HandleFunc("PATCH /api/creatives/{id}/status", func(w http.ResponseWriter, r *http.Request) {
		payload, err := readJSON(r)
		if err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		result, err := app.UpdateCreativeStatus(r.PathValue("id"), toString(payload["status"]))
		if err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		writeJSON(w, http.StatusOK, result)
	})
	mux.HandleFunc("GET /api/connections", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, app.ListConnections())
	})
	mux.HandleFunc("PATCH /api/connections/{id}", func(w http.ResponseWriter, r *http.Request) {
		payload, err := readJSON(r)
		if err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		result, err := app.UpdateConnection(r.PathValue("id"), payload)
		if err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		writeJSON(w, http.StatusOK, result)
	})
	mux.HandleFunc("POST /api/connections/{id}/test", func(w http.ResponseWriter, r *http.Request) {
		result, err := app.TestConnection(r.PathValue("id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		writeJSON(w, http.StatusOK, result)
	})
	mux.HandleFunc("POST /api/connections/{id}/sync", func(w http.ResponseWriter, r *http.Request) {
		result, err := app.SyncConnection(r.PathValue("id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		writeJSON(w, http.StatusOK, result)
	})
	mux.HandleFunc("GET /api/deliveries", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, app.ListDeliveries())
	})
	mux.HandleFunc("POST /api/deliveries", func(w http.ResponseWriter, r *http.Request) {
		payload, err := readJSON(r)
		if err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		result, err := app.CreateBatch(payload)
		if err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		writeJSON(w, http.StatusCreated, result)
	})
	mux.HandleFunc("GET /api/deliveries/{id}", func(w http.ResponseWriter, r *http.Request) {
		batch := app.GetBatch(r.PathValue("id"))
		if batch == nil {
			writeError(w, http.StatusNotFound, errNotFound)
			return
		}
		writeJSON(w, http.StatusOK, batch)
	})
	mux.HandleFunc("POST /api/deliveries/{id}/retry", func(w http.ResponseWriter, r *http.Request) {
		result, err := app.RetryDelivery(r.PathValue("id"))
		if err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		writeJSON(w, http.StatusOK, result)
	})
	mux.HandleFunc("GET /api/insights", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, app.Insights(queryInt(r, "days", 7)))
	})
	mux.HandleFunc("GET /api/diagnostics", func(w http.ResponseWriter, r *http.Request) {
		writeJSON(w, http.StatusOK, app.ListAnomalies(queryString(r, "severity", "all"), queryString(r, "status", "all")))
	})
	mux.HandleFunc("PATCH /api/anomalies/{id}", func(w http.ResponseWriter, r *http.Request) {
		payload, err := readJSON(r)
		if err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		result, err := app.UpdateAnomaly(r.PathValue("id"), payload)
		if errors.Is(err, errNotFound) {
			writeError(w, http.StatusNotFound, err)
			return
		}
		if err != nil {
			writeError(w, http.StatusBadRequest, err)
			return
		}
		writeJSON(w, http.StatusOK, result)
	})
	mux.HandleFunc("POST /api/admin/reset", func(w http.ResponseWriter, r *http.Request) {
		if err := app.store.Reset(seed); err != nil {
			writeError(w, http.StatusInternalServerError, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"ok": true})
	})

	fileServer := http.FileServer(http.Dir(*webDir))
	mux.Handle("/uploads/", http.StripPrefix("/uploads/", http.FileServer(http.Dir(*uploadDir))))
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/" {
			http.ServeFile(w, r, filepath.Join(*webDir, "index.html"))
			return
		}
		if _, err := os.Stat(filepath.Join(*webDir, filepath.Clean(r.URL.Path))); err != nil {
			http.ServeFile(w, r, filepath.Join(*webDir, "index.html"))
			return
		}
		fileServer.ServeHTTP(w, r)
	})

	handler := withCORS(withLog(mux))
	log.Printf("PRISM API + Web on http://%s  (web=%s)", *addr, *webDir)
	if err := http.ListenAndServe(*addr, handler); err != nil {
		log.Fatal(err)
	}
}

func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Headers", "content-type")
		w.Header().Set("Access-Control-Allow-Methods", "GET,POST,PATCH,OPTIONS")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func withLog(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		next.ServeHTTP(w, r)
		if strings.HasPrefix(r.URL.Path, "/api/") {
			log.Printf("%s %s %s", r.Method, r.URL.RequestURI(), time.Since(start).Round(time.Millisecond))
		}
	})
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("content-type", "application/json; charset=utf-8")
	w.Header().Set("cache-control", "no-store")
	w.WriteHeader(status)
	encoder := json.NewEncoder(w)
	encoder.SetEscapeHTML(false)
	_ = encoder.Encode(payload)
}

func writeError(w http.ResponseWriter, status int, err error) {
	writeJSON(w, status, map[string]any{"error": err.Error()})
}

func readJSON(r *http.Request) (map[string]any, error) {
	defer r.Body.Close()
	decoder := json.NewDecoder(io.LimitReader(r.Body, 12*1024*1024))
	var payload map[string]any
	if err := decoder.Decode(&payload); err != nil {
		return nil, fmt.Errorf("请求体不是合法 JSON: %w", err)
	}
	return payload, nil
}

func queryString(r *http.Request, key, fallback string) string {
	value := r.URL.Query().Get(key)
	if value == "" {
		return fallback
	}
	return value
}

func queryInt(r *http.Request, key string, fallback int) int {
	value, err := strconv.Atoi(r.URL.Query().Get(key))
	if err != nil {
		return fallback
	}
	return value
}
