import type { Recipe } from "@/lib/types";

export const masalaOmelette: Recipe = {
  slug: "masala-omelette",
  title: { en: "Masala Omelette", hi: "मसाला ऑमलेट" },
  description: {
    en: "Two eggs whisked with onion, tomato, chilli and coriander. The first thing most people learn to cook.",
    hi: "प्याज़, टमाटर, मिर्च और धनिये के साथ फेंटे हुए दो अंडे। ज़्यादातर लोग सबसे पहले यही बनाना सीखते हैं।",
  },
  region: { en: "All India", hi: "पूरे भारत में" },
  meal: ["breakfast", "snack"],
  difficulty: 1,
  prepMin: 5,
  cookMin: 5,
  baseServings: 1,
  author: "Phodni Diaries",
  rating: 0,
  ratingCount: 0,
  art: { kind: "pan", color: "#F7D774", accent: "#3E7B3A" },
  utensils: [
    { en: "Non-stick pan (about 8 inch)", hi: "नॉन-स्टिक पैन (लगभग 8 इंच)" },
    { en: "Bowl and fork for whisking", hi: "फेंटने के लिए कटोरा और काँटा" },
    { en: "Flat spatula", hi: "चपटा पलटा" },
  ],
  beforeYouStart: [
    { en: "Chop the onion, tomato, chilli and coriander very finely", hi: "प्याज़, टमाटर, मिर्च और धनिया बहुत बारीक काटें" },
  ],
  groups: [
    {
      name: { en: "Ingredients", hi: "सामग्री" },
      items: [
        { ing: "egg", qty: 2, unit: "piece" },
        { ing: "onion", qty: 2, unit: "tbsp", note: { en: "finely chopped", hi: "बारीक कटा" } },
        { ing: "tomato", qty: 2, unit: "tbsp", note: { en: "finely chopped, seeds removed", hi: "बारीक कटा, बीज निकालकर" } },
        { ing: "green-chilli", qty: 1, unit: "piece" },
        { ing: "coriander-leaves", qty: 1, unit: "tbsp" },
        { ing: "turmeric", qty: 1, unit: "pinch" },
        { ing: "red-chilli-powder", qty: 1, unit: "pinch" },
        { ing: "salt", qty: 2, unit: "pinch", toTaste: true },
        { ing: "oil", qty: 1, unit: "tsp", sub: { en: "Butter tastes great too", hi: "मक्खन भी बढ़िया लगता है" } },
      ],
    },
  ],
  steps: [
    {
      text: {
        en: "Crack the eggs into a bowl one at a time and pick out any bits of shell.",
        hi: "अंडे एक-एक करके कटोरे में तोड़ें और छिलके के टुकड़े हों तो निकाल दें।",
      },
      uses: ["egg"],
      fixes: [
        {
          en: "Shell bit stuck? Scoop it out with a larger piece of shell; it works better than fingers.",
          hi: "छिलके का टुकड़ा गिर गया? अंडे के बड़े छिलके से निकालें; उँगलियों से बेहतर निकलता है।",
        },
      ],
    },
    {
      text: {
        en: "Add salt, turmeric and red chilli powder. Whisk with a fork for 30–40 seconds.",
        hi: "नमक, हल्दी और लाल मिर्च पाउडर डालें। काँटे से 30–40 सेकंड फेंटें।",
      },
      uses: ["salt", "turmeric", "red-chilli-powder"],
      timerSec: 40,
      look: { en: "Evenly yellow and a little frothy on top.", hi: "एक-सा पीला और ऊपर थोड़ा झाग।" },
    },
    {
      text: {
        en: "Stir in the onion, tomato, green chilli and coriander.",
        hi: "प्याज़, टमाटर, हरी मिर्च और धनिया मिलाएँ।",
      },
      uses: ["onion", "tomato", "green-chilli", "coriander-leaves"],
    },
    {
      text: {
        en: "Heat the oil in the pan on medium heat for 30 seconds and swirl it to cover the base.",
        hi: "पैन में मध्यम आँच पर 30 सेकंड तेल गरम करें और घुमाकर पूरे तले पर फैलाएँ।",
      },
      uses: ["oil"],
      timerSec: 30,
      look: { en: "A drop of egg sizzles as soon as it touches the pan.", hi: "अंडे की एक बूँद डालते ही छनछनाती है।" },
    },
    {
      text: {
        en: "Pour in the egg mixture and tilt the pan to spread it evenly. Cook without touching until the edges set.",
        hi: "अंडे का मिश्रण डालें और पैन घुमाकर एक-सा फैलाएँ। बिना छुए तब तक पकाएँ जब तक किनारे जम न जाएँ।",
      },
      timerSec: 120,
      look: {
        en: "Edges are firm and the top is almost set, with just a thin wet layer.",
        hi: "किनारे सख़्त हैं और ऊपर का हिस्सा लगभग जम गया है, बस हल्की गीली परत बची है।",
      },
    },
    {
      text: {
        en: "Slide the spatula under it and flip. Cook the other side for 1 minute.",
        hi: "पलटे को नीचे सरकाएँ और ऑमलेट पलट दें। दूसरी तरफ़ 1 मिनट पकाएँ।",
      },
      timerSec: 60,
      safety: {
        en: "For children, elderly people and pregnant women, cook until no runny egg is left.",
        hi: "बच्चों, बुज़ुर्गों और गर्भवती महिलाओं के लिए तब तक पकाएँ जब तक बिल्कुल भी कच्चा अंडा न बचे।",
      },
      fixes: [
        {
          en: "Breaking when you flip? Fold it in half instead. It tastes the same.",
          hi: "पलटते समय टूट रहा है? इसकी जगह आधा मोड़ दें। स्वाद वही रहेगा।",
        },
        { en: "Sticking? The pan wasn't hot enough or needs more oil.", hi: "चिपक रहा है? पैन पूरा गरम नहीं था या तेल कम था।" },
      ],
    },
    {
      text: {
        en: "Slide it onto a plate and serve hot with toast or roti.",
        hi: "प्लेट में सरकाएँ और टोस्ट या रोटी के साथ गरम परोसें।",
      },
    },
  ],
  tags: ["quick"],
  keywords: ["omelette", "omelet", "amlet", "anda", "egg", "masala omelet", "ऑमलेट", "आमलेट"],
};
