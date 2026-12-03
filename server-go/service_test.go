package main

import "testing"

func TestAggregateMetrics(t *testing.T) {
	metrics := []Metric{
		{Impressions: 1000, Clicks: 30, Spend: 10, Installs: 3, Conversions: 2, Revenue: 18},
		{Impressions: 1000, Clicks: 20, Spend: 10, Installs: 2, Conversions: 1, Revenue: 12},
	}
	got := aggregateMetrics(metrics)
	if got.Impressions != 2000 || got.Clicks != 50 || got.Installs != 5 {
		t.Fatalf("unexpected totals: %+v", got)
	}
	if got.CTR != 2.5 {
		t.Fatalf("CTR = %v, want 2.5", got.CTR)
	}
	if got.CPA != 4 {
		t.Fatalf("CPA = %v, want 4", got.CPA)
	}
	if got.ROAS != 1.5 {
		t.Fatalf("ROAS = %v, want 1.5", got.ROAS)
	}
}

func TestDateBounds(t *testing.T) {
	range7 := dateBounds(7)
	if range7.Start != "2026-11-27" || range7.End != "2026-12-03" {
		t.Fatalf("unexpected 7d bounds: %+v", range7)
	}
	if range7.PrevStart != "2026-11-20" || range7.PrevEnd != "2026-11-26" {
		t.Fatalf("unexpected previous bounds: %+v", range7)
	}
	unknown := dateBounds(99)
	if unknown.Days != 7 {
		t.Fatalf("unknown range should fall back to 7 days, got %d", unknown.Days)
	}
}

func TestBatchStatus(t *testing.T) {
	cases := []struct {
		statuses []string
		want     string
	}{
		{[]string{"成功", "成功"}, "全部成功"},
		{[]string{"失败", "失败"}, "失败"},
		{[]string{"成功", "失败"}, "部分失败"},
		{[]string{"成功", "排队"}, "推送中"},
		{[]string{"推送中"}, "推送中"},
	}
	for _, testCase := range cases {
		if got := batchStatus(testCase.statuses); got != testCase.want {
			t.Fatalf("batchStatus(%v) = %s, want %s", testCase.statuses, got, testCase.want)
		}
	}
}

func TestMaskConfig(t *testing.T) {
	masked := maskConfig(map[string]string{"appId": "170000000001", "secret": "abcdef"})
	if masked["appId"] != "1700••••0001" {
		t.Fatalf("unexpected mask: %s", masked["appId"])
	}
	if masked["secret"] != "••••" {
		t.Fatalf("short secret should be fully masked, got %s", masked["secret"])
	}
}
