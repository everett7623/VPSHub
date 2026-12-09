package tasks

import (
	"context"
	"log/slog"
	"os"
	"path/filepath"
	"sync/atomic"
	"testing"
	"time"

	"github.com/evenfrank/vpshub/internal/config"
	"github.com/evenfrank/vpshub/internal/store"
)

func TestProdConcurrencyEnforced(t *testing.T) {
	dir := t.TempDir()
	root, _ := os.Getwd()
	t.Setenv("VPSHUB_MIGRATIONS", filepath.Join(root, "..", "..", "migrations"))
	db, err := store.Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()

	cfg := config.Default()
	cfg.TaskMaxConc = 5
	cfg.TaskProdConc = 1

	w := NewWorker(db, cfg, nil, slog.Default())
	var cur, peak int32
	w.Register("shell", func(ctx context.Context, item *store.TaskItem, task *store.Task, vps *store.VPS) (string, error) {
		n := atomic.AddInt32(&cur, 1)
		for {
			old := atomic.LoadInt32(&peak)
			if n <= old || atomic.CompareAndSwapInt32(&peak, old, n) {
				break
			}
		}
		time.Sleep(40 * time.Millisecond)
		atomic.AddInt32(&cur, -1)
		return "ok", nil
	})

	task := &store.Task{
		ID: "t-prod-conc", Type: "shell", Status: "pending", RiskLevel: "medium",
		Concurrency: 5, TimeoutSec: 30, CanaryVPSIds: "[]", FailThreshold: 1,
		Payload: `{"command":"echo ok"}`, CreatedBy: "admin",
	}
	if err := db.CreateTask(task); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < 4; i++ {
		id, err := db.CreateVPS(&store.VPS{
			Name: "prod-" + string(rune('a'+i)), Host: "10.0.1." + string(rune('1'+i)),
			SSHUser: "ops", Environment: "production", OpMode: "normal_tasks",
			Tags: "[]", MaintenanceWins: "[]",
		})
		if err != nil {
			t.Fatal(err)
		}
		if _, err := db.CreateTaskItem(task.ID, id); err != nil {
			t.Fatal(err)
		}
	}

	w.runTask(context.Background(), task)

	if got := atomic.LoadInt32(&peak); got != 1 {
		t.Fatalf("expected production peak concurrency 1, got %d", got)
	}
	done, err := db.GetTask(task.ID)
	if err != nil || done.Status != "success" {
		t.Fatalf("task status=%v err=%v", done.Status, err)
	}
}
