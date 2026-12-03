package main

import (
	"encoding/base64"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
	"time"
)

func (a *App) ListCreatives(days int, query, platform, creativeType, status, sortBy string) map[string]any {
	var result map[string]any
	a.store.Read(func(state *State) {
		r := dateBounds(days)
		metrics := filterMetrics(state, r.Start, r.End, platform, "")
		metricBuckets := map[string][]Metric{}
		for _, metric := range metrics {
			metricBuckets[metric.CreativeID] = append(metricBuckets[metric.CreativeID], metric)
		}
		platformSets := map[string]map[string]map[string]any{}
		for _, metric := range metrics {
			if platformSets[metric.CreativeID] == nil {
				platformSets[metric.CreativeID] = map[string]map[string]any{}
			}
			if _, ok := platformSets[metric.CreativeID][metric.PlatformID]; ok {
				continue
			}
			if platform := findPlatform(state, metric.PlatformID); platform != nil {
				platformSets[metric.CreativeID][metric.PlatformID] = map[string]any{
					"id":       platform.ID,
					"name":     platform.Name,
					"short":    platform.Short,
					"monogram": platform.Monogram,
					"region":   platform.Region,
				}
			}
		}

		keyword := strings.ToLower(strings.TrimSpace(query))
		items := []map[string]any{}
		for _, creative := range state.Creatives {
			if creativeType != "" && creativeType != "all" && creative.Type != creativeType {
				continue
			}
			if status != "" && status != "all" && creative.Status != status {
				continue
			}
			plats := []map[string]any{}
			for _, item := range platformSets[creative.ID] {
				plats = append(plats, item)
			}
			if platform != "" && platform != "all" {
				found := false
				for _, item := range plats {
					if item["id"] == platform {
						found = true
					}
				}
				if !found {
					continue
				}
			}
			if keyword != "" {
				haystack := strings.ToLower(creative.ID + " " + creative.Name + " " + creative.Copy + " " + creative.Status + " " + strings.Join(creative.Tags, " "))
				if !strings.Contains(haystack, keyword) {
					continue
				}
			}
			agg := aggregateMetrics(metricBuckets[creative.ID])
			items = append(items, map[string]any{
				"id":        creative.ID,
				"name":      creative.Name,
				"type":      creative.Type,
				"format":    creative.Format,
				"duration":  creative.Duration,
				"image":     creative.Image,
				"copy":      creative.Copy,
				"cta":       creative.CTA,
				"status":    creative.Status,
				"tags":      creative.Tags,
				"owner":     creative.Owner,
				"createdAt": creative.CreatedAt,
				"size":      creative.Size,
				"landing":   creative.Landing,
				"metrics":   agg,
				"platforms": plats,
			})
		}

		sort.Slice(items, func(i, j int) bool {
			mi := items[i]["metrics"].(Aggregate)
			mj := items[j]["metrics"].(Aggregate)
			switch sortBy {
			case "newest":
				return items[i]["createdAt"].(string) > items[j]["createdAt"].(string)
			case "cpa":
				if mi.CPA == 0 {
					return false
				}
				if mj.CPA == 0 {
					return true
				}
				return mi.CPA < mj.CPA
			case "roas":
				return mi.ROAS > mj.ROAS
			case "installs":
				return mi.Installs > mj.Installs
			default:
				return mi.Spend > mj.Spend
			}
		})

		total, active, pending := len(state.Creatives), 0, 0
		for _, creative := range state.Creatives {
			if creative.Status == "在投" {
				active++
			}
			if creative.Status == "待推送" || creative.Status == "审核中" {
				pending++
			}
		}
		result = map[string]any{
			"total":   total,
			"active":  active,
			"pending": pending,
			"range":   r,
			"items":   items,
		}
	})
	return result
}

func (a *App) GetCreative(id string) map[string]any {
	var result map[string]any
	a.store.Read(func(state *State) {
		creative := findCreative(state, id)
		if creative == nil {
			return
		}
		dailyMetrics := filterMetrics(state, dateOffset(-29), dataEnd, "", id)
		byDate := aggByDate(dailyMetrics)
		daily := []map[string]any{}
		for i := 0; i < 30; i++ {
			date := dateOffset(-29 + i)
			agg := byDate[date]
			daily = append(daily, map[string]any{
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
		totals := aggregateMetrics(filterMetrics(state, dateOffset(-29), dataEnd, "", id))
		last7 := aggregateMetrics(filterMetrics(state, dateOffset(-6), dataEnd, "", id))
		prev7 := aggregateMetrics(filterMetrics(state, dateOffset(-13), dateOffset(-7), "", id))

		platformMetrics := filterMetrics(state, dateOffset(-29), dataEnd, "", id)
		buckets := map[string][]Metric{}
		for _, metric := range platformMetrics {
			buckets[metric.PlatformID] = append(buckets[metric.PlatformID], metric)
		}
		platforms := []map[string]any{}
		for platformID, metrics := range buckets {
			platform := findPlatform(state, platformID)
			if platform == nil {
				continue
			}
			agg := aggregateMetrics(metrics)
			accountName := ""
			bestSpend := -1.0
			for _, metric := range metrics {
				if account := findAccount(state, metric.AccountID); account != nil {
					if metric.Spend > bestSpend {
						bestSpend = metric.Spend
						accountName = account.Name
					}
				}
			}
			platforms = append(platforms, map[string]any{
				"id":          platform.ID,
				"name":        platform.Name,
				"short":       platform.Short,
				"region":      platform.Region,
				"monogram":    platform.Monogram,
				"account":     accountName,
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
		sort.Slice(platforms, func(i, j int) bool {
			return platforms[i]["spend"].(float64) > platforms[j]["spend"].(float64)
		})

		deliveries := []map[string]any{}
		for _, delivery := range state.Deliveries {
			if delivery.CreativeID != id {
				continue
			}
			platform := findPlatform(state, delivery.PlatformID)
			account := findAccount(state, delivery.AccountID)
			item := map[string]any{
				"id":         delivery.ID,
				"batchId":    delivery.BatchID,
				"status":     delivery.Status,
				"externalId": delivery.ExternalID,
				"error":      delivery.Error,
				"campaign":   delivery.Campaign,
				"createdAt":  delivery.CreatedAt,
				"platform":   "",
				"account":    "",
			}
			if platform != nil {
				item["platform"] = platform.Name
			}
			if account != nil {
				item["account"] = account.Name
			}
			deliveries = append(deliveries, item)
		}
		sort.Slice(deliveries, func(i, j int) bool {
			return deliveries[i]["createdAt"].(string) > deliveries[j]["createdAt"].(string)
		})
		if len(deliveries) > 8 {
			deliveries = deliveries[:8]
		}

		var anomaly any
		for i := range state.Anomalies {
			if state.Anomalies[i].CreativeID == id && state.Anomalies[i].Status != "已解决" {
				anomaly = map[string]any{
					"id":       state.Anomalies[i].ID,
					"severity": state.Anomalies[i].Severity,
					"type":     state.Anomalies[i].Type,
					"title":    state.Anomalies[i].Title,
					"status":   state.Anomalies[i].Status,
				}
				break
			}
		}

		result = map[string]any{
			"id":        creative.ID,
			"name":      creative.Name,
			"type":      creative.Type,
			"format":    creative.Format,
			"duration":  creative.Duration,
			"image":     creative.Image,
			"copy":      creative.Copy,
			"cta":       creative.CTA,
			"status":    creative.Status,
			"tags":      creative.Tags,
			"owner":     creative.Owner,
			"createdAt": creative.CreatedAt,
			"size":      creative.Size,
			"landing":   creative.Landing,
			"totals":    totals,
			"last7":     last7,
			"prev7":     prev7,
			"deltas": map[string]any{
				"ctr":      delta(last7.CTR, prev7.CTR),
				"cpa":      delta(last7.CPA, prev7.CPA),
				"spend":    delta(last7.Spend, prev7.Spend),
				"installs": delta(float64(last7.Installs), float64(prev7.Installs)),
			},
			"daily":      daily,
			"platforms":  platforms,
			"deliveries": deliveries,
			"anomaly":    anomaly,
		}
	})
	return result
}

func (a *App) CreateCreative(payload map[string]any) (map[string]any, error) {
	name := strings.TrimSpace(toString(payload["name"]))
	if name == "" {
		return nil, errors.New("素材名称不能为空")
	}
	creativeType := "视频"
	if toString(payload["type"]) == "图片" {
		creativeType = "图片"
	}
	format := toStringDefault(payload["format"], "9:16")
	duration := 15
	if creativeType == "图片" {
		duration = 0
	} else if raw, ok := payload["duration"]; ok {
		if parsed, err := strconv.Atoi(fmt.Sprintf("%v", raw)); err == nil && parsed > 0 {
			duration = parsed
		}
	}
	tags := []string{}
	if raw, ok := payload["tags"].([]any); ok {
		for _, item := range raw {
			if text := strings.TrimSpace(fmt.Sprintf("%v", item)); text != "" && len(tags) < 6 {
				tags = append(tags, text)
			}
		}
	}

	id := ""
	for _, creative := range currentCreatives(a.store) {
		number, _ := strconv.Atoi(strings.TrimPrefix(creative.ID, "CR-"))
		current, _ := strconv.Atoi(strings.TrimPrefix(id, "CR-"))
		if number > current {
			id = creative.ID
		}
	}
	nextNumber := 2401
	if id != "" {
		parsed, _ := strconv.Atoi(strings.TrimPrefix(id, "CR-"))
		nextNumber = parsed + 1
	}
	creativeID := fmt.Sprintf("CR-%d", nextNumber)

	image := "/assets/p1043.jpg"
	if dataURL := toString(payload["imageData"]); strings.HasPrefix(dataURL, "data:image/") {
		parts := strings.SplitN(dataURL, ",", 2)
		if len(parts) != 2 {
			return nil, errors.New("图片格式无法识别")
		}
		header := strings.TrimPrefix(parts[0], "data:image/")
		rawExt := strings.SplitN(header, ";", 2)[0]
		allowed := map[string]string{"jpeg": "jpg", "png": "png", "webp": "webp", "gif": "gif"}
		ext, ok := allowed[rawExt]
		if !ok {
			return nil, errors.New("仅支持 JPG / PNG / WebP / GIF 封面")
		}
		buffer, err := base64.StdEncoding.DecodeString(parts[1])
		if err != nil {
			return nil, errors.New("图片解码失败")
		}
		if len(buffer) > 8*1024*1024 {
			return nil, errors.New("图片不能超过 8MB")
		}
		fileName := fmt.Sprintf("%s-%d.%s", creativeID, time.Now().UnixNano(), ext)
		if err := os.WriteFile(filepath.Join(a.uploadDir, fileName), buffer, 0o644); err != nil {
			return nil, err
		}
		image = "/uploads/" + fileName
	}

	var durationPtr *int
	if creativeType == "视频" {
		durationPtr = &duration
	}

	creative := Creative{
		ID:        creativeID,
		Name:      name,
		Type:      creativeType,
		Format:    format,
		Duration:  durationPtr,
		Image:     image,
		Copy:      toStringDefault(payload["copy"], "新素材待补充投放文案"),
		CTA:       toStringDefault(payload["cta"], "立即下载"),
		Status:    "待推送",
		Tags:      tags,
		Owner:     "李策划",
		CreatedAt: "2026-12-04",
		Size:      toStringDefault(payload["size"], "0 MB"),
		Landing:   toString(payload["landing"]),
	}
	if err := a.store.Write(func(state *State) error {
		state.Creatives = append(state.Creatives, creative)
		return nil
	}); err != nil {
		return nil, err
	}
	return a.GetCreative(creativeID), nil
}

func currentCreatives(store *Store) []Creative {
	var items []Creative
	store.Read(func(state *State) {
		items = append(items, state.Creatives...)
	})
	return items
}

func (a *App) UpdateCreativeStatus(id, status string) (map[string]any, error) {
	allowed := map[string]bool{"在投": true, "测试中": true, "待推送": true, "已暂停": true, "审核中": true}
	if !allowed[status] {
		return nil, errors.New("非法状态")
	}
	err := a.store.Write(func(state *State) error {
		for i := range state.Creatives {
			if state.Creatives[i].ID == id {
				state.Creatives[i].Status = status
				return nil
			}
		}
		return errors.New("素材不存在")
	})
	if err != nil {
		return nil, err
	}
	return a.GetCreative(id), nil
}

func toString(value any) string {
	if value == nil {
		return ""
	}
	return fmt.Sprintf("%v", value)
}

func toStringDefault(value any, fallback string) string {
	text := strings.TrimSpace(toString(value))
	if text == "" {
		return fallback
	}
	return text
}
