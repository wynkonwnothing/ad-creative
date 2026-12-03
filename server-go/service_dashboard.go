package main

import (
	"sort"
	"strings"
)

func (a *App) Meta() map[string]any {
	var result map[string]any
	a.store.Read(func(state *State) {
		platforms := make([]map[string]any, 0, len(state.Platforms))
		for _, platform := range state.Platforms {
			platforms = append(platforms, map[string]any{
				"id":           platform.ID,
				"name":         platform.Name,
				"short":        platform.Short,
				"region":       platform.Region,
				"monogram":     platform.Monogram,
				"vendor":       platform.Vendor,
				"docs":         platform.Docs,
				"capabilities": platform.Capabilities,
			})
		}
		accounts := make([]map[string]any, 0, len(state.Accounts))
		for _, account := range state.Accounts {
			platform := findPlatform(state, account.PlatformID)
			connection := findConnection(state, account.ConnectionID)
			platformName, platformShort, monogram, connectionStatus := "", "", "", ""
			if platform != nil {
				platformName, platformShort, monogram = platform.Name, platform.Short, platform.Monogram
			}
			if connection != nil {
				connectionStatus = connection.Status
			}
			accounts = append(accounts, map[string]any{
				"id":               account.ID,
				"connectionId":     account.ConnectionID,
				"platformId":       account.PlatformID,
				"name":             account.Name,
				"externalId":       account.ExternalID,
				"currency":         account.Currency,
				"timezone":         account.Timezone,
				"status":           account.Status,
				"spend30d":         round(account.Spend30d, 2),
				"isDefault":        account.IsDefault,
				"platformName":     platformName,
				"platformShort":    platformShort,
				"monogram":         monogram,
				"connectionStatus": connectionStatus,
			})
		}
		sort.Slice(accounts, func(i, j int) bool {
			if accounts[i]["platformName"].(string) == accounts[j]["platformName"].(string) {
				if accounts[i]["isDefault"].(bool) != accounts[j]["isDefault"].(bool) {
					return accounts[i]["isDefault"].(bool)
				}
				return accounts[i]["name"].(string) < accounts[j]["name"].(string)
			}
			return accounts[i]["platformName"].(string) < accounts[j]["platformName"].(string)
		})
		connected := 0
		attention := 0
		for i := range state.Connections {
			connection := &state.Connections[i]
			if connection.Status != "disconnected" {
				connected++
			}
			if connectionHealth(connection).Tone == "warn" {
				attention++
			}
		}
		result = map[string]any{
			"workspace": map[string]any{
				"team":    "全球买量中台 · RMG AdOps",
				"scope":   "全部游戏",
				"markets": "国内 + 海外",
				"user":    map[string]any{"name": "李策划", "team": "买量二组", "avatar": "李"},
			},
			"updatedAt": "2026-12-04T00:36:00+08:00",
			"dataEnd":   dataEnd,
			"counts": map[string]any{
				"creatives":  len(state.Creatives),
				"connected":  connected,
				"attention":  attention,
				"platforms":  len(state.Platforms),
				"accounts":   len(state.Accounts),
				"anomalies":  countOpenAnomalies(state),
				"deliveries": len(state.Deliveries),
			},
			"platforms":  platforms,
			"accounts":   accounts,
			"objectives": []string{"安装", "付费", "注册", "留存", "再营销"},
			"campaignSuggestions": []string{
				"暮色庄园_安卓大推_1204",
				"DUSTLINE_US_Prospecting_1204",
				"暮色庄园_素材冷启_1204",
				"DUSTLINE_Retargeting_1204",
			},
			"datePresets": []map[string]any{
				{"value": 7, "label": "近 7 天"},
				{"value": 14, "label": "近 14 天"},
				{"value": 30, "label": "近 30 天"},
			},
		}
	})
	return result
}

func countOpenAnomalies(state *State) int {
	count := 0
	for _, anomaly := range state.Anomalies {
		if anomaly.Status != "已解决" {
			count++
		}
	}
	return count
}

func (a *App) Dashboard(days int, platform string) map[string]any {
	var result map[string]any
	a.store.Read(func(state *State) {
		r := dateBounds(days)
		currentMetrics := filterMetrics(state, r.Start, r.End, platform, "")
		previousMetrics := filterMetrics(state, r.PrevStart, r.PrevEnd, platform, "")
		current := aggregateMetrics(currentMetrics)
		previous := aggregateMetrics(previousMetrics)

		byDate := aggByDate(currentMetrics)
		trend := make([]map[string]any, 0, r.Days)
		for i := 0; i < r.Days; i++ {
			date := dateOffset(-(r.Days - 1) + i)
			agg := byDate[date]
			trend = append(trend, map[string]any{
				"date":        date,
				"impressions": agg.Impressions,
				"clicks":      agg.Clicks,
				"spend":       agg.Spend,
				"installs":    agg.Installs,
				"conversions": agg.Conversions,
				"revenue":     agg.Revenue,
				"ctr":         agg.CTR,
				"cvr":         agg.CVR,
				"cpa":         agg.CPA,
				"roas":        agg.ROAS,
			})
		}

		type platformBucket struct {
			metrics []Metric
		}
		buckets := map[string]*platformBucket{}
		for _, metric := range currentMetrics {
			if buckets[metric.PlatformID] == nil {
				buckets[metric.PlatformID] = &platformBucket{}
			}
			buckets[metric.PlatformID].metrics = append(buckets[metric.PlatformID].metrics, metric)
		}
		platforms := make([]map[string]any, 0, len(buckets))
		for id, bucket := range buckets {
			platform := findPlatform(state, id)
			if platform == nil {
				continue
			}
			agg := aggregateMetrics(bucket.metrics)
			share := 0.0
			if current.Spend > 0 {
				share = round(agg.Spend/current.Spend*100, 1)
			}
			platforms = append(platforms, map[string]any{
				"id":                  platform.ID,
				"name":                platform.Name,
				"short":               platform.Short,
				"region":              platform.Region,
				"monogram":            platform.Monogram,
				"impressions":         agg.Impressions,
				"clicks":              agg.Clicks,
				"spend":               agg.Spend,
				"installs":            agg.Installs,
				"conversions":         agg.Conversions,
				"platformConversions": agg.PlatformConversions,
				"revenue":             agg.Revenue,
				"ctr":                 agg.CTR,
				"cvr":                 agg.CVR,
				"cpa":                 agg.CPA,
				"cpm":                 agg.CPM,
				"roas":                agg.ROAS,
				"share":               share,
			})
		}
		sort.Slice(platforms, func(i, j int) bool {
			return platforms[i]["spend"].(float64) > platforms[j]["spend"].(float64)
		})

		type creativeBucket struct {
			metrics []Metric
		}
		creativeBuckets := map[string]*creativeBucket{}
		for _, metric := range currentMetrics {
			if creativeBuckets[metric.CreativeID] == nil {
				creativeBuckets[metric.CreativeID] = &creativeBucket{}
			}
			creativeBuckets[metric.CreativeID].metrics = append(creativeBuckets[metric.CreativeID].metrics, metric)
		}
		ranking := make([]map[string]any, 0, len(creativeBuckets))
		for id, bucket := range creativeBuckets {
			creative := findCreative(state, id)
			if creative == nil {
				continue
			}
			agg := aggregateMetrics(bucket.metrics)
			share := 0.0
			if current.Spend > 0 {
				share = round(agg.Spend/current.Spend*100, 1)
			}
			platformSet := map[string]bool{}
			for _, metric := range bucket.metrics {
				platformSet[metric.PlatformID] = true
			}
			spark := []map[string]any{}
			for _, metric := range state.Metrics {
				if metric.CreativeID != id || !within(metric.Date, dateOffset(-6), dataEnd) {
					continue
				}
				spark = append(spark, map[string]any{
					"date":     metric.Date,
					"spend":    round(metric.Spend, 2),
					"installs": metric.Installs,
					"ctr":      round(float64(metric.Clicks)/float64(maxInt(metric.Impressions, 1))*100, 2),
				})
			}
			ranking = append(ranking, map[string]any{
				"id":            creative.ID,
				"name":          creative.Name,
				"type":          creative.Type,
				"format":        creative.Format,
				"image":         creative.Image,
				"status":        creative.Status,
				"tags":          creative.Tags,
				"platformCount": len(platformSet),
				"impressions":   agg.Impressions,
				"clicks":        agg.Clicks,
				"spend":         agg.Spend,
				"installs":      agg.Installs,
				"conversions":   agg.Conversions,
				"revenue":       agg.Revenue,
				"ctr":           agg.CTR,
				"cvr":           agg.CVR,
				"cpa":           agg.CPA,
				"cpm":           agg.CPM,
				"roas":          agg.ROAS,
				"share":         share,
				"spark":         spark,
			})
		}
		sort.Slice(ranking, func(i, j int) bool {
			return ranking[i]["spend"].(float64) > ranking[j]["spend"].(float64)
		})
		if len(ranking) > 8 {
			ranking = ranking[:8]
		}

		attention := 0
		connected := 0
		for i := range state.Connections {
			connection := &state.Connections[i]
			if connection.Status != "disconnected" {
				connected++
			}
			if connectionHealth(connection).Tone != "ok" {
				attention++
			}
		}

		result = map[string]any{
			"range": map[string]any{
				"days":      r.Days,
				"start":     r.Start,
				"end":       r.End,
				"prevStart": r.PrevStart,
				"prevEnd":   r.PrevEnd,
				"platform":  platform,
			},
			"current":  current,
			"previous": previous,
			"deltas": map[string]any{
				"spend":    delta(current.Spend, previous.Spend),
				"installs": delta(float64(current.Installs), float64(previous.Installs)),
				"cpa":      delta(current.CPA, previous.CPA),
				"roas":     delta(current.ROAS, previous.ROAS),
				"ctr":      delta(current.CTR, previous.CTR),
				"cvr":      delta(current.CVR, previous.CVR),
			},
			"trend":     trend,
			"platforms": platforms,
			"ranking":   ranking,
			"funnel": map[string]any{
				"impressions":    current.Impressions,
				"clicks":         current.Clicks,
				"installs":       current.Installs,
				"conversions":    current.Conversions,
				"clickRate":      current.CTR,
				"installRate":    current.CVR,
				"conversionRate": dividePct(current.Conversions, current.Installs),
			},
			"health": map[string]any{
				"attention":     attention,
				"total":         len(state.Connections),
				"connected":     connected,
				"openAnomalies": countOpenAnomalies(state),
				"lagMinutes":    60,
			},
			"updatedAt": demoNow,
		}
	})
	return result
}

func dividePct(part, total int) float64 {
	if total == 0 {
		return 0
	}
	return round(float64(part)/float64(total)*100, 2)
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}

func normalizeSearch(values ...string) string {
	return strings.ToLower(strings.Join(values, " "))
}
