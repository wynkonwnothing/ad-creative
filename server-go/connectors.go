package main

import (
	"fmt"
	"math/rand"
	"strings"
	"time"
)

type AuthField struct {
	Key         string `json:"key"`
	Label       string `json:"label"`
	Placeholder string `json:"placeholder"`
	Secret      bool   `json:"secret"`
	Required    bool   `json:"required"`
}

type ConnectorSpec struct {
	ID          string
	Prefix      string
	FailureRate float64
	LatencyMin  int
	LatencyMax  int
	Errors      []string
	AuthFields  []AuthField
}

var connectorSpecs = map[string]ConnectorSpec{
	"oceanengine": {
		ID: "oceanengine", Prefix: "OC", FailureRate: 0.04, LatencyMin: 180, LatencyMax: 420,
		Errors: []string{"素材命中平台同质化去重策略，建议更换前 3 秒", "账户不在可投放时段"},
		AuthFields: []AuthField{
			{Key: "appId", Label: "App ID", Placeholder: "17xxxxxxxxxxxx", Required: true},
			{Key: "appSecret", Label: "App Secret", Placeholder: "••••••••", Secret: true, Required: true},
			{Key: "accessToken", Label: "Access Token", Placeholder: "••••••••", Secret: true, Required: true},
			{Key: "advertiserId", Label: "默认广告主 ID", Placeholder: "1780xxxxxxxx", Required: true},
		},
	},
	"tencent": {
		ID: "tencent", Prefix: "TX", FailureRate: 0.10, LatencyMin: 220, LatencyMax: 520,
		Errors: []string{"素材审核未通过：视频首帧含大面积文字，请替换封面后重试", "广告主账户余额不足，素材未能进入投放队列"},
		AuthFields: []AuthField{
			{Key: "appId", Label: "App ID", Placeholder: "11xxxxxxxxxx", Required: true},
			{Key: "appSecret", Label: "App Secret", Placeholder: "••••••••", Secret: true, Required: true},
			{Key: "accessToken", Label: "Access Token", Placeholder: "••••••••", Secret: true, Required: true},
			{Key: "advertiserId", Label: "默认广告主 ID", Placeholder: "12xxxxxxxx", Required: true},
		},
	},
	"kuaishou": {
		ID: "kuaishou", Prefix: "KS", FailureRate: 0.08, LatencyMin: 160, LatencyMax: 360,
		Errors: []string{"视频码率低于磁力引擎要求（≥ 2 Mbps）", "账户日预算已耗尽"},
		AuthFields: []AuthField{
			{Key: "appId", Label: "App ID", Placeholder: "ksxxxxxxxx", Required: true},
			{Key: "appSecret", Label: "App Secret", Placeholder: "••••••••", Secret: true, Required: true},
			{Key: "accessToken", Label: "Access Token", Placeholder: "••••••••", Secret: true, Required: true},
		},
	},
	"baidu": {
		ID: "baidu", Prefix: "BD", FailureRate: 0.14, LatencyMin: 240, LatencyMax: 560,
		Errors: []string{"图片尺寸不符合搜索推广版位要求", "落地页域名未完成 ICP 备案校验"},
		AuthFields: []AuthField{
			{Key: "appId", Label: "App ID", Placeholder: "baidu-app-id", Required: true},
			{Key: "appSecret", Label: "App Secret", Placeholder: "••••••••", Secret: true, Required: true},
			{Key: "refreshToken", Label: "Refresh Token", Placeholder: "••••••••", Secret: true, Required: true},
		},
	},
	"meta": {
		ID: "meta", Prefix: "MT", FailureRate: 0.05, LatencyMin: 280, LatencyMax: 640,
		Errors: []string{"Creative rejected: text overlay exceeds recommended area", "Ad account is in review"},
		AuthFields: []AuthField{
			{Key: "appId", Label: "App ID", Placeholder: "1234567890", Required: true},
			{Key: "appSecret", Label: "App Secret", Placeholder: "••••••••", Secret: true, Required: true},
			{Key: "accessToken", Label: "System User Token", Placeholder: "••••••••", Secret: true, Required: true},
			{Key: "businessId", Label: "Business ID", Placeholder: "bm-xxxxxxxx", Required: true},
		},
	},
	"google": {
		ID: "google", Prefix: "GG", FailureRate: 0.07, LatencyMin: 320, LatencyMax: 700,
		Errors: []string{"Asset group policy review pending", "Customer account is suspended"},
		AuthFields: []AuthField{
			{Key: "developerToken", Label: "Developer Token", Placeholder: "••••••••", Secret: true, Required: true},
			{Key: "clientId", Label: "Client ID", Placeholder: "xxxx.apps.googleusercontent.com", Required: true},
			{Key: "clientSecret", Label: "Client Secret", Placeholder: "••••••••", Secret: true, Required: true},
			{Key: "customerId", Label: "Customer ID", Placeholder: "123-456-7890", Required: true},
		},
	},
	"tiktok": {
		ID: "tiktok", Prefix: "TT", FailureRate: 0.06, LatencyMin: 200, LatencyMax: 480,
		Errors: []string{"Video duration exceeds 60s for Spark Ads", "Advertiser account has no available balance"},
		AuthFields: []AuthField{
			{Key: "appId", Label: "App ID", Placeholder: "7xxxxxxxxxxxx", Required: true},
			{Key: "secret", Label: "Secret", Placeholder: "••••••••", Secret: true, Required: true},
			{Key: "accessToken", Label: "Access Token", Placeholder: "••••••••", Secret: true, Required: true},
			{Key: "advertiserId", Label: "默认广告主 ID", Placeholder: "7xxxxxxxxxxxx", Required: true},
		},
	},
}

func connectorFor(platformID string) ConnectorSpec {
	return connectorSpecs[platformID]
}

func isConfigured(conn Connection) bool {
	spec := connectorFor(conn.PlatformID)
	for _, field := range spec.AuthFields {
		if field.Required && strings.TrimSpace(conn.Config[field.Key]) == "" {
			return false
		}
	}
	return true
}

type TestResult struct {
	OK       bool     `json:"ok"`
	Latency  int      `json:"latency"`
	Message  string   `json:"message"`
	Scopes   []string `json:"scopes,omitempty"`
	TestedAt string   `json:"testedAt"`
}

func testConnector(conn Connection, platform Platform, accountCount int) TestResult {
	spec := connectorFor(conn.PlatformID)
	sleepRandom(180, 520)
	if !isConfigured(conn) {
		var missing []string
		for _, field := range spec.AuthFields {
			if field.Required && strings.TrimSpace(conn.Config[field.Key]) == "" {
				missing = append(missing, field.Label)
			}
		}
		return TestResult{
			OK:       false,
			Latency:  randomBetween(90, 220),
			Message:  fmt.Sprintf("连接失败：%s 未配置", strings.Join(missing, "、")),
			TestedAt: time.Now().Format(time.RFC3339),
		}
	}
	return TestResult{
		OK:       true,
		Latency:  randomBetween(spec.LatencyMin, spec.LatencyMax),
		Message:  fmt.Sprintf("授权有效 · 可访问 %d 个广告账户 · API 版本 v1.3", accountCount),
		Scopes:   platform.Capabilities,
		TestedAt: time.Now().Format(time.RFC3339),
	}
}

type PushResult struct {
	OK           bool
	ExternalID   string
	Error        string
	Message      string
	ReviewStatus string
}

func pushToPlatform(platformID string, conn Connection, account Account, creative Creative, campaign string) PushResult {
	spec := connectorFor(platformID)
	sleepRandom(spec.LatencyMin, spec.LatencyMax)
	if !isConfigured(conn) {
		return PushResult{OK: false, Error: "连接未完成授权，无法推送"}
	}
	if rand.Float64() < spec.FailureRate {
		err := "平台接口返回未知错误"
		if len(spec.Errors) > 0 {
			err = spec.Errors[rand.Intn(len(spec.Errors))]
		}
		return PushResult{OK: false, Error: err}
	}
	return PushResult{
		OK:           true,
		ExternalID:   fmt.Sprintf("%s-%s-%03d", spec.Prefix, strings.ToUpper(strconvBase36(time.Now().UnixNano())), rand.Intn(900)+100),
		Message:      fmt.Sprintf("已推送至「%s」· %s", account.Name, campaign),
		ReviewStatus: "审核中",
	}
}

func strconvBase36(value int64) string {
	const alphabet = "0123456789abcdefghijklmnopqrstuvwxyz"
	if value == 0 {
		return "0"
	}
	var out []byte
	for value > 0 {
		out = append([]byte{alphabet[value%36]}, out...)
		value /= 36
	}
	return string(out)
}

func sleepRandom(min, max int) {
	time.Sleep(time.Duration(randomBetween(min, max)) * time.Millisecond)
}

func randomBetween(min, max int) int {
	if max <= min {
		return min
	}
	return min + rand.Intn(max-min)
}
