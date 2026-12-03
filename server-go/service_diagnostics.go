package main

import "sort"

func severityRank(value string) int {
	switch value {
	case "高":
		return 0
	case "中":
		return 1
	default:
		return 2
	}
}

func (a *App) ListAnomalies(severity, status string) map[string]any {
	var result map[string]any
	a.store.Read(func(state *State) {
		benchmark := aggregateMetrics(filterMetrics(state, dateOffset(-6), dataEnd, "", ""))
		items := []map[string]any{}
		for _, anomaly := range state.Anomalies {
			if severity != "" && severity != "all" && anomaly.Severity != severity {
				continue
			}
			if status != "" && status != "all" && anomaly.Status != status {
				continue
			}
			item := map[string]any{
				"id":             anomaly.ID,
				"severity":       anomaly.Severity,
				"type":           anomaly.Type,
				"title":          anomaly.Title,
				"detail":         anomaly.Detail,
				"platformId":     anomaly.PlatformID,
				"creativeId":     anomaly.CreativeID,
				"metric":         anomaly.Metric,
				"delta":          anomaly.Delta,
				"status":         anomaly.Status,
				"owner":          anomaly.Owner,
				"detectedAt":     anomaly.DetectedAt,
				"evidence":       anomaly.Evidence,
				"recommendation": anomaly.Recommendation,
				"action":         anomaly.Action,
				"series":         []map[string]any{},
				"tree":           nil,
			}
			if creative := findCreative(state, anomaly.CreativeID); creative != nil {
				item["creative"] = map[string]any{
					"id":     creative.ID,
					"name":   creative.Name,
					"image":  creative.Image,
					"type":   creative.Type,
					"format": creative.Format,
				}
				daily := []map[string]any{}
				byDate := aggByDate(filterMetrics(state, dateOffset(-13), dataEnd, "", creative.ID))
				for i := 0; i < 14; i++ {
					date := dateOffset(-13 + i)
					agg := byDate[date]
					daily = append(daily, map[string]any{
						"date":     date,
						"spend":    agg.Spend,
						"installs": agg.Installs,
						"ctr":      agg.CTR,
						"cpa":      agg.CPA,
						"roas":     agg.ROAS,
					})
				}
				item["series"] = daily
				current := aggregateMetrics(filterMetrics(state, dateOffset(-6), dataEnd, "", creative.ID))
				previous := aggregateMetrics(filterMetrics(state, dateOffset(-13), dateOffset(-7), "", creative.ID))
				item["tree"] = map[string]any{
					"current":   current,
					"previous":  previous,
					"benchmark": map[string]any{"cpa": benchmark.CPA, "ctr": benchmark.CTR, "cvr": benchmark.CVR},
					"nodes": []map[string]any{
						{"key": "impressions", "label": "曝光", "value": current.Impressions, "delta": delta(float64(current.Impressions), float64(previous.Impressions))},
						{"key": "clicks", "label": "点击", "value": current.Clicks, "delta": delta(float64(current.Clicks), float64(previous.Clicks))},
						{"key": "installs", "label": "安装", "value": current.Installs, "delta": delta(float64(current.Installs), float64(previous.Installs))},
						{"key": "conversions", "label": "付费", "value": current.Conversions, "delta": delta(float64(current.Conversions), float64(previous.Conversions))},
					},
					"rates": []map[string]any{
						{"key": "cpm", "label": "CPM", "value": current.CPM, "prev": previous.CPM, "benchmark": benchmark.CPM, "format": "money"},
						{"key": "ctr", "label": "CTR", "value": current.CTR, "prev": previous.CTR, "benchmark": benchmark.CTR, "format": "pct"},
						{"key": "cvr", "label": "CVR", "value": current.CVR, "prev": previous.CVR, "benchmark": benchmark.CVR, "format": "pct"},
						{"key": "cpa", "label": "CPA", "value": current.CPA, "prev": previous.CPA, "benchmark": benchmark.CPA, "format": "money"},
					},
				}
			}
			if platform := findPlatform(state, anomaly.PlatformID); platform != nil {
				item["platform"] = map[string]any{
					"id":       platform.ID,
					"name":     platform.Name,
					"short":    platform.Short,
					"monogram": platform.Monogram,
				}
			}
			items = append(items, item)
		}
		sort.Slice(items, func(i, j int) bool {
			ri := severityRank(items[i]["severity"].(string))
			rj := severityRank(items[j]["severity"].(string))
			if ri != rj {
				return ri < rj
			}
			return items[i]["detectedAt"].(string) > items[j]["detectedAt"].(string)
		})

		counts := map[string]int{"high": 0, "medium": 0, "low": 0, "resolved": 0, "open": 0}
		for _, item := range items {
			status := item["status"].(string)
			if status == "已解决" {
				counts["resolved"]++
				continue
			}
			counts["open"]++
			switch item["severity"].(string) {
			case "高":
				counts["high"]++
			case "中":
				counts["medium"]++
			default:
				counts["low"]++
			}
		}

		syncRuns := []map[string]any{}
		runs := append([]SyncRun(nil), state.SyncRuns...)
		sort.Slice(runs, func(i, j int) bool { return runs[i].StartedAt > runs[j].StartedAt })
		if len(runs) > 9 {
			runs = runs[:9]
		}
		for _, run := range runs {
			connectionName, platformName, platformShort := "", "", ""
			if conn := findConnection(state, run.ConnectionID); conn != nil {
				connectionName = conn.Name
			}
			if platform := findPlatform(state, run.PlatformID); platform != nil {
				platformName, platformShort = platform.Name, platform.Short
			}
			syncRuns = append(syncRuns, map[string]any{
				"id":             run.ID,
				"kind":           run.Kind,
				"status":         run.Status,
				"startedAt":      run.StartedAt,
				"finishedAt":     run.FinishedAt,
				"records":        run.Records,
				"message":        run.Message,
				"connectionName": connectionName,
				"platformName":   platformName,
				"platformShort":  platformShort,
			})
		}

		attrMetrics := filterMetrics(state, dateOffset(-6), dataEnd, "", "")
		attrBuckets := map[string][]Metric{}
		for _, metric := range attrMetrics {
			attrBuckets[metric.PlatformID] = append(attrBuckets[metric.PlatformID], metric)
		}
		attribution := []map[string]any{}
		for id, metrics := range attrBuckets {
			platform := findPlatform(state, id)
			agg := aggregateMetrics(metrics)
			gap := 0.0
			if agg.Conversions > 0 {
				gap = round((float64(agg.PlatformConversions)/float64(agg.Conversions)-1)*100, 1)
			}
			name, short := "", ""
			if platform != nil {
				name, short = platform.Name, platform.Short
			}
			attribution = append(attribution, map[string]any{
				"platformId":          id,
				"platformName":        name,
				"platformShort":       short,
				"conversions":         agg.Conversions,
				"platformConversions": agg.PlatformConversions,
				"gap":                 gap,
			})
		}
		sort.Slice(attribution, func(i, j int) bool {
			return attribution[i]["platformConversions"].(int) > attribution[j]["platformConversions"].(int)
		})

		freshness := []map[string]any{}
		for i := range state.Connections {
			connection := &state.Connections[i]
			platform := findPlatform(state, connection.PlatformID)
			name, short := "", ""
			if platform != nil {
				name, short = platform.Name, platform.Short
			}
			freshness = append(freshness, map[string]any{
				"id":             connection.ID,
				"platformId":     connection.PlatformID,
				"platformName":   name,
				"platformShort":  short,
				"lastSyncAt":     connection.LastSyncAt,
				"lastSyncStatus": connection.LastSyncStatus,
				"health":         connectionHealth(connection),
			})
		}

		result = map[string]any{
			"summary": map[string]any{
				"high":     counts["high"],
				"medium":   counts["medium"],
				"low":      counts["low"],
				"resolved": counts["resolved"],
				"open":     counts["open"],
				"total":    len(items),
			},
			"benchmark":   benchmark,
			"items":       items,
			"syncRuns":    syncRuns,
			"attribution": attribution,
			"freshness":   freshness,
		}
	})
	return result
}

func (a *App) UpdateAnomaly(id string, payload map[string]any) (map[string]any, error) {
	err := a.store.Write(func(state *State) error {
		anomaly := findAnomaly(state, id)
		if anomaly == nil {
			return errNotFound
		}
		status := toString(payload["status"])
		if status == "待处理" || status == "处理中" || status == "已解决" {
			anomaly.Status = status
		}
		if toString(payload["action"]) == "pause_creative" && anomaly.CreativeID != "" {
			if creative := findCreative(state, anomaly.CreativeID); creative != nil {
				creative.Status = "已暂停"
			}
			anomaly.Status = "已解决"
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	var result map[string]any
	a.store.Read(func(state *State) {
		if anomaly := findAnomaly(state, id); anomaly != nil {
			result = map[string]any{
				"id":     anomaly.ID,
				"status": anomaly.Status,
				"title":  anomaly.Title,
			}
		}
	})
	return result, nil
}
