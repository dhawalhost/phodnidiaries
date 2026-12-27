package server

import (
	"fmt"

	"github.com/dhawalhost/phodnidiaries/internal/model"
)

// Auto-publish and contributor levels (spec: "Community, edits and moderation").
//
// Site.AutoPublishThreshold is the number of approved recipes after which a
// contributor's new recipes publish straight away, as long as the server's own
// food-safety and duplicate checks find nothing. 0 means every recipe waits for a
// moderator. The same number moves a "new" account up to "contributor".

// trustedLevels publish without waiting, whatever their recipe count.
var trustedLevels = map[string]bool{"trusted": true, "moderator": true, "super_admin": true}

func (s *Server) publishedCount(authorID string) int {
	n := 0
	for _, sub := range s.store.ListSubmissions() {
		if sub.AuthorID == authorID && sub.Status == "published" {
			n++
		}
	}
	return n
}

func (s *Server) canAutoPublish(u model.User, threshold int) bool {
	if threshold <= 0 {
		return false
	}
	return trustedLevels[u.ContributorLevel] || s.publishedCount(u.ID) >= threshold
}

// maybePromoteContributor moves a "new" author to "contributor" once they reach
// the threshold of published recipes.
func (s *Server) maybePromoteContributor(authorID string) {
	threshold := s.store.GetSettings().Site.AutoPublishThreshold
	if threshold <= 0 || authorID == "" {
		return
	}
	count := s.publishedCount(authorID)
	if count < threshold {
		return
	}
	for _, u := range s.store.ListUsers() {
		if u.ID != authorID {
			continue
		}
		if u.ContributorLevel != "new" {
			return
		}
		if _, err := s.store.UpdateUserRole(authorID, "contributor"); err == nil {
			s.store.RecordAuditLog("", "Auto-publish", "user.level_auto", u.DisplayName,
				fmt.Sprintf("new -> contributor after %d published recipes", count))
		}
		return
	}
}

// mergeWarnings combines the browser's warnings with the server's own, without duplicates.
func mergeWarnings(a, b []model.SafetyWarning) []model.SafetyWarning {
	seen := map[string]bool{}
	out := []model.SafetyWarning{}
	for _, w := range append(append([]model.SafetyWarning{}, a...), b...) {
		key := w.Code + "|" + w.Message.EN
		if seen[key] {
			continue
		}
		seen[key] = true
		out = append(out, w)
	}
	return out
}

func mergeDuplicates(a, b []model.DuplicateMatch) []model.DuplicateMatch {
	seen := map[string]bool{}
	out := []model.DuplicateMatch{}
	for _, d := range append(append([]model.DuplicateMatch{}, a...), b...) {
		if seen[d.Slug] {
			continue
		}
		seen[d.Slug] = true
		out = append(out, d)
	}
	return out
}
