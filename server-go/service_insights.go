package main

import (
	"fmt"
	"sort"
)

type FormatRow struct {
	Key       string `json:"key"`
	Type      string `json:"type"`
	Format    string `json:"format"`
	Creatives int    `json:"creatives"`
	Aggregate
	Share float64 `json:"share"`
}

type RegionRow struct {
	Region string `json:"region"`
	Aggregate
	Share float64 `json:"share"`
}

type CreativeTotal struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Image  string `json:"image"`
	Type   string `json:"type"`
	Format string `json:"format"`
	Aggregate
	Share float64 `json:"share"`
}

type FatigueRow struct {
	ID       string  `json:"id"`
	Name     string  `json:"name"`
	Image    string  `json:"image"`
	Type     string  `json:"type"`
	CTRDelta float64 `json:"ctrDelta"`
	CPADelta float64 `json:"cpaDelta"`
	Spend    float64 `json:"spend"`
	Installs int     `json:"installs"`
	CTR      float64 `json:"ctr"`
	CPA      float64 `json:"cpa"`
	ROAS     float64 `json:"roas"`
}

func (a *App) Insights(days int) map[string]any {
	var result map[string]any
	a.store.Read(func(state *State) {
		r := dateBounds(days)
		currentMetrics := filterMetrics(state, r.Start, r.End, "", "")
		previousMetrics := filterMetrics(state, r.PrevStart, r.PrevEnd, "", "")
		current := aggregateMetrics(currentMetrics)
		previous := aggregateMetrics(previousMetrics)

		formatKeys := []string{}
		formatGroups := map[string][]Metric{}
		for _, metric := range currentMetrics {
			creative := findCreative(state, metric.CreativeID)
			if creative == nil {
				continue
			}
			key := creative.Type + "|" + creative.Format
			if _, ok := formatGroups[key]; !ok {
				formatKeys = append(formatKeys, key)
			}
			formatGroups[key] = append(formatGroups[key], metric)
		}
		formats := []FormatRow{}
		for _, key := range formatKeys {
			parts := splitKey(key)
			agg := aggregateMetrics(formatGroups[key])
			creatives := map[string]bool{}
			for _, metric := range formatGroups[key] {
				creatives[metric.CreativeID] = true
			}
			share := 0.0
			if current.Spend > 0 {
				share = round(agg.Spend/current.Spend*100, 1)
			}
			formats = append(formats, FormatRow{
				Key: key, Type: parts[0], Format: parts[1], Creatives: len(creatives),
				Aggregate: agg, Share: share,
			})
		}
		sort.Slice(formats, func(i, j int) bool { return formats[i].Spend > formats[j].Spend })

		regionGroups := map[string][]Metric{}
		for _, metric := range currentMetrics {
			platform := findPlatform(state, metric.PlatformID)
			if platform == nil {
				continue
			}
			regionGroups[platform.Region] = append(regionGroups[platform.Region], metric)
		}
		regions := []RegionRow{}
		for region, metrics := range regionGroups {
			agg := aggregateMetrics(metrics)
			share := 0.0
			if current.Spend > 0 {
				share = round(agg.Spend/current.Spend*100, 1)
			}
			regions = append(regions, RegionRow{Region: region, Aggregate: agg, Share: share})
		}
		sort.Slice(regions, func(i, j int) bool { return regions[i].Spend > regions[j].Spend })

		creativeGroups := map[string][]Metric{}
		for _, metric := range currentMetrics {
			creativeGroups[metric.CreativeID] = append(creativeGroups[metric.CreativeID], metric)
		}
		creativeTotals := []CreativeTotal{}
		for id, metrics := range creativeGroups {
			creative := findCreative(state, id)
			if creative == nil {
				continue
			}
			agg := aggregateMetrics(metrics)
			share := 0.0
			if current.Spend > 0 {
				share = round(agg.Spend/current.Spend*100, 1)
			}
			creativeTotals = append(creativeTotals, CreativeTotal{
				ID: creative.ID, Name: creative.Name, Image: creative.Image,
				Type: creative.Type, Format: creative.Format, Aggregate: agg, Share: share,
			})
		}
		sort.Slice(creativeTotals, func(i, j int) bool { return creativeTotals[i].Spend > creativeTotals[j].Spend })

		recentGroups := map[string][]Metric{}
		for _, metric := range filterMetrics(state, dateOffset(-6), dataEnd, "", "") {
			recentGroups[metric.CreativeID] = append(recentGroups[metric.CreativeID], metric)
		}
		priorGroups := map[string][]Metric{}
		for _, metric := range filterMetrics(state, dateOffset(-13), dateOffset(-7), "", "") {
			priorGroups[metric.CreativeID] = append(priorGroups[metric.CreativeID], metric)
		}
		fatigue := []FatigueRow{}
		for id, metrics := range recentGroups {
			before := aggregateMetrics(priorGroups[id])
			now := aggregateMetrics(metrics)
			if before.CTR == 0 {
				continue
			}
			creative := findCreative(state, id)
			if creative == nil {
				continue
			}
			fatigue = append(fatigue, FatigueRow{
				ID: creative.ID, Name: creative.Name, Image: creative.Image, Type: creative.Type,
				CTRDelta: deltaValue(now.CTR, before.CTR), CPADelta: deltaValue(now.CPA, before.CPA),
				Spend: now.Spend, Installs: now.Installs, CTR: now.CTR, CPA: now.CPA, ROAS: now.ROAS,
			})
		}
		sort.Slice(fatigue, func(i, j int) bool { return fatigue[i].CTRDelta < fatigue[j].CTRDelta })

		var vertical, horizontal *FormatRow
		for i := range formats {
			if formats[i].Type == "视频" && formats[i].Format == "9:16" {
				vertical = &formats[i]
			}
			if formats[i].Type == "视频" && formats[i].Format == "16:9" {
				horizontal = &formats[i]
			}
		}
		verticalCpa, horizontalCpa := 0.0, 0.0
		verticalShare := 0.0
		verticalInstalls := 0
		if vertical != nil {
			verticalCpa, verticalShare, verticalInstalls = vertical.CPA, vertical.Share, vertical.Installs
		}
		if horizontal != nil {
			horizontalCpa = horizontal.CPA
		}
		verticalDelta := 0.0
		if horizontalCpa > 0 && verticalCpa > 0 {
			verticalDelta = round((verticalCpa/horizontalCpa-1)*100, 1)
		}

		domestic, overseas := RegionRow{}, RegionRow{}
		for _, region := range regions {
			if region.Region == "国内" {
				domestic = region
			}
			if region.Region == "海外" {
				overseas = region
			}
		}

		top3Share := 0.0
		top3Names := []string{}
		for i := 0; i < len(creativeTotals) && i < 3; i++ {
			top3Share += creativeTotals[i].Share
			top3Names = append(top3Names, creativeTotals[i].Name)
		}

		var highlight *CreativeTotal
		for i := range creativeTotals {
			if creativeTotals[i].ROAS > 1.6 && creativeTotals[i].Share < 12 && creativeTotals[i].Spend > 1000 {
				highlight = &creativeTotals[i]
				break
			}
		}

		tiktokMetrics := filterMetrics(state, r.Start, r.End, "tiktok", "")
		tiktok := aggregateMetrics(tiktokMetrics)
		gap := 0.0
		if tiktok.Conversions > 0 {
			gap = round((float64(tiktok.PlatformConversions)/float64(tiktok.Conversions)-1)*100, 1)
		}

		var tired *FatigueRow
		if len(fatigue) > 0 {
			tired = &fatigue[0]
		}

		fatigueTitle := "暂无显著疲劳素材"
		fatigueBody := "所有在投素材的 CTR 波动均在阈值内。"
		fatigueMetric := "—"
		fatigueImpact := "—"
		if tired != nil {
			fatigueTitle = fmt.Sprintf("%s进入疲劳期，CTR %s", tired.Name, pctText(tired.CTRDelta))
			fatigueBody = fmt.Sprintf("近 7 天 CTR %.2f%%，较前 7 天 %s；CPA %s。按当前消耗，每周约有 $%s 花在效率下滑的流量上。", tired.CTR, pctText(tired.CTRDelta), pctText(tired.CPADelta), humanInt(int(tired.Spend*0.25)))
			fatigueMetric = pctText(tired.CTRDelta)
			fatigueImpact = fmt.Sprintf("预计每周可避免 $%s 低效消耗", humanInt(int(tired.Spend*0.25)))
		}

		highlightTitle := "暂无明显低预算高潜素材"
		highlightBody := "当前高 ROAS 素材的预算占比已经接近上限。"
		highlightMetric := "—"
		highlightImpact := "—"
		highlightHref := "/creatives"
		if highlight != nil {
			highlightTitle = fmt.Sprintf("%s的预算被低估", highlight.Name)
			highlightBody = fmt.Sprintf("ROAS %.2f，但只拿到 %.1f%% 消耗；CPA $%.2f，低于全局均值。素材已连续 5 天正增长，具备放量条件。", highlight.ROAS, highlight.Share, highlight.CPA)
			highlightMetric = fmt.Sprintf("%.2f", highlight.ROAS)
			highlightImpact = "预算 +30% 后预计安装 +18%，CPA 仍低于目标线"
			highlightHref = "/creatives?q=" + highlight.ID
		}

		verticalShareInstalls := 0.0
		if current.Installs > 0 {
			verticalShareInstalls = round(float64(verticalInstalls)/float64(current.Installs)*100, 0)
		}

		cards := []map[string]any{
			{
				"id": "vertical", "tone": "opportunity", "category": "版式效率",
				"title":       "竖版视频比横版视频便宜四分之一",
				"body":        fmt.Sprintf("9:16 视频 CPA $%.2f，比 16:9 视频%s %.1f%%，贡献 %.1f%% 消耗与 %.0f%% 安装。例外是 4:5 静帧手柄素材，CPA 仅 $10.98。", verticalCpa, ternary(verticalDelta <= 0, "低", "高"), abs(verticalDelta), verticalShare, verticalShareInstalls),
				"metricLabel": "9:16 CPA", "metricValue": fmt.Sprintf("$%.2f", verticalCpa),
				"impact":     fmt.Sprintf("若把 10%% 横版预算转投竖版，按当前效率每周约多 %d 个安装", int(float64(current.Spend)*0.1*(horizontalCpa-verticalCpa)/maxFloat(horizontalCpa, 1)/float64(r.Days)*7)),
				"confidence": "高",
				"action":     map[string]any{"label": "查看竖版素材", "href": "/creatives?format=9:16"},
			},
			{
				"id": "region", "tone": "neutral", "category": "市场结构",
				"title":       "国内买量更便宜，海外更会赚钱",
				"body":        fmt.Sprintf("国内 CPA $%.2f / ROAS %.2f；海外 CPA $%.2f / ROAS %.2f。海外每安装成本高 %.0f%%，但回收更好，适合放量。", domestic.CPA, domestic.ROAS, overseas.CPA, overseas.ROAS, (overseas.CPA/maxFloat(domestic.CPA, 1)-1)*100),
				"metricLabel": "海外 ROAS", "metricValue": fmt.Sprintf("%.2f", overseas.ROAS),
				"impact": "建议国内守 CPA、海外放 ROAS，不要用同一套出价策略", "confidence": "中",
				"action": map[string]any{"label": "对比平台", "href": "/connectors"},
			},
			{
				"id": "concentration", "tone": "risk", "category": "预算结构",
				"title":       "预算集中度偏高，前 3 个素材接近一半消耗",
				"body":        fmt.Sprintf("%s 合计占 %.1f%% 消耗；其中 %s 单素材占 %.1f%%。一旦疲劳，账户 CPA 会立刻抬升。", joinNames(top3Names), top3Share, firstName(creativeTotals), firstShare(creativeTotals)),
				"metricLabel": "Top 3 占比", "metricValue": fmt.Sprintf("%.1f%%", top3Share),
				"impact": "建议把 Top 1 的 10% 预算分给 CR-2409 / CR-2411 做抗疲劳测试", "confidence": "高",
				"action": map[string]any{"label": "查看素材库", "href": "/creatives"},
			},
			{
				"id": "fatigue", "tone": "risk", "category": "素材疲劳",
				"title":       fatigueTitle,
				"body":        fatigueBody,
				"metricLabel": "CTR 变化", "metricValue": fatigueMetric,
				"impact":     fatigueImpact,
				"confidence": "高",
				"action":     map[string]any{"label": "拆解该素材", "href": "/diagnostics?anomaly=AN-001"},
			},
			{
				"id": "underinvested", "tone": "opportunity", "category": "预算机会",
				"title":       highlightTitle,
				"body":        highlightBody,
				"metricLabel": "ROAS", "metricValue": highlightMetric,
				"impact":     highlightImpact,
				"confidence": "中",
				"action":     map[string]any{"label": "查看素材", "href": highlightHref},
			},
			{
				"id": "attribution", "tone": "neutral", "category": "数据口径",
				"title":       fmt.Sprintf("TikTok 平台转化比 MMP 高 %.0f%%", abs(gap)),
				"body":        fmt.Sprintf("同一批素材在 TikTok 回传 %s 次转化，MMP 记 %s 次。差异来自 7 天点击 + 1 天浏览归因窗口，素材排序时应使用平台口径，结算使用 MMP 口径。", humanInt(tiktok.PlatformConversions), humanInt(tiktok.Conversions)),
				"metricLabel": "归因差异", "metricValue": pctText(gap),
				"impact": "若不区分口径，TikTok 的 CPA 会被低估约 15%", "confidence": "高",
				"action": map[string]any{"label": "查看数据质量", "href": "/diagnostics"},
			},
		}

		result = map[string]any{
			"range":       r,
			"generatedAt": demoNow,
			"summary": map[string]any{
				"spend":         current.Spend,
				"installs":      current.Installs,
				"cpa":           current.CPA,
				"roas":          current.ROAS,
				"spendDelta":    delta(current.Spend, previous.Spend),
				"installsDelta": delta(float64(current.Installs), float64(previous.Installs)),
				"cpaDelta":      delta(current.CPA, previous.CPA),
				"roasDelta":     delta(current.ROAS, previous.ROAS),
				"verticalShare": verticalShare,
			},
			"cards":     cards,
			"formats":   formats,
			"regions":   regions,
			"creatives": creativeTotals,
			"fatigue":   fatigue,
		}
	})
	return result
}

func splitKey(key string) [2]string {
	for i := 0; i < len(key); i++ {
		if key[i] == '|' {
			return [2]string{key[:i], key[i+1:]}
		}
	}
	return [2]string{key, ""}
}

func ternary[T any](condition bool, whenTrue, whenFalse T) T {
	if condition {
		return whenTrue
	}
	return whenFalse
}

func abs(value float64) float64 {
	if value < 0 {
		return -value
	}
	return value
}

func maxFloat(a, b float64) float64 {
	if a > b {
		return a
	}
	return b
}

func joinNames(items []string) string {
	result := ""
	for index, item := range items {
		if index > 0 {
			result += "、"
		}
		result += item
	}
	return result
}

func firstName(items []CreativeTotal) string {
	if len(items) == 0 {
		return ""
	}
	return items[0].Name
}

func firstShare(items []CreativeTotal) float64 {
	if len(items) == 0 {
		return 0
	}
	return items[0].Share
}
