package main

import (
	"fmt"
	"math"
	"sort"
	"strconv"
	"strings"
	"time"
)

type Aggregate struct {
	Impressions         int     `json:"impressions"`
	Clicks              int     `json:"clicks"`
	Spend               float64 `json:"spend"`
	Installs            int     `json:"installs"`
	Conversions         int     `json:"conversions"`
	PlatformConversions int     `json:"platformConversions"`
	Revenue             float64 `json:"revenue"`
	VideoViews          int     `json:"videoViews"`
	RetentionD1         int     `json:"retentionD1"`
	CTR                 float64 `json:"ctr"`
	CVR                 float64 `json:"cvr"`
	CPA                 float64 `json:"cpa"`
	CPM                 float64 `json:"cpm"`
	ROAS                float64 `json:"roas"`
}

type DateRange struct {
	Days      int    `json:"days"`
	Start     string `json:"start"`
	End       string `json:"end"`
	PrevStart string `json:"prevStart"`
	PrevEnd   string `json:"prevEnd"`
}

const dataEnd = "2026-12-03"
const demoNow = "2026-12-04T00:40:00+08:00"

func round(value float64, digits int) float64 {
	power := math.Pow(10, float64(digits))
	return math.Round(value*power) / power
}

func aggregateMetrics(metrics []Metric) Aggregate {
	var result Aggregate
	for _, metric := range metrics {
		result.Impressions += metric.Impressions
		result.Clicks += metric.Clicks
		result.Spend += metric.Spend
		result.Installs += metric.Installs
		result.Conversions += metric.Conversions
		result.PlatformConversions += metric.PlatformConversions
		result.Revenue += metric.Revenue
		result.VideoViews += metric.VideoViews
		result.RetentionD1 += metric.RetentionD1
	}
	result.Spend = round(result.Spend, 2)
	result.Revenue = round(result.Revenue, 2)
	if result.Impressions > 0 {
		result.CTR = round(float64(result.Clicks)/float64(result.Impressions)*100, 2)
		result.CPM = round(result.Spend/float64(result.Impressions)*1000, 2)
	}
	if result.Clicks > 0 {
		result.CVR = round(float64(result.Installs)/float64(result.Clicks)*100, 2)
	}
	if result.Installs > 0 {
		result.CPA = round(result.Spend/float64(result.Installs), 2)
	}
	if result.Spend > 0 {
		result.ROAS = round(result.Revenue/result.Spend, 2)
	}
	return result
}

func dateOffset(offset int) string {
	end, _ := time.Parse("2006-01-02", dataEnd)
	return end.AddDate(0, 0, offset).Format("2006-01-02")
}

func dateBounds(days int) DateRange {
	if days != 7 && days != 14 && days != 30 {
		days = 7
	}
	return DateRange{
		Days:      days,
		Start:     dateOffset(-(days - 1)),
		End:       dataEnd,
		PrevStart: dateOffset(-(2*days - 1)),
		PrevEnd:   dateOffset(-days),
	}
}

func within(date, start, end string) bool {
	return date >= start && date <= end
}

func filterMetrics(state *State, start, end, platformID, creativeID string) []Metric {
	items := make([]Metric, 0, len(state.Metrics))
	for _, metric := range state.Metrics {
		if !within(metric.Date, start, end) {
			continue
		}
		if platformID != "" && platformID != "all" && metric.PlatformID != platformID {
			continue
		}
		if creativeID != "" && metric.CreativeID != creativeID {
			continue
		}
		items = append(items, metric)
	}
	return items
}

func delta(current, previous float64) *float64 {
	if previous == 0 {
		return nil
	}
	value := round((current/previous-1)*100, 2)
	return &value
}

func deltaValue(current, previous float64) float64 {
	if previous == 0 {
		return 0
	}
	return round((current/previous-1)*100, 2)
}

func pctText(value float64) string {
	sign := ""
	if value >= 0 {
		sign = "+"
	}
	return fmt.Sprintf("%s%.1f%%", sign, value)
}

func pctPlain(value float64) string {
	return fmt.Sprintf("%.1f%%", value)
}

func moneyText(value float64) string {
	return "$" + humanFloat(value, 2)
}

func humanFloat(value float64, decimals int) string {
	return strconv.FormatFloat(value, 'f', decimals, 64)
}

func humanInt(value int) string {
	text := strconv.Itoa(value)
	negative := strings.HasPrefix(text, "-")
	if negative {
		text = text[1:]
	}
	var parts []string
	for len(text) > 3 {
		parts = append([]string{text[len(text)-3:]}, parts...)
		text = text[:len(text)-3]
	}
	parts = append([]string{text}, parts...)
	result := strings.Join(parts, ",")
	if negative {
		return "-" + result
	}
	return result
}

func findPlatform(state *State, id string) *Platform {
	for i := range state.Platforms {
		if state.Platforms[i].ID == id {
			return &state.Platforms[i]
		}
	}
	return nil
}

func findConnection(state *State, id string) *Connection {
	for i := range state.Connections {
		if state.Connections[i].ID == id || state.Connections[i].PlatformID == id {
			return &state.Connections[i]
		}
	}
	return nil
}

func findAccount(state *State, id string) *Account {
	for i := range state.Accounts {
		if state.Accounts[i].ID == id {
			return &state.Accounts[i]
		}
	}
	return nil
}

func findCreative(state *State, id string) *Creative {
	for i := range state.Creatives {
		if state.Creatives[i].ID == id {
			return &state.Creatives[i]
		}
	}
	return nil
}

func findAnomaly(state *State, id string) *Anomaly {
	for i := range state.Anomalies {
		if state.Anomalies[i].ID == id {
			return &state.Anomalies[i]
		}
	}
	return nil
}

func findBatch(state *State, id string) *Batch {
	for i := range state.Batches {
		if state.Batches[i].ID == id {
			return &state.Batches[i]
		}
	}
	return nil
}

type Health struct {
	Tone   string `json:"tone"`
	Label  string `json:"label"`
	Reason string `json:"reason"`
}

func connectionHealth(conn *Connection) Health {
	if conn == nil {
		return Health{Tone: "idle", Label: "未接入", Reason: "尚未创建连接"}
	}
	if conn.Status == "disconnected" {
		return Health{Tone: "danger", Label: "待授权", Reason: "凭证不完整，无法拉取或推送"}
	}
	if conn.LastSyncStatus == "failed" {
		return Health{Tone: "warn", Label: "同步异常", Reason: "最近一次报表同步失败"}
	}
	if conn.TokenExpiresAt != "" {
		expires, err := time.Parse(time.RFC3339, conn.TokenExpiresAt)
		now, _ := time.Parse(time.RFC3339, demoNow)
		if err == nil {
			days := expires.Sub(now).Hours() / 24
			if days < 3 {
				return Health{Tone: "warn", Label: "凭证将过期", Reason: fmt.Sprintf("%d 天后过期", int(days))}
			}
		}
	}
	return Health{Tone: "ok", Label: "运行正常", Reason: "授权有效，同步正常"}
}

func maskConfig(config map[string]string) map[string]string {
	out := map[string]string{}
	for key, value := range config {
		if value == "" {
			out[key] = ""
			continue
		}
		if len(value) <= 6 {
			out[key] = "••••"
			continue
		}
		out[key] = value[:4] + "••••" + value[len(value)-4:]
	}
	return out
}

func sortedMetricsByDate(metrics []Metric) []Metric {
	items := append([]Metric(nil), metrics...)
	sort.Slice(items, func(i, j int) bool { return items[i].Date < items[j].Date })
	return items
}

func sumByDate(metrics []Metric) map[string][]Metric {
	result := map[string][]Metric{}
	for _, metric := range metrics {
		result[metric.Date] = append(result[metric.Date], metric)
	}
	return result
}

func aggByDate(metrics []Metric) map[string]Aggregate {
	result := map[string]Aggregate{}
	for date, items := range sumByDate(metrics) {
		result[date] = aggregateMetrics(items)
	}
	return result
}

func creativePlatforms(state *State, creativeID, start, end string) []map[string]any {
	seen := map[string]bool{}
	items := []map[string]any{}
	for _, metric := range state.Metrics {
		if metric.CreativeID != creativeID || !within(metric.Date, start, end) {
			continue
		}
		key := metric.PlatformID
		if seen[key] {
			continue
		}
		seen[key] = true
		if platform := findPlatform(state, key); platform != nil {
			items = append(items, map[string]any{
				"id":       platform.ID,
				"name":     platform.Name,
				"short":    platform.Short,
				"monogram": platform.Monogram,
				"region":   platform.Region,
			})
		}
	}
	return items
}

func sortPlatformRows(rows []map[string]any) {
	sort.Slice(rows, func(i, j int) bool {
		return rows[i]["spend"].(float64) > rows[j]["spend"].(float64)
	})
}
