package main

import (
	"errors"
	"fmt"
	"sort"
	"strings"
	"time"
)

func batchStatus(statuses []string) string {
	if len(statuses) == 0 {
		return "推送中"
	}
	pending, success, failed := 0, 0, 0
	for _, status := range statuses {
		switch status {
		case "排队", "推送中":
			pending++
		case "成功":
			success++
		case "失败":
			failed++
		}
	}
	if pending > 0 {
		return "推送中"
	}
	if success == len(statuses) {
		return "全部成功"
	}
	if failed == len(statuses) {
		return "失败"
	}
	return "部分失败"
}

func (a *App) deliveryView(state *State, delivery Delivery) map[string]any {
	creative := findCreative(state, delivery.CreativeID)
	platform := findPlatform(state, delivery.PlatformID)
	account := findAccount(state, delivery.AccountID)
	view := map[string]any{
		"id":         delivery.ID,
		"batchId":    delivery.BatchID,
		"status":     delivery.Status,
		"externalId": delivery.ExternalID,
		"error":      delivery.Error,
		"campaign":   delivery.Campaign,
		"objective":  delivery.Objective,
		"createdAt":  delivery.CreatedAt,
		"updatedAt":  delivery.UpdatedAt,
		"creativeId": delivery.CreativeID,
		"platformId": delivery.PlatformID,
		"accountId":  delivery.AccountID,
	}
	if creative != nil {
		view["creativeName"] = creative.Name
		view["creativeImage"] = creative.Image
		view["creativeType"] = creative.Type
	}
	if platform != nil {
		view["platformName"] = platform.Name
		view["platformShort"] = platform.Short
		view["monogram"] = platform.Monogram
	}
	if account != nil {
		view["accountName"] = account.Name
	}
	return view
}

func (a *App) batchView(state *State, batch Batch) map[string]any {
	deliveries := []Delivery{}
	for _, delivery := range state.Deliveries {
		if delivery.BatchID == batch.ID {
			deliveries = append(deliveries, delivery)
		}
	}
	sort.Slice(deliveries, func(i, j int) bool { return deliveries[i].ID < deliveries[j].ID })
	views := make([]map[string]any, 0, len(deliveries))
	success, failed, pending := 0, 0, 0
	for _, delivery := range deliveries {
		switch delivery.Status {
		case "成功":
			success++
		case "失败":
			failed++
		default:
			pending++
		}
		views = append(views, a.deliveryView(state, delivery))
	}
	return map[string]any{
		"id":            batch.ID,
		"campaign":      batch.Campaign,
		"objective":     batch.Objective,
		"creativeCount": batch.CreativeCount,
		"platformCount": batch.PlatformCount,
		"status":        batch.Status,
		"createdAt":     batch.CreatedAt,
		"operator":      batch.Operator,
		"accountIds":    batch.AccountIDs,
		"landing":       batch.Landing,
		"counts": map[string]any{
			"total":   len(deliveries),
			"success": success,
			"failed":  failed,
			"pending": pending,
		},
		"deliveries": views,
	}
}

func (a *App) ListDeliveries() map[string]any {
	var result map[string]any
	a.store.Read(func(state *State) {
		batches := append([]Batch(nil), state.Batches...)
		sort.Slice(batches, func(i, j int) bool { return batches[i].CreatedAt > batches[j].CreatedAt })
		items := make([]map[string]any, 0, len(batches))
		for _, batch := range batches {
			items = append(items, a.batchView(state, batch))
		}
		recentStart := "2026-11-28"
		recent, success, failed, pending := 0, 0, 0, 0
		for _, delivery := range state.Deliveries {
			if delivery.CreatedAt < recentStart {
				continue
			}
			recent++
			switch delivery.Status {
			case "成功":
				success++
			case "失败":
				failed++
			default:
				pending++
			}
		}
		rate := 0.0
		if recent > 0 {
			rate = round(float64(success)/float64(recent)*100, 1)
		}
		result = map[string]any{
			"summary": map[string]any{
				"batches":     len(batches),
				"deliveries":  recent,
				"success":     success,
				"failed":      failed,
				"pending":     pending,
				"successRate": rate,
			},
			"items": items,
		}
	})
	return result
}

func (a *App) GetBatch(id string) map[string]any {
	var result map[string]any
	a.store.Read(func(state *State) {
		if batch := findBatch(state, id); batch != nil {
			result = a.batchView(state, *batch)
		}
	})
	return result
}

func stringList(value any) []string {
	result := []string{}
	switch raw := value.(type) {
	case []any:
		for _, item := range raw {
			if text := strings.TrimSpace(fmt.Sprintf("%v", item)); text != "" {
				result = append(result, text)
			}
		}
	case []string:
		result = append(result, raw...)
	}
	return result
}

func (a *App) CreateBatch(payload map[string]any) (map[string]any, error) {
	creativeIDs := stringList(payload["creativeIds"])
	accountIDs := stringList(payload["accountIds"])
	if len(creativeIDs) == 0 {
		return nil, errors.New("至少选择一个素材")
	}
	if len(accountIDs) == 0 {
		return nil, errors.New("至少选择一个投放账户")
	}
	campaign := strings.TrimSpace(toString(payload["campaign"]))
	objective := toStringDefault(payload["objective"], "安装")
	landing := toString(payload["landing"])

	var created Batch
	err := a.store.Write(func(state *State) error {
		creatives := []Creative{}
		for _, id := range creativeIDs {
			creative := findCreative(state, id)
			if creative == nil {
				return fmt.Errorf("素材 %s 不存在", id)
			}
			creatives = append(creatives, *creative)
		}
		accounts := []Account{}
		for _, id := range accountIDs {
			account := findAccount(state, id)
			if account == nil {
				return fmt.Errorf("账户 %s 不存在", id)
			}
			if account.Status == "待授权" {
				return errors.New("所选账户尚未完成授权")
			}
			accounts = append(accounts, *account)
		}
		if campaign == "" {
			campaign = fmt.Sprintf("未命名计划_%s", time.Now().Format("1504"))
		}
		if landing == "" && len(creatives) > 0 {
			landing = creatives[0].Landing
		}
		batchID := fmt.Sprintf("B-1204-%02d", len(state.Batches)+1)
		now := time.Now().Format(time.RFC3339)
		platformSet := map[string]bool{}
		for _, account := range accounts {
			platformSet[account.PlatformID] = true
		}
		batch := Batch{
			ID:            batchID,
			Campaign:      campaign,
			Objective:     objective,
			CreativeCount: len(creatives),
			PlatformCount: len(platformSet),
			Status:        "推送中",
			CreatedAt:     now,
			Operator:      "李策划",
			AccountIDs:    accountIDs,
			Landing:       landing,
		}
		state.Batches = append(state.Batches, batch)
		created = batch
		seq := 1
		for _, creative := range creatives {
			for _, account := range accounts {
				state.Deliveries = append(state.Deliveries, Delivery{
					ID:         fmt.Sprintf("DL-%s-%02d", strings.TrimPrefix(batchID, "B-"), seq),
					BatchID:    batchID,
					CreativeID: creative.ID,
					PlatformID: account.PlatformID,
					AccountID:  account.ID,
					Campaign:   campaign,
					Objective:  objective,
					Status:     "排队",
					CreatedAt:  now,
					UpdatedAt:  now,
				})
				seq++
			}
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	go a.simulateBatch(created.ID)
	return a.GetBatch(created.ID), nil
}

func (a *App) simulateBatch(batchID string) {
	var deliveries []Delivery
	a.store.Read(func(state *State) {
		for _, delivery := range state.Deliveries {
			if delivery.BatchID == batchID {
				deliveries = append(deliveries, delivery)
			}
		}
	})
	var done = make(chan struct{}, len(deliveries))
	for index, delivery := range deliveries {
		go func(i int, item Delivery) {
			defer func() { done <- struct{}{} }()
			time.Sleep(time.Duration(400+i*120) * time.Millisecond)
			_ = a.store.Write(func(state *State) error {
				for j := range state.Deliveries {
					if state.Deliveries[j].ID == item.ID {
						state.Deliveries[j].Status = "推送中"
						state.Deliveries[j].UpdatedAt = time.Now().Format(time.RFC3339)
					}
				}
				return nil
			})
			_ = a.updateBatchStatus(batchID)

			var conn Connection
			var account Account
			var creative Creative
			a.store.Read(func(state *State) {
				if c := findConnection(state, item.PlatformID); c != nil {
					conn = *c
				}
				if acc := findAccount(state, item.AccountID); acc != nil {
					account = *acc
				}
				if cr := findCreative(state, item.CreativeID); cr != nil {
					creative = *cr
				}
			})
			result := pushToPlatform(item.PlatformID, conn, account, creative, item.Campaign)
			_ = a.store.Write(func(state *State) error {
				for j := range state.Deliveries {
					if state.Deliveries[j].ID == item.ID {
						state.Deliveries[j].UpdatedAt = time.Now().Format(time.RFC3339)
						if result.OK {
							state.Deliveries[j].Status = "成功"
							state.Deliveries[j].ExternalID = result.ExternalID
							state.Deliveries[j].Error = ""
						} else {
							state.Deliveries[j].Status = "失败"
							state.Deliveries[j].Error = result.Error
						}
					}
				}
				return nil
			})
			_ = a.updateBatchStatus(batchID)
		}(index, delivery)
	}
	for range deliveries {
		<-done
	}
	a.finishBatch(batchID)
}

func (a *App) updateBatchStatus(batchID string) error {
	return a.store.Write(func(state *State) error {
		statuses := []string{}
		for _, delivery := range state.Deliveries {
			if delivery.BatchID == batchID {
				statuses = append(statuses, delivery.Status)
			}
		}
		status := batchStatus(statuses)
		for i := range state.Batches {
			if state.Batches[i].ID == batchID {
				state.Batches[i].Status = status
			}
		}
		return nil
	})
}

func (a *App) finishBatch(batchID string) {
	var batch Batch
	success, failed, total := 0, 0, 0
	a.store.Read(func(state *State) {
		if item := findBatch(state, batchID); item != nil {
			batch = *item
		}
		for _, delivery := range state.Deliveries {
			if delivery.BatchID != batchID {
				continue
			}
			total++
			if delivery.Status == "成功" {
				success++
			}
			if delivery.Status == "失败" {
				failed++
			}
		}
	})
	status := "success"
	if failed > 0 {
		status = "failed"
	}
	run := SyncRun{
		ID:         fmt.Sprintf("SR-%s", strings.ToUpper(strconvBase36(time.Now().UnixNano()))),
		Kind:       "素材推送",
		Status:     status,
		StartedAt:  batch.CreatedAt,
		FinishedAt: time.Now().Format(time.RFC3339),
		Records:    total,
		Message:    fmt.Sprintf("批次 %s：成功 %d 条，失败 %d 条", batchID, success, failed),
	}
	_ = a.store.Write(func(state *State) error {
		state.SyncRuns = append([]SyncRun{run}, state.SyncRuns...)
		for i := range state.Creatives {
			if state.Creatives[i].Status != "待推送" {
				continue
			}
			for _, delivery := range state.Deliveries {
				if delivery.BatchID == batchID && delivery.CreativeID == state.Creatives[i].ID && delivery.Status == "成功" {
					state.Creatives[i].Status = "测试中"
					break
				}
			}
		}
		return nil
	})
}

func (a *App) RetryDelivery(deliveryID string) (map[string]any, error) {
	var batchID string
	err := a.store.Write(func(state *State) error {
		for i := range state.Deliveries {
			if state.Deliveries[i].ID != deliveryID {
				continue
			}
			if state.Deliveries[i].Status != "失败" {
				return errors.New("仅失败记录可以重试")
			}
			state.Deliveries[i].Status = "排队"
			state.Deliveries[i].Error = ""
			state.Deliveries[i].UpdatedAt = time.Now().Format(time.RFC3339)
			batchID = state.Deliveries[i].BatchID
			return nil
		}
		return errors.New("推送记录不存在")
	})
	if err != nil {
		return nil, err
	}
	go a.retryOne(deliveryID, batchID)
	return a.GetBatch(batchID), nil
}

func (a *App) retryOne(deliveryID, batchID string) {
	time.Sleep(500 * time.Millisecond)
	_ = a.store.Write(func(state *State) error {
		for i := range state.Deliveries {
			if state.Deliveries[i].ID == deliveryID {
				state.Deliveries[i].Status = "推送中"
			}
		}
		return nil
	})
	_ = a.updateBatchStatus(batchID)

	var item Delivery
	var conn Connection
	var account Account
	var creative Creative
	a.store.Read(func(state *State) {
		for _, delivery := range state.Deliveries {
			if delivery.ID == deliveryID {
				item = delivery
			}
		}
		if c := findConnection(state, item.PlatformID); c != nil {
			conn = *c
		}
		if acc := findAccount(state, item.AccountID); acc != nil {
			account = *acc
		}
		if cr := findCreative(state, item.CreativeID); cr != nil {
			creative = *cr
		}
	})
	result := pushToPlatform(item.PlatformID, conn, account, creative, item.Campaign)
	_ = a.store.Write(func(state *State) error {
		for i := range state.Deliveries {
			if state.Deliveries[i].ID != deliveryID {
				continue
			}
			state.Deliveries[i].UpdatedAt = time.Now().Format(time.RFC3339)
			if result.OK {
				state.Deliveries[i].Status = "成功"
				state.Deliveries[i].ExternalID = result.ExternalID
				state.Deliveries[i].Error = ""
			} else {
				state.Deliveries[i].Status = "失败"
				state.Deliveries[i].Error = result.Error
			}
		}
		return nil
	})
	_ = a.updateBatchStatus(batchID)
}
