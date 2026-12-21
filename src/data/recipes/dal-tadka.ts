import type { Recipe } from "@/lib/types";

export const dalTadka: Recipe = {
  slug: "dal-tadka",
  title: { en: "Dal Tadka", hi: "दाल तड़का" },
  description: {
    en: "Everyday toor dal finished with a garlic and cumin tadka. The first dal most families teach.",
    hi: "रोज़ की तूर दाल, लहसुन और जीरे के तड़के के साथ। ज़्यादातर घरों में सिखाई जाने वाली पहली दाल।",
  },
  region: { en: "North Indian", hi: "उत्तर भारतीय" },
  meal: ["lunch", "dinner"],
  difficulty: 1,
  prepMin: 25,
  cookMin: 30,
  baseServings: 4,
  author: "Phodni Diaries",
  rating: 0,
  ratingCount: 0,
  art: { kind: "bowl", color: "#E9B23A", accent: "#B33A2B" },
  utensils: [
    { en: "Pressure cooker (3 litre)", hi: "प्रेशर कुकर (3 लीटर)" },
    { en: "Small kadhai or pan for the tadka", hi: "तड़के के लिए छोटी कढ़ाई या पैन" },
    { en: "Ladle or whisk", hi: "करछी या व्हिस्क" },
  ],
  beforeYouStart: [
    { en: "Rinse the dal and soak it for 20 minutes", hi: "दाल धोकर 20 मिनट भिगो दें" },
    { en: "Finely chop the onion and tomato", hi: "प्याज़ और टमाटर बारीक काट लें" },
    { en: "Thinly slice the garlic and slit the green chilli", hi: "लहसुन पतला काटें और हरी मिर्च बीच से चीर लें" },
  ],
  groups: [
    {
      name: { en: "For the dal", hi: "दाल के लिए" },
      items: [
        { ing: "toor-dal", qty: 1, unit: "cup" },
        { ing: "water", qty: 3, unit: "cup" },
        { ing: "turmeric", qty: 0.5, unit: "tsp" },
        {
          ing: "salt",
          qty: 1,
          unit: "tsp",
          toTaste: true,
          note: { en: "half now, half later", hi: "आधा अभी, आधा बाद में" },
        },
      ],
    },
    {
      name: { en: "For the tadka", hi: "तड़के के लिए" },
      items: [
        { ing: "ghee", qty: 2, unit: "tbsp", sub: { en: "Oil works too", hi: "तेल भी चलेगा" } },
        { ing: "cumin", qty: 1, unit: "tsp" },
        { ing: "hing", qty: 1, unit: "pinch" },
        { ing: "garlic", qty: 4, unit: "clove" },
        { ing: "dry-red-chilli", qty: 2, unit: "piece" },
        { ing: "onion", qty: 1, unit: "piece" },
        { ing: "green-chilli", qty: 1, unit: "piece" },
        { ing: "tomato", qty: 1, unit: "piece" },
        { ing: "red-chilli-powder", qty: 0.5, unit: "tsp" },
        { ing: "coriander-leaves", qty: 2, unit: "tbsp" },
      ],
    },
  ],
  steps: [
    {
      text: {
        en: "Rinse the dal in a bowl of water 2–3 times, rubbing it gently, until the water is almost clear.",
        hi: "दाल को कटोरे में पानी डालकर 2–3 बार हल्के हाथ से मलकर धोएँ, जब तक पानी लगभग साफ़ न हो जाए।",
      },
      uses: ["toor-dal"],
      terms: ["rinse"],
      look: { en: "The water is no longer milky.", hi: "पानी अब दूधिया नहीं दिखता।" },
    },
    {
      text: {
        en: "Put the dal, water, turmeric and half the salt in the pressure cooker. Close the lid, put the whistle on and cook on medium-high heat for 3 whistles.",
        hi: "दाल, पानी, हल्दी और आधा नमक प्रेशर कुकर में डालें। ढक्कन बंद करें, सीटी लगाएँ और तेज़-मध्यम आँच पर 3 सीटी आने तक पकाएँ।",
      },
      uses: ["toor-dal", "water", "turmeric", "salt"],
      whistles: 3,
      terms: ["whistle"],
      look: { en: "About 10–12 minutes for 3 whistles.", hi: "3 सीटी में लगभग 10–12 मिनट लगते हैं।" },
      safety: {
        en: "Never force the lid open. Turn off the heat and wait until the pressure drops by itself (about 10 minutes).",
        hi: "ढक्कन ज़बरदस्ती कभी न खोलें। आँच बंद करें और प्रेशर अपने आप निकलने तक रुकें (लगभग 10 मिनट)।",
      },
    },
    {
      text: {
        en: "Wait for the pressure to drop by itself, about 10 minutes. Then open the cooker and mash the dal with a ladle or whisk until smooth.",
        hi: "प्रेशर अपने आप निकलने दें, लगभग 10 मिनट। फिर कुकर खोलें और करछी या व्हिस्क से दाल को अच्छी तरह घोंट लें।",
      },
      timerSec: 600,
      look: {
        en: "Soft, falling apart, like a thick soup.",
        hi: "नरम, पूरी तरह घुली हुई, गाढ़े सूप जैसी।",
      },
      fixes: [
        { en: "Too thick? Add ½ cup hot water and stir.", hi: "बहुत गाढ़ी? ½ कप गरम पानी डालकर मिलाएँ।" },
        {
          en: "Dal still hard? Close the cooker and give it 1–2 more whistles.",
          hi: "दाल अब भी सख़्त? कुकर बंद करके 1–2 सीटी और लगाएँ।",
        },
      ],
    },
    {
      text: {
        en: "Heat the ghee in the kadhai on medium heat. Add cumin and hing and let them splutter.",
        hi: "कढ़ाई में मध्यम आँच पर घी गरम करें। जीरा और हींग डालें और चटकने दें।",
      },
      uses: ["ghee", "cumin", "hing"],
      terms: ["tadka", "splutter"],
      timerSec: 20,
      look: {
        en: "Cumin darkens a shade and smells nutty, in 10–20 seconds.",
        hi: "10–20 सेकंड में जीरा थोड़ा गहरा हो जाता है और सौंधी खुशबू आती है।",
      },
      fixes: [
        {
          en: "Cumin turned black? It's burnt and will taste bitter. Wipe the pan and start the tadka again.",
          hi: "जीरा काला हो गया? वह जल गया है और कड़वा लगेगा। पैन पोंछकर तड़का दोबारा शुरू करें।",
        },
      ],
    },
    {
      text: {
        en: "Add the garlic and dry red chillies. Fry for about 30 seconds.",
        hi: "लहसुन और सूखी लाल मिर्च डालें। लगभग 30 सेकंड भूनें।",
      },
      uses: ["garlic", "dry-red-chilli"],
      timerSec: 30,
      look: { en: "Garlic turns light golden.", hi: "लहसुन हल्का सुनहरा हो जाता है।" },
      fixes: [
        { en: "Garlic browning too fast? Lower the heat right away.", hi: "लहसुन बहुत जल्दी भूरा हो रहा है? तुरंत आँच धीमी करें।" },
      ],
    },
    {
      text: {
        en: "Add the onion and green chilli. Cook, stirring, until the onion is translucent.",
        hi: "प्याज़ और हरी मिर्च डालें। चलाते हुए पकाएँ जब तक प्याज़ नरम और पारदर्शी न हो जाए।",
      },
      uses: ["onion", "green-chilli"],
      terms: ["translucent"],
      timerSec: 210,
    },
    {
      text: {
        en: "Add the tomato and red chilli powder. Cook until the tomato is soft and mushy and oil shows at the edges.",
        hi: "टमाटर और लाल मिर्च पाउडर डालें। तब तक पकाएँ जब तक टमाटर नरम होकर घुल न जाए और किनारों पर तेल न दिखे।",
      },
      uses: ["tomato", "red-chilli-powder"],
      terms: ["bhuno"],
      timerSec: 240,
      fixes: [
        { en: "Masala sticking to the pan? Add 2 tbsp water and scrape.", hi: "मसाला चिपक रहा है? 2 बड़े चम्मच पानी डालकर खुरचें।" },
      ],
    },
    {
      text: {
        en: "Pour the tadka into the dal. Add the rest of the salt, stir and simmer for 3–4 minutes.",
        hi: "तड़का दाल में डालें। बाकी नमक डालकर मिलाएँ और 3–4 मिनट धीमी आँच पर पकाएँ।",
      },
      uses: ["salt"],
      terms: ["simmer"],
      timerSec: 210,
      look: { en: "Dal bubbles gently and looks glossy.", hi: "दाल धीरे-धीरे उबलती है और चमकदार दिखती है।" },
      fixes: [
        {
          en: "Too salty? Add ½ cup hot water and a squeeze of lemon.",
          hi: "नमक ज़्यादा? ½ कप गरम पानी और थोड़ा नींबू निचोड़ें।",
        },
      ],
    },
    {
      text: {
        en: "Turn off the heat, sprinkle coriander leaves and serve hot with rice or roti.",
        hi: "आँच बंद करें, हरा धनिया छिड़कें और चावल या रोटी के साथ गरम परोसें।",
      },
      uses: ["coriander-leaves"],
    },
  ],
  tags: ["comfort"],
  keywords: ["dal", "daal", "dhal", "tadka", "tarka", "dal fry", "arhar dal", "दाल", "तड़का"],
};
