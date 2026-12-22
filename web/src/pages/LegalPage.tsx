import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { fetchPolicy } from "../lib/api";
import { useApp } from "../lib/AppContext";
import { href, t, tx } from "../lib/i18n";
import type { Lang, PolicyDocument, PolicyKind } from "../lib/types";

type Section = { heading: string; body: string[] };

const CONTENT: Record<PolicyKind, Record<Lang, { eyebrow: string; title: string; updated: string; sections: Section[] }>> = {
  privacy: {
    en: {
      eyebrow: "DPDP Act 2023 Notice",
      title: "Privacy Policy",
      updated: "Last updated: December 2026",
      sections: [
        {
          heading: "1. What we collect (Data Minimization)",
          body: [
            "Browsing recipes, searching, scaling servings, and using Cook Mode never require an account or personal data.",
            "When you create an account, we store your display name, language preference, diet preferences, and separate restricted contact/credential records (email and PBKDF2-HMAC-SHA256 salted password hash). Raw passwords are never stored.",
          ],
        },
        {
          heading: "2. Purpose & Granular Consent",
          body: [
            "We ask separately for optional consent before enabling analytics or personalised advertising. If you decline, you only receive contextual ads and essential session cookies.",
            "Sessions use strictly HttpOnly, SameSite=Lax cookies storing only an opaque random token hashed with SHA-256 on the server.",
          ],
        },
        {
          heading: "3. Children's Privacy (18+)",
          body: [
            "Accounts are restricted to users aged 18 or older. Guests of any age can read recipes freely without creating an account.",
          ],
        },
        {
          heading: "4. Your DPDP Rights (Access, Export, Correction & Erasure)",
          body: [
            "From your Profile page you can update preferences, withdraw analytics or ad consent, download a full JSON copy of your profile/submissions/edits, or delete your account immediately.",
            "When deleting your account, you choose whether published recipes remain credited as 'Former member' or are hidden from public view.",
          ],
        },
        {
          heading: "5. AI Import Keys & Grievance Contact",
          body: [
            "If you use your own API key (BYOK), it stays strictly inside browser localStorage and is never persisted on our server or logged.",
            "For privacy, correction, or erasure requests, contact the Grievance Officer listed in your deployment's contact email.",
          ],
        },
      ],
    },
    hi: {
      eyebrow: "DPDP अधिनियम 2023 सूचना",
      title: "गोपनीयता नीति",
      updated: "अंतिम अपडेट: दिसंबर 2026",
      sections: [
        {
          heading: "1. हम कौन सा डेटा रखते हैं",
          body: [
            "रेसिपी देखना, खोजना, मात्रा बदलना और कुक मोड बिना लॉगिन के पूरी तरह मुफ़्त है और इसमें कोई निजी डेटा नहीं लिया जाता।",
            "खाता बनाने पर केवल आपका नाम, भाषा/आहार पसंद, ईमेल और सुरक्षित PBKDF2 पासवर्ड हैश रखा जाता है। असली पासवर्ड कभी सेव नहीं होता।",
          ],
        },
        {
          heading: "2. आपकी सहमति और कुकीज़",
          body: [
            "एनालिटिक्स और पर्सनलाइज़्ड विज्ञापनों के लिए अलग से वैकल्पिक सहमति ली जाती है। असहमति होने पर केवल आवश्यक लॉगिन कुकीज़ (HttpOnly) ही इस्तेमाल होती हैं।",
          ],
        },
        {
          heading: "3. 18+ खाते",
          body: [
            "खाते केवल 18 वर्ष या उससे अधिक उम्र के लोगों के लिए हैं। बिना लॉगिन के कोई भी रेसिपी पढ़ सकता है।",
          ],
        },
        {
          heading: "4. आपके अधिकार (डेटा डाउनलोड व खाता हटाना)",
          body: [
            "प्रोफ़ाइल पेज से आप कभी भी सहमति बदल सकते हैं, अपना डेटा JSON में डाउनलोड कर सकते हैं या खाता तुरंत हटा सकते हैं। खाता हटाते समय आप तय कर सकते हैं कि आपकी रेसिपी 'Former member' के नाम से रहें या छिपा दी जाएँ।",
          ],
        },
      ],
    },
  },
  terms: {
    en: {
      eyebrow: "Legal & Safety",
      title: "Terms of Use & Food Safety Disclaimer",
      updated: "Last updated: December 2026",
      sections: [
        {
          heading: "1. Nutrition Estimates & Medical Disclaimer",
          body: [
            "Nutrition figures are computed programmatically from IFCT 2017 (ICMR-NIN) and USDA FoodData Central references using standardised kitchen measures.",
            "Values are informational estimates — not medical, clinical, or allergy advice. Always verify packaged product labels and consult a qualified professional for medical conditions or severe food allergies.",
          ],
        },
        {
          heading: "2. Food Safety",
          body: [
            "Cook poultry, meat, and eggs thoroughly to safe internal temperatures. Always soak and boil rajma (red kidney beans) hard before slow cooking or simmering. Never force-open a pressure cooker while pressurised.",
          ],
        },
        {
          heading: "3. Sponsored Content & Affiliate Disclosure (ASCI)",
          body: [
            "Paid placements and sponsored recipes are clearly labelled 'Sponsored by [Brand]' or 'AD' in line with ASCI disclosure guidelines. Grocery affiliate links may earn a small commission at no extra cost to you.",
          ],
        },
        {
          heading: "4. Attribution & Copyright",
          body: [
            "Contributors must only upload photos they own or have permission to share. Imported recipes store factual ingredients/quantities, rewrite instructions cleanly, and credit original source URLs.",
          ],
        },
      ],
    },
    hi: {
      eyebrow: "नियम और सुरक्षा",
      title: "उपयोग की शर्तें और फ़ूड सेफ़्टी सूचना",
      updated: "अंतिम अपडेट: दिसंबर 2026",
      sections: [
        {
          heading: "1. पोषण अनुमान और चिकित्सकीय सूचना",
          body: [
            "पोषण के आँकड़े IFCT 2017 (ICMR-NIN) और USDA डेटा से कोड द्वारा निकाले जाते हैं। ये जानकारी के लिए हैं, चिकित्सकीय सलाह नहीं। गंभीर एलर्जी या बीमारी में विशेषज्ञ से सलाह लें।",
          ],
        },
        {
          heading: "2. फ़ूड सेफ़्टी",
          body: [
            "चिकन, माँस और अंडे अच्छी तरह पकाएँ। राजमा को भिगोकर कम से कम 10 मिनट तेज़ उबालें। प्रेशर कुकर को कभी ज़बरदस्ती न खोलें।",
          ],
        },
        {
          heading: "3. विज्ञापन और स्पॉन्सरशिप (ASCI)",
          body: [
            "हर पेड विज्ञापन या स्पॉन्सर्ड रेसिपी साफ़ रूप से 'AD' या 'Sponsored by [Brand]' लेबल के साथ दिखाई जाती है।",
          ],
        },
        {
          heading: "4. कॉपीराइट और क्रेडिट",
          body: [
            "केवल अपनी ही फ़ोटो अपलोड करें। मूल रेसिपी का लिंक हमेशा क्रेडिट के साथ दिखाया जाता है।",
          ],
        },
      ],
    },
  },
  guidelines: {
    en: {
      eyebrow: "Community Standards",
      title: "Community & Moderation Guidelines",
      updated: "Last updated: December 2026",
      sections: [
        {
          heading: "1. Review Before Publishing",
          body: [
            "Every recipe submitted by a new cook is reviewed by a moderator before going public, checking clarity, nutrition completeness, duplicates, and food safety.",
          ],
        },
        {
          heading: "2. Recipe Ownership & 14-Day Edit Rule",
          body: [
            "Published changes require the original recipe owner's approval, except urgent food-safety fixes. If an owner does not respond within 14 days, moderators review the suggestion.",
          ],
        },
        {
          heading: "3. Reporting & Auto-Hide",
          body: [
            "Any signed-in user can report unsafe instructions, wrong nutrition, copied content, offensive text, or spam. Three distinct reports automatically hide a recipe pending moderator review.",
          ],
        },
        {
          heading: "4. Calm Advertising Rules",
          body: [
            "Never inside Cook Mode, never above servings or nutrition, no pop-ups, and blocked categories include betting/gambling, alcohol, and miracle weight-loss claims.",
          ],
        },
      ],
    },
    hi: {
      eyebrow: "कम्युनिटी मानक",
      title: "कम्युनिटी और मॉडरेशन नियम",
      updated: "अंतिम अपडेट: दिसंबर 2026",
      sections: [
        {
          heading: "1. पब्लिश से पहले समीक्षा",
          body: [
            "हर नई रेसिपी को पब्लिक होने से पहले मॉडरेटर सुरक्षा, पोषण और डुप्लिकेट जाँच के लिए देखते हैं।",
          ],
        },
        {
          heading: "2. रेसिपी का मालिकाना हक और 14-दिन का नियम",
          body: [
            "प्रकाशित रेसिपी में बदलाव के लिए मालिक की मंज़ूरी ज़रूरी है। 14 दिन में जवाब न मिलने पर मॉडरेटर निर्णय लेते हैं।",
          ],
        },
        {
          heading: "3. रिपोर्ट और ऑटो-हाइड",
          body: [
            "तीन अलग-अलग यूज़र्स द्वारा रिपोर्ट किए जाने पर रेसिपी अपने आप मॉडरेशन समीक्षा तक छिप जाती है।",
          ],
        },
        {
          heading: "4. शांत विज्ञापन नियम",
          body: [
            "कुक मोड में कोई विज्ञापन नहीं, कोई पॉप-अप नहीं, और जुआ, शराब या चमत्कारी वज़न घटाने वाले विज्ञापन प्रतिबंधित हैं।",
          ],
        },
      ],
    },
  },
};

export function LegalPage({ lang, kind }: { lang: Lang; kind: PolicyKind }) {
  const { grievanceEmail } = useApp();
  const [liveDoc, setLiveDoc] = useState<PolicyDocument | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLiveDoc(null);
    fetchPolicy(kind)
      .then((doc) => {
        if (!cancelled) setLiveDoc(doc);
      })
      .catch(() => {
        // graceful fallback to built-in policy copy
      });
    return () => {
      cancelled = true;
    };
  }, [kind]);

  const fallback = CONTENT[kind][lang];
  const eyebrow = liveDoc ? tx(lang, liveDoc.eyebrow) : fallback.eyebrow;
  const title = liveDoc ? tx(lang, liveDoc.title) : fallback.title;
  const sections = liveDoc
    ? (lang === "hi" && liveDoc.sectionsHi?.length ? liveDoc.sectionsHi : liveDoc.sectionsEn)
    : fallback.sections;
  const updatedText = liveDoc
    ? `${lang === "hi" ? "संस्करण" : "Version"} ${liveDoc.version} · ${new Date(liveDoc.updatedAt).toLocaleDateString(lang === "hi" ? "hi-IN" : "en-IN", { day: "numeric", month: "short", year: "numeric" })}`
    : fallback.updated;

  return (
    <article className="mx-auto max-w-3xl pt-8 pb-16">
      <header className="border-b border-line pb-6">
        <p className="text-[0.72rem] font-semibold uppercase tracking-[0.14em] text-chilli">
          {eyebrow}
        </p>
        <h1 className="mt-2 font-display text-4xl leading-[1.08] tracking-tight text-ink sm:text-5xl">
          {title}
        </h1>
        <p className="font-mono-num mt-2 text-xs text-ink-soft">{updatedText}</p>

        <nav className="mt-5 flex flex-wrap gap-2 text-xs font-semibold">
          {(
            [
              ["privacy", "legalPrivacyLink"],
              ["terms", "legalTermsLink"],
              ["guidelines", "legalGuidelinesLink"],
            ] as const
          ).map(([k, labelKey]) => (
            <Link
              key={k}
              to={href(lang, `/${k}`)}
              className={`rounded-full border px-3.5 py-1.5 transition-colors ${
                kind === k ? "border-ink bg-ink text-paper" : "border-line bg-paper text-ink-soft hover:text-ink"
              }`}
            >
              {t(lang, labelKey)}
            </Link>
          ))}
        </nav>
      </header>

      <div className="mt-8 space-y-8">
        {sections.map((sec) => (
          <section key={sec.heading}>
            <h2 className="font-display text-2xl text-ink">{sec.heading}</h2>
            <div className="mt-2.5 space-y-3 text-[0.98rem] leading-relaxed text-ink-soft">
              {sec.body.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
          </section>
        ))}
        {grievanceEmail && (
          <section className="rounded-2xl border border-line bg-cream-deep/60 p-5 text-sm text-ink">
            <p className="font-semibold">
              {lang === "hi" ? "शिकायत अधिकारी / संपर्क" : "Grievance Officer / Contact"}
            </p>
            <p className="mt-1 text-ink-soft">
              <a href={`mailto:${grievanceEmail}`} className="underline hover:text-chilli">
                {grievanceEmail}
              </a>
            </p>
          </section>
        )}
      </div>
    </article>
  );
}
