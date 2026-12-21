import type { Recipe } from "@/lib/types";

export const paneerBhurji: Recipe = {
  slug: "paneer-bhurji",
  title: { en: "Paneer Bhurji", hi: "पनीर भुर्जी" },
  description: {
    en: "Crumbled paneer cooked quickly with onion, tomato and spices. High in protein, done in 20 minutes.",
    hi: "प्याज़, टमाटर और मसालों के साथ जल्दी पकाया हुआ चूरा किया पनीर। प्रोटीन से भरपूर, 20 मिनट में तैयार।",
  },
  region: { en: "Punjabi", hi: "पंजाबी" },
  meal: ["breakfast", "lunch", "dinner"],
  difficulty: 1,
  prepMin: 8,
  cookMin: 12,
  baseServings: 2,
  author: "Phodni Diaries",
  rating: 0,
  ratingCount: 0,
  art: { kind: "pan", color: "#F6E3B4", accent: "#C0392B" },
  utensils: [{ en: "Kadhai or non-stick pan", hi: "कढ़ाई या नॉन-स्टिक पैन" }],
  beforeYouStart: [
    { en: "Crumble the paneer with your fingers into small bits", hi: "पनीर को उँगलियों से छोटे टुकड़ों में मसल लें" },
    { en: "Finely chop the onion, tomato and green chilli; grate the ginger", hi: "प्याज़, टमाटर और हरी मिर्च बारीक काटें; अदरक कद्दूकस करें" },
  ],
  groups: [
    {
      name: { en: "Ingredients", hi: "सामग्री" },
      items: [
        { ing: "paneer", qty: 200, unit: "g", sub: { en: "Firm tofu for a vegan version", hi: "वीगन के लिए सख़्त टोफ़ू" } },
        { ing: "oil", qty: 1, unit: "tbsp" },
        { ing: "butter", qty: 1, unit: "tbsp", optional: true, note: { en: "for richness", hi: "ज़्यादा स्वाद के लिए" } },
        { ing: "cumin", qty: 0.5, unit: "tsp" },
        { ing: "onion", qty: 1, unit: "piece" },
        { ing: "green-chilli", qty: 1, unit: "piece" },
        { ing: "ginger", qty: 0.5, unit: "inch" },
        { ing: "tomato", qty: 1, unit: "piece" },
        { ing: "capsicum", qty: 0.5, unit: "piece", optional: true },
        { ing: "turmeric", qty: 0.25, unit: "tsp" },
        { ing: "red-chilli-powder", qty: 0.5, unit: "tsp" },
        { ing: "garam-masala", qty: 0.5, unit: "tsp" },
        { ing: "salt", qty: 0.5, unit: "tsp", toTaste: true },
        { ing: "coriander-leaves", qty: 2, unit: "tbsp" },
      ],
    },
  ],
  steps: [
    {
      text: {
        en: "Heat the oil (and butter, if using) in the pan on medium heat. Add cumin and let it splutter.",
        hi: "पैन में मध्यम आँच पर तेल (और मक्खन, अगर डाल रहे हैं) गरम करें। जीरा डालें और चटकने दें।",
      },
      uses: ["oil", "butter", "cumin"],
      terms: ["splutter"],
      timerSec: 20,
    },
    {
      text: {
        en: "Add the onion and cook until translucent.",
        hi: "प्याज़ डालें और नरम-पारदर्शी होने तक पकाएँ।",
      },
      uses: ["onion"],
      terms: ["translucent"],
      timerSec: 180,
    },
    {
      text: {
        en: "Add the green chilli, ginger and capsicum (if using). Cook for 1 minute.",
        hi: "हरी मिर्च, अदरक और शिमला मिर्च (अगर डाल रहे हैं) डालें। 1 मिनट पकाएँ।",
      },
      uses: ["green-chilli", "ginger", "capsicum"],
      timerSec: 60,
    },
    {
      text: {
        en: "Add the tomato, turmeric, red chilli powder and salt. Cook until the tomato is soft and oil shows at the edges.",
        hi: "टमाटर, हल्दी, लाल मिर्च पाउडर और नमक डालें। टमाटर नरम होने और किनारों पर तेल दिखने तक पकाएँ।",
      },
      uses: ["tomato", "turmeric", "red-chilli-powder", "salt"],
      terms: ["bhuno"],
      timerSec: 240,
      fixes: [{ en: "Masala sticking? Add 1–2 tbsp water.", hi: "मसाला चिपक रहा है? 1–2 बड़े चम्मच पानी डालें।" }],
    },
    {
      text: {
        en: "Add the crumbled paneer and garam masala. Mix gently and cook for just 2 minutes.",
        hi: "चूरा किया पनीर और गरम मसाला डालें। हल्के से मिलाएँ और बस 2 मिनट पकाएँ।",
      },
      uses: ["paneer", "garam-masala"],
      timerSec: 120,
      look: { en: "Paneer is hot and coated in masala, still soft.", hi: "पनीर गरम है, मसाले में लिपटा है और अब भी नरम है।" },
      fixes: [
        { en: "Looks dry? Add 2 tbsp milk or water.", hi: "सूखा लग रहा है? 2 बड़े चम्मच दूध या पानी डालें।" },
        {
          en: "Paneer rubbery? It cooked too long. Next time take it off the heat after 2 minutes.",
          hi: "पनीर रबड़ जैसा हो गया? ज़्यादा पक गया। अगली बार 2 मिनट बाद आँच से उतार लें।",
        },
      ],
    },
    {
      text: {
        en: "Turn off the heat, add coriander and serve with roti, pav or toast.",
        hi: "आँच बंद करें, हरा धनिया डालें और रोटी, पाव या टोस्ट के साथ परोसें।",
      },
      uses: ["coriander-leaves"],
    },
  ],
  tags: ["quick"],
  keywords: ["paneer bhurji", "panir bhurji", "bhurjee", "scrambled paneer", "पनीर भुर्जी"],
};
