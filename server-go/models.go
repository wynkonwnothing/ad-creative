package main

type Platform struct {
	ID           string   `json:"id"`
	Name         string   `json:"name"`
	Short        string   `json:"short"`
	Vendor       string   `json:"vendor"`
	Region       string   `json:"region"`
	Monogram     string   `json:"monogram"`
	Prefix       string   `json:"prefix"`
	Docs         string   `json:"docs"`
	AuthHint     string   `json:"authHint"`
	Capabilities []string `json:"capabilities"`
}

type Connection struct {
	ID             string            `json:"id"`
	PlatformID     string            `json:"platformId"`
	Name           string            `json:"name"`
	Status         string            `json:"status"`
	AuthType       string            `json:"authType"`
	Config         map[string]string `json:"config"`
	AccountCount   int               `json:"accountCount"`
	LastSyncAt     string            `json:"lastSyncAt"`
	LastSyncStatus string            `json:"lastSyncStatus"`
	TokenExpiresAt string            `json:"tokenExpiresAt"`
	SyncSchedule   string            `json:"syncSchedule"`
	AutoPush       bool              `json:"autoPush"`
	CreatedAt      string            `json:"createdAt"`
}

type Account struct {
	ID           string  `json:"id"`
	ConnectionID string  `json:"connectionId"`
	PlatformID   string  `json:"platformId"`
	Name         string  `json:"name"`
	ExternalID   string  `json:"externalId"`
	Currency     string  `json:"currency"`
	Timezone     string  `json:"timezone"`
	Status       string  `json:"status"`
	Spend30d     float64 `json:"spend30d"`
	IsDefault    bool    `json:"isDefault"`
}

type Creative struct {
	ID        string   `json:"id"`
	Name      string   `json:"name"`
	Type      string   `json:"type"`
	Format    string   `json:"format"`
	Duration  *int     `json:"duration"`
	Image     string   `json:"image"`
	Copy      string   `json:"copy"`
	CTA       string   `json:"cta"`
	Status    string   `json:"status"`
	Tags      []string `json:"tags"`
	Owner     string   `json:"owner"`
	CreatedAt string   `json:"createdAt"`
	Size      string   `json:"size"`
	Landing   string   `json:"landing"`
}

type Metric struct {
	CreativeID          string  `json:"creativeId"`
	PlatformID          string  `json:"platformId"`
	AccountID           string  `json:"accountId"`
	Date                string  `json:"date"`
	Impressions         int     `json:"impressions"`
	Clicks              int     `json:"clicks"`
	Spend               float64 `json:"spend"`
	Installs            int     `json:"installs"`
	Conversions         int     `json:"conversions"`
	PlatformConversions int     `json:"platformConversions"`
	Revenue             float64 `json:"revenue"`
	VideoViews          int     `json:"videoViews"`
	RetentionD1         int     `json:"retentionD1"`
	Frequency           float64 `json:"frequency"`
}

type Batch struct {
	ID            string   `json:"id"`
	Campaign      string   `json:"campaign"`
	Objective     string   `json:"objective"`
	CreativeCount int      `json:"creativeCount"`
	PlatformCount int      `json:"platformCount"`
	Status        string   `json:"status"`
	CreatedAt     string   `json:"createdAt"`
	Operator      string   `json:"operator"`
	AccountIDs    []string `json:"accountIds"`
	Landing       string   `json:"landing"`
}

type Delivery struct {
	ID         string `json:"id"`
	BatchID    string `json:"batchId"`
	CreativeID string `json:"creativeId"`
	PlatformID string `json:"platformId"`
	AccountID  string `json:"accountId"`
	Campaign   string `json:"campaign"`
	Objective  string `json:"objective"`
	Status     string `json:"status"`
	ExternalID string `json:"externalId"`
	Error      string `json:"error"`
	CreatedAt  string `json:"createdAt"`
	UpdatedAt  string `json:"updatedAt"`
}

type SyncRun struct {
	ID           string `json:"id"`
	ConnectionID string `json:"connectionId"`
	PlatformID   string `json:"platformId"`
	Kind         string `json:"kind"`
	Status       string `json:"status"`
	StartedAt    string `json:"startedAt"`
	FinishedAt   string `json:"finishedAt"`
	Records      int    `json:"records"`
	Message      string `json:"message"`
}

type Evidence struct {
	Label string `json:"label"`
	Value string `json:"value"`
	Tone  string `json:"tone"`
}

type Anomaly struct {
	ID             string     `json:"id"`
	Severity       string     `json:"severity"`
	Type           string     `json:"type"`
	Title          string     `json:"title"`
	Detail         string     `json:"detail"`
	PlatformID     string     `json:"platformId"`
	CreativeID     string     `json:"creativeId"`
	Metric         string     `json:"metric"`
	Delta          string     `json:"delta"`
	Status         string     `json:"status"`
	Owner          string     `json:"owner"`
	DetectedAt     string     `json:"detectedAt"`
	Evidence       []Evidence `json:"evidence"`
	Recommendation string     `json:"recommendation"`
	Action         string     `json:"action"`
}

type State struct {
	UpdatedAt   string       `json:"updatedAt"`
	DataEnd     string       `json:"dataEnd"`
	Platforms   []Platform   `json:"platforms"`
	Connections []Connection `json:"connections"`
	Accounts    []Account    `json:"accounts"`
	Creatives   []Creative   `json:"creatives"`
	Metrics     []Metric     `json:"metrics"`
	Batches     []Batch      `json:"batches"`
	Deliveries  []Delivery   `json:"deliveries"`
	SyncRuns    []SyncRun    `json:"syncRuns"`
	Anomalies   []Anomaly    `json:"anomalies"`
}
