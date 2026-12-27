package store

import (
	"errors"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/dhawalhost/phodnidiaries/internal/model"
)

// ErrLastSuperAdmin prevents demoting or deleting the last active super admin account.
var ErrLastSuperAdmin = errors.New("cannot demote or remove the last active super admin")

// DefaultAdminSettings returns safe defaults merged with optional environment fallbacks.
func DefaultAdminSettings() model.AdminSettings {
	dailyLimit := 20
	if raw := strings.TrimSpace(os.Getenv("DAILY_IMPORT_LIMIT")); raw != "" {
		if n, err := strconv.Atoi(raw); err == nil && n > 0 {
			dailyLimit = n
		}
	}
	enableCLI := strings.EqualFold(strings.TrimSpace(os.Getenv("ENABLE_LOCAL_CLI")), "true")
	return model.AdminSettings{
		AI: model.AISettingsConfig{
			DailyImportLimit: dailyLimit,
			DefaultProvider:  "auto",
			AnthropicModel:   model.DefaultAnthropicModel,
			GeminiModel:      model.DefaultGeminiModel,
			EnableLocalCLI:   enableCLI,
			AllowBYOK:        true,
			MaintenanceMode:  false,
		},
		Ads: model.AdsGlobalConfig{
			Enabled:            false,
			AdsensePublisherID: strings.TrimSpace(os.Getenv("ADSENSE_PUB_ID")),
			AdsTxtExtra:        "",
			AmazonAffiliateTag: strings.TrimSpace(os.Getenv("AMAZON_AFFILIATE_TAG")),
			BlockedCategories:  []string{"gambling", "alcohol", "miracle-weight-loss"},
			MaxFeedFrequency:   8,
		},
		Site: model.SiteConfig{
			GrievanceEmail:       "",
			SupportEmail:         "",
			AnnouncementEN:       "",
			AnnouncementHI:       "",
			RegistrationOpen:     true,
			AutoPublishThreshold: 3,
		},
	}
}

// DefaultAdSlots returns the 3 permitted ad placements from the product spec.
func DefaultAdSlots() []model.AdSlot {
	now := time.Now().UTC()
	return []model.AdSlot{
		{ID: "slot-feed", Placement: "feed", Provider: "none", UnitCode: "", Enabled: false, UpdatedAt: now},
		{ID: "slot-recipe-ingredients", Placement: "recipe_after_ingredients", Provider: "none", UnitCode: "", Enabled: false, UpdatedAt: now},
		{ID: "slot-recipe-community", Placement: "recipe_before_community", Provider: "none", UnitCode: "", Enabled: false, UpdatedAt: now},
	}
}

// DefaultPolicyDocuments returns the bilingual EN/HI legal & community policies.
func DefaultPolicyDocuments() []model.PolicyDocument {
	now := time.Now().UTC()
	return []model.PolicyDocument{
		{
			Kind:    "privacy",
			Eyebrow: model.T{EN: "DPDP Act 2023 Notice", HI: "DPDP अधिनियम 2023 सूचना"},
			Title:   model.T{EN: "Privacy Policy", HI: "गोपनीयता नीति"},
			SectionsEN: []model.PolicySection{
				{
					Heading: "1. What we collect (Data Minimization)",
					Body: []string{
						"Browsing recipes, searching, scaling servings, and using Cook Mode never require an account or personal data.",
						"When you create an account, we store your display name, language preference, diet preferences, and separate restricted contact/credential records (email and PBKDF2-HMAC-SHA256 salted password hash). Raw passwords are never stored.",
					},
				},
				{
					Heading: "2. Purpose & Granular Consent",
					Body: []string{
						"We ask separately for optional consent before enabling analytics or personalised advertising. If you decline, you only receive contextual ads and essential session cookies.",
						"Sessions use strictly HttpOnly, SameSite=Lax cookies storing only an opaque random token hashed with SHA-256 on the server.",
					},
				},
				{
					Heading: "3. Children's Privacy (18+)",
					Body: []string{
						"Accounts are restricted to users aged 18 or older. Guests of any age can read recipes freely without creating an account.",
					},
				},
				{
					Heading: "4. Your DPDP Rights (Access, Export, Correction & Erasure)",
					Body: []string{
						"From your Profile page you can update preferences, withdraw analytics or ad consent, download a full JSON copy of your profile/submissions/edits, or delete your account immediately.",
						"When deleting your account, you choose whether published recipes remain credited as 'Former member' or are hidden from public view.",
					},
				},
				{
					Heading: "5. AI Import Keys & Grievance Contact",
					Body: []string{
						"If you use your own API key (BYOK), it stays strictly inside browser localStorage and is never persisted on our server or logged.",
						"For privacy, correction, or erasure requests, contact the Grievance Officer listed in your deployment's contact email.",
					},
				},
			},
			SectionsHI: []model.PolicySection{
				{
					Heading: "1. हम कौन सा डेटा रखते हैं",
					Body: []string{
						"रेसिपी देखना, खोजना, मात्रा बदलना और कुक मोड बिना लॉगिन के पूरी तरह मुफ़्त है और इसमें कोई निजी डेटा नहीं लिया जाता।",
						"खाता बनाने पर केवल आपका नाम, भाषा/आहार पसंद, ईमेल और सुरक्षित PBKDF2 पासवर्ड हैश रखा जाता है। असली पासवर्ड कभी सेव नहीं होता।",
					},
				},
				{
					Heading: "2. आपकी सहमति और कुकीज़",
					Body: []string{
						"एनालिटिक्स और पर्सनलाइज़्ड विज्ञापनों के लिए अलग से वैकल्पिक सहमति ली जाती है। असहमति होने पर केवल आवश्यक लॉगिन कुकीज़ (HttpOnly) ही इस्तेमाल होती हैं।",
					},
				},
				{
					Heading: "3. 18+ खाते",
					Body: []string{
						"खाते केवल 18 वर्ष या उससे अधिक उम्र के लोगों के लिए हैं। बिना लॉगिन के कोई भी रेसिपी पढ़ सकता है।",
					},
				},
				{
					Heading: "4. आपके अधिकार (डेटा डाउनलोड व खाता हटाना)",
					Body: []string{
						"प्रोफ़ाइल पेज से आप कभी भी सहमति बदल सकते हैं, अपना डेटा JSON में डाउनलोड कर सकते हैं या खाता तुरंत हटा सकते हैं। खाता हटाते समय आप तय कर सकते हैं कि आपकी रेसिपी 'Former member' के नाम से रहें या छिपा दी जाएँ।",
					},
				},
			},
			Version:       1,
			UpdatedByName: "System",
			UpdatedAt:     now,
		},
		{
			Kind:    "terms",
			Eyebrow: model.T{EN: "Legal & Safety", HI: "नियम और सुरक्षा"},
			Title:   model.T{EN: "Terms of Use & Food Safety Disclaimer", HI: "उपयोग की शर्तें और फ़ूड सेफ़्टी सूचना"},
			SectionsEN: []model.PolicySection{
				{
					Heading: "1. Nutrition Estimates & Medical Disclaimer",
					Body: []string{
						"Nutrition figures are computed programmatically from IFCT 2017 (ICMR-NIN) and USDA FoodData Central references using standardised kitchen measures.",
						"Values are informational estimates — not medical, clinical, or allergy advice. Always verify packaged product labels and consult a qualified professional for medical conditions or severe food allergies.",
					},
				},
				{
					Heading: "2. Food Safety",
					Body: []string{
						"Cook poultry, meat, and eggs thoroughly to safe internal temperatures. Always soak and boil rajma (red kidney beans) hard before slow cooking or simmering. Never force-open a pressure cooker while pressurised.",
					},
				},
				{
					Heading: "3. Sponsored Content & Affiliate Disclosure (ASCI)",
					Body: []string{
						"Paid placements and sponsored recipes are clearly labelled 'Sponsored by [Brand]' or 'AD' in line with ASCI disclosure guidelines. Grocery affiliate links may earn a small commission at no extra cost to you.",
					},
				},
				{
					Heading: "4. Attribution & Copyright",
					Body: []string{
						"Contributors must only upload photos they own or have permission to share. Imported recipes store factual ingredients/quantities, rewrite instructions cleanly, and credit original source URLs.",
					},
				},
			},
			SectionsHI: []model.PolicySection{
				{
					Heading: "1. पोषण अनुमान और चिकित्सकीय सूचना",
					Body: []string{
						"पोषण के आँकड़े IFCT 2017 (ICMR-NIN) और USDA डेटा से कोड द्वारा निकाले जाते हैं। ये जानकारी के लिए हैं, चिकित्सकीय सलाह नहीं। गंभीर एलर्जी या बीमारी में विशेषज्ञ से सलाह लें।",
					},
				},
				{
					Heading: "2. फ़ूड सेफ़्टी",
					Body: []string{
						"चिकन, माँस और अंडे अच्छी तरह पकाएँ। राजमा को भिगोकर कम से कम 10 मिनट तेज़ उबालें। प्रेशर कुकर को कभी ज़बरदस्ती न खोलें।",
					},
				},
				{
					Heading: "3. विज्ञापन और स्पॉन्सरशिप (ASCI)",
					Body: []string{
						"हर पेड विज्ञापन या स्पॉन्सर्ड रेसिपी साफ़ रूप से 'AD' या 'Sponsored by [Brand]' लेबल के साथ दिखाई जाती है।",
					},
				},
				{
					Heading: "4. कॉपीराइट और क्रेडिट",
					Body: []string{
						"केवल अपनी ही फ़ोटो अपलोड करें। मूल रेसिपी का लिंक हमेशा क्रेडिट के साथ दिखाया जाता है।",
					},
				},
			},
			Version:       1,
			UpdatedByName: "System",
			UpdatedAt:     now,
		},
		{
			Kind:    "guidelines",
			Eyebrow: model.T{EN: "Community Standards", HI: "कम्युनिटी मानक"},
			Title:   model.T{EN: "Community & Moderation Guidelines", HI: "कम्युनिटी और मॉडरेशन नियम"},
			SectionsEN: []model.PolicySection{
				{
					Heading: "1. Review Before Publishing",
					Body: []string{
						"Every recipe submitted by a new cook is reviewed by a moderator before going public, checking clarity, nutrition completeness, duplicates, and food safety.",
					},
				},
				{
					Heading: "2. Recipe Ownership & 14-Day Edit Rule",
					Body: []string{
						"Published changes require the original recipe owner's approval, except urgent food-safety fixes. If an owner does not respond within 14 days, moderators review the suggestion.",
					},
				},
				{
					Heading: "3. Reporting & Auto-Hide",
					Body: []string{
						"Any signed-in user can report unsafe instructions, wrong nutrition, copied content, offensive text, or spam. Three distinct reports automatically hide a recipe pending moderator review.",
					},
				},
				{
					Heading: "4. Calm Advertising Rules",
					Body: []string{
						"Never inside Cook Mode, never above servings or nutrition, no pop-ups, and blocked categories include betting/gambling, alcohol, and miracle weight-loss claims.",
					},
				},
			},
			SectionsHI: []model.PolicySection{
				{
					Heading: "1. पब्लिश से पहले समीक्षा",
					Body: []string{
						"हर नई रेसिपी को पब्लिक होने से पहले मॉडरेटर सुरक्षा, पोषण और डुप्लिकेट जाँच के लिए देखते हैं।",
					},
				},
				{
					Heading: "2. रेसिपी का मालिकाना हक और 14-दिन का नियम",
					Body: []string{
						"प्रकाशित रेसिपी में बदलाव के लिए मालिक की मंज़ूरी ज़रूरी है। 14 दिन में जवाब न मिलने पर मॉडरेटर निर्णय लेते हैं।",
					},
				},
				{
					Heading: "3. रिपोर्ट और ऑटो-हाइड",
					Body: []string{
						"तीन अलग-अलग यूज़र्स द्वारा रिपोर्ट किए जाने पर रेसिपी अपने आप मॉडरेशन समीक्षा तक छिप जाती है।",
					},
				},
				{
					Heading: "4. शांत विज्ञापन नियम",
					Body: []string{
						"कुक मोड में कोई विज्ञापन नहीं, कोई पॉप-अप नहीं, और जुआ, शराब या चमत्कारी वज़न घटाने वाले विज्ञापन प्रतिबंधित हैं।",
					},
				},
			},
			Version:       1,
			UpdatedByName: "System",
			UpdatedAt:     now,
		},
	}
}
