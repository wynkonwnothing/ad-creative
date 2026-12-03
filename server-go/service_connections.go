package main

import (
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"
)

func (a *App) ListConnections() map[string]any {
	var result map[string]any
	a.store.Read(func(state *State) {
		accountsByPlatform := map[string][]map[string]any{}
		for _, account := range state.Accounts {
			accountsByPlatform[account.PlatformID] = append(accountsByPlatform[account.PlatformID], map[string]any{
				"id":         account.ID,
				"name":       account.Name,
				"externalId": account.ExternalID,
				"currency":   account.Currency,
				"timezone":   account.Timezone,
				"status":     account.Status,
				"spend30d":   round(account.Spend30d, 2),
				"isDefault":  account.IsDefault,
			})
		}
		anomalyCount := map[string]int{}
		for _, anomaly := range state.Anomalies {
			if anomaly.Status != "已解决" && anomaly.PlatformID != "" {
				anomalyCount[anomaly.PlatformID]++
			}
		}
		spendByPlatform := map[string]float64{}
		for _, metric := range state.Metrics {
			spendByPlatform[metric.PlatformID] += metric.Spend
		}
		platforms := []map[string]any{}
		for _, platform := range state.Platforms {
			connection := findConnection(state, platform.ID)
			connector := connectorFor(platform.ID)
			var connView any
			health := connectionHealth(connection)
			configured := false
			if connection != nil {
				configured = isConfigured(*connection)
				runs := []SyncRun{}
				for _, run := range state.SyncRuns {
					if run.ConnectionID == connection.ID {
						runs = append(runs, run)
					}
				}
				sort.Slice(runs, func(i, j int) bool { return runs[i].StartedAt > runs[j].StartedAt })
				if len(runs) > 4 {
					runs = runs[:4]
				}
				runViews := make([]map[string]any, 0, len(runs))
				for _, run := range runs {
					runViews = append(runViews, map[string]any{
						"id":         run.ID,
						"kind":       run.Kind,
						"status":     run.Status,
						"startedAt":  run.StartedAt,
						"finishedAt": run.FinishedAt,
						"records":    run.Records,
						"message":    run.Message,
					})
				}
				connView = map[string]any{
					"id":             connection.ID,
					"name":           connection.Name,
					"status":         connection.Status,
					"authType":       connection.AuthType,
					"accountCount":   connection.AccountCount,
					"lastSyncAt":     connection.LastSyncAt,
					"lastSyncStatus": connection.LastSyncStatus,
					"tokenExpiresAt": connection.TokenExpiresAt,
					"syncSchedule":   connection.SyncSchedule,
					"autoPush":       connection.AutoPush,
					"configPreview":  maskConfig(connection.Config),
					"configured":     configured,
					"runs":           runViews,
				}
			}
			platforms = append(platforms, map[string]any{
				"id":            platform.ID,
				"name":          platform.Name,
				"short":         platform.Short,
				"vendor":        platform.Vendor,
				"region":        platform.Region,
				"monogram":      platform.Monogram,
				"docs":          platform.Docs,
				"authHint":      platform.AuthHint,
				"capabilities":  platform.Capabilities,
				"authFields":    connector.AuthFields,
				"connection":    connView,
				"accounts":      accountsByPlatform[platform.ID],
				"health":        health,
				"openAnomalies": anomalyCount[platform.ID],
				"spend30d":      round(spendByPlatform[platform.ID], 2),
			})
		}
		sort.SliceStable(platforms, func(i, j int) bool {
			ri, rj := platforms[i]["region"].(string), platforms[j]["region"].(string)
			if ri != rj {
				return ri == "国内"
			}
			return platforms[i]["spend30d"].(float64) > platforms[j]["spend30d"].(float64)
		})
		connected, attention, disconnected := 0, 0, 0
		for i := range state.Connections {
			connection := &state.Connections[i]
			if connection.Status == "disconnected" {
				disconnected++
			} else {
				connected++
			}
			if connectionHealth(connection).Tone == "warn" {
				attention++
			}
		}
		result = map[string]any{
			"updatedAt": demoNow,
			"summary": map[string]any{
				"total":        len(state.Platforms),
				"connected":    connected,
				"attention":    attention,
				"disconnected": disconnected,
				"accounts":     len(state.Accounts),
			},
			"platforms": platforms,
		}
	})
	return result
}

func (a *App) UpdateConnection(id string, payload map[string]any) (map[string]any, error) {
	err := a.store.Write(func(state *State) error {
		connection := findConnection(state, id)
		if connection == nil {
			return errors.New("连接不存在")
		}
		if name := strings.TrimSpace(toString(payload["name"])); name != "" {
			connection.Name = name
		}
		if raw, ok := payload["config"].(map[string]any); ok {
			if connection.Config == nil {
				connection.Config = map[string]string{}
			}
			for key, value := range raw {
				text := strings.TrimSpace(fmt.Sprintf("%v", value))
				if text == "" || strings.Contains(text, "••") {
					continue
				}
				connection.Config[key] = text
			}
		}
		if schedule := strings.TrimSpace(toString(payload["syncSchedule"])); schedule != "" {
			connection.SyncSchedule = schedule
		}
		if value, ok := payload["autoPush"]; ok {
			connection.AutoPush = fmt.Sprintf("%v", value) == "true"
		}
		connection.Status = "connected"
		if !isConfigured(*connection) {
			connection.Status = "disconnected"
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return map[string]any{"ok": true}, nil
}

func (a *App) TestConnection(id string) (TestResult, error) {
	var conn Connection
	var platform Platform
	var accountCount int
	a.store.Read(func(state *State) {
		if item := findConnection(state, id); item != nil {
			conn = *item
			if p := findPlatform(state, item.PlatformID); p != nil {
				platform = *p
			}
			for _, account := range state.Accounts {
				if account.ConnectionID == item.ID {
					accountCount++
				}
			}
		}
	})
	if conn.ID == "" {
		return TestResult{}, errors.New("连接不存在")
	}
	return testConnector(conn, platform, accountCount), nil
}

func (a *App) SyncConnection(id string) (map[string]any, error) {
	var conn Connection
	var platform Platform
	accounts := []Account{}
	a.store.Read(func(state *State) {
		if item := findConnection(state, id); item != nil {
			conn = *item
			if p := findPlatform(state, item.PlatformID); p != nil {
				platform = *p
			}
			for _, account := range state.Accounts {
				if account.ConnectionID == item.ID {
					accounts = append(accounts, account)
				}
			}
		}
	})
	if conn.ID == "" {
		return nil, errors.New("连接不存在")
	}
	if !isConfigured(conn) {
		return nil, errors.New("连接未完成授权，无法同步")
	}
	startedAt := time.Now().Format(time.RFC3339)
	totalRecords := 0
	for range accounts {
		spec := connectorFor(platform.ID)
		sleepRandom(300, 900)
		totalRecords += 120 + randomBetween(10, 240)
		_ = spec
	}
	finishedAt := time.Now().Format(time.RFC3339)
	run := SyncRun{
		ID:           fmt.Sprintf("SR-%s", strings.ToUpper(strconvBase36(time.Now().UnixNano()))),
		ConnectionID: conn.ID,
		PlatformID:   conn.PlatformID,
		Kind:         "报表拉取",
		Status:       "success",
		StartedAt:    startedAt,
		FinishedAt:   finishedAt,
		Records:      totalRecords,
		Message:      fmt.Sprintf("已同步 %d 个账户 · %d 条报表记录 · 数据截至 %s", len(accounts), totalRecords, dataEnd),
	}
	err := a.store.Write(func(state *State) error {
		state.SyncRuns = append([]SyncRun{run}, state.SyncRuns...)
		if item := findConnection(state, id); item != nil {
			item.LastSyncAt = finishedAt
			item.LastSyncStatus = "success"
			if item.Status == "attention" {
				item.Status = "connected"
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	return map[string]any{
		"id":         run.ID,
		"status":     run.Status,
		"records":    run.Records,
		"message":    run.Message,
		"startedAt":  run.StartedAt,
		"finishedAt": run.FinishedAt,
	}, nil
}
