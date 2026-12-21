import type { Recipe } from "@/lib/types";

export const jeeraRice: Recipe = {
  slug: "jeera-rice",
  title: { en: "Jeera Rice", hi: "जीरा राइस" },
  description: {
    en: "Fluffy basmati rice with ghee and cumin. Every grain separate, made in a pot without a cooker.",
    hi: "घी और जीरे वाला खिला-खिला बासमती चावल। हर दाना अलग, बिना कुकर के पतीले में।",
  },
  region: { en: "North Indian", hi: "उत्तर भारतीय" },
  meal: ["lunch", "dinner"],
  difficulty: 1,
  prepMin: 25,
  cookMin: 20,
  baseServings: 3,
  author: "Phodni Diaries",
  rating: 0,
  ratingCount: 0,
  art: { kind: "plate", color: "#F3E6C4", accent: "#6B4E2E" },
  utensils: [
    { en: "Heavy-bottomed pot with a tight lid", hi: "मोटे तले वाला पतीला और कसकर बंद होने वाला ढक्कन" },
    { en: "Strainer", hi: "छलनी" },
    { en: "Fork", hi: "काँटा (फ़ोर्क)" },
  ],
  beforeYouStart: [
    { en: "Measure the rice and water with the same cup", hi: "चावल और पानी एक ही कप से नापें" },
    { en: "Keep the lid ready; you won't open it while the rice cooks", hi: "ढक्कन तैयार रखें; चावल पकते समय उसे नहीं खोलना है" },
  ],
  groups: [
    {
      name: { en: "Ingredients", hi: "सामग्री" },
      items: [
        { ing: "basmati-rice", qty: 1, unit: "cup" },
        { ing: "water", qty: 2, unit: "cup", note: { en: "for cooking", hi: "पकाने के लिए" } },
        { ing: "ghee", qty: 1, unit: "tbsp", sub: { en: "Oil works too", hi: "तेल भी चलेगा" } },
        { ing: "cumin", qty: 1, unit: "tsp" },
        { ing: "bay-leaf", qty: 1, unit: "piece" },
        { ing: "salt", qty: 0.75, unit: "tsp", toTaste: true },
        { ing: "coriander-leaves", qty: 1, unit: "tbsp", optional: true },
      ],
    },
  ],
  steps: [
    {
      text: {
        en: "Rinse the rice 3 times in a bowl of water, swirling gently with your fingers.",
        hi: "चावल को कटोरे में पानी डालकर उँगलियों से हल्के-हल्के घुमाते हुए 3 बार धोएँ।",
      },
      uses: ["basmati-rice"],
      terms: ["rinse"],
      look: { en: "The water turns from cloudy to almost clear.", hi: "पानी धुंधले से लगभग साफ़ हो जाता है।" },
      fixes: [{ en: "Rub gently: hard rubbing breaks the long grains.", hi: "हल्के हाथ से धोएँ: ज़ोर से मलने पर लंबे दाने टूट जाते हैं।" }],
    },
    {
      text: {
        en: "Soak the rice in fresh water for 20 minutes, then drain it in the strainer.",
        hi: "चावल को साफ़ पानी में 20 मिनट भिगोएँ, फिर छलनी में पानी निकाल दें।",
      },
      terms: ["soak"],
      timerSec: 1200,
    },
    {
      text: {
        en: "Heat the ghee in the pot on medium heat. Add cumin and the bay leaf and let the cumin splutter.",
        hi: "पतीले में मध्यम आँच पर घी गरम करें। जीरा और तेज पत्ता डालें और जीरे को चटकने दें।",
      },
      uses: ["ghee", "cumin", "bay-leaf"],
      terms: ["splutter"],
      timerSec: 20,
    },
    {
      text: {
        en: "Add the drained rice and stir gently for 1 minute to coat every grain in ghee.",
        hi: "छना हुआ चावल डालें और 1 मिनट हल्के से चलाएँ ताकि हर दाने पर घी लग जाए।",
      },
      uses: ["basmati-rice"],
      timerSec: 60,
      look: { en: "Grains look glossy and smell toasty.", hi: "दाने चमकदार दिखते हैं और भुनी खुशबू आती है।" },
    },
    {
      text: {
        en: "Add the water and salt and bring to a boil on high heat. Taste the water: it should be slightly salty.",
        hi: "पानी और नमक डालें और तेज़ आँच पर उबाल आने दें। पानी चखें: हल्का नमकीन होना चाहिए।",
      },
      uses: ["water", "salt"],
    },
    {
      text: {
        en: "Cover with the lid, turn the heat to the lowest setting and cook for 12 minutes. Don't open the lid.",
        hi: "ढक्कन लगाएँ, आँच सबसे धीमी करें और 12 मिनट पकाएँ। ढक्कन न खोलें।",
      },
      timerSec: 720,
      fixes: [
        {
          en: "Smell of burning? The heat is too high. Next time use the smallest burner.",
          hi: "जलने की गंध? आँच ज़्यादा है। अगली बार सबसे छोटा बर्नर इस्तेमाल करें।",
        },
      ],
    },
    {
      text: {
        en: "Turn off the heat and leave the pot covered for 5 more minutes.",
        hi: "आँच बंद करें और पतीले को 5 मिनट और ढका रहने दें।",
      },
      timerSec: 300,
    },
    {
      text: {
        en: "Open the lid and fluff the rice gently with a fork. Garnish with coriander if you like.",
        hi: "ढक्कन खोलें और काँटे से चावल को हल्के से खिलाएँ। चाहें तो हरा धनिया डालें।",
      },
      uses: ["coriander-leaves"],
      look: { en: "Grains are separate, long and fully soft.", hi: "दाने अलग-अलग, लंबे और पूरी तरह नरम हैं।" },
      fixes: [
        {
          en: "Rice still hard? Sprinkle 2–3 tbsp hot water, cover and cook on the lowest heat for 5 minutes.",
          hi: "चावल अब भी सख़्त? 2–3 बड़े चम्मच गरम पानी छिड़कें, ढककर सबसे धीमी आँच पर 5 मिनट पकाएँ।",
        },
        {
          en: "Rice mushy? Too much water or too much stirring. Use 1¾ cups water next time.",
          hi: "चावल गीला हो गया? पानी या चलाना ज़्यादा हुआ। अगली बार 1¾ कप पानी लें।",
        },
      ],
    },
  ],
  tags: [],
  keywords: ["jeera rice", "jira rice", "zeera rice", "cumin rice", "jeera pulao", "जीरा चावल"],
};
