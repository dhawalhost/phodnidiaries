import type { Recipe } from "@/lib/types";

export const kandaPoha: Recipe = {
  slug: "kanda-poha",
  title: { en: "Kanda Poha", hi: "कांदा पोहा" },
  description: {
    en: "Maharashtra's favourite breakfast: soft poha with onion, peanuts and a mustard-curry leaf phodni. Ready in 20 minutes.",
    hi: "महाराष्ट्र का पसंदीदा नाश्ता: प्याज़, मूंगफली और राई-करी पत्ते की फोडणी वाला नरम पोहा। 20 मिनट में तैयार।",
  },
  region: { en: "Maharashtrian", hi: "महाराष्ट्रीयन" },
  meal: ["breakfast", "snack"],
  difficulty: 1,
  prepMin: 8,
  cookMin: 12,
  baseServings: 2,
  author: "Phodni Diaries",
  rating: 0,
  ratingCount: 0,
  art: { kind: "plate", color: "#F2C94C", accent: "#3E7B3A" },
  utensils: [
    { en: "Kadhai or wide pan with a lid", hi: "ढक्कन वाली कढ़ाई या चौड़ा पैन" },
    { en: "Strainer (chhalni)", hi: "छलनी" },
  ],
  beforeYouStart: [
    { en: "Use thick poha; thin poha turns mushy", hi: "मोटा पोहा लें; पतला पोहा गीला हो जाता है" },
    { en: "Finely chop the onion, slit the green chillies", hi: "प्याज़ बारीक काटें, हरी मिर्च बीच से चीर लें" },
  ],
  groups: [
    {
      name: { en: "Poha", hi: "पोहा" },
      items: [
        { ing: "poha", qty: 1.5, unit: "cup" },
        { ing: "turmeric", qty: 0.5, unit: "tsp" },
        { ing: "salt", qty: 0.75, unit: "tsp", toTaste: true },
        { ing: "sugar", qty: 1, unit: "tsp", sub: { en: "Skip it if you prefer", hi: "न चाहें तो छोड़ दें" } },
      ],
    },
    {
      name: { en: "For the phodni", hi: "फोडणी के लिए" },
      items: [
        { ing: "oil", qty: 1.5, unit: "tbsp" },
        { ing: "peanuts", qty: 2, unit: "tbsp" },
        { ing: "mustard-seeds", qty: 0.5, unit: "tsp" },
        { ing: "cumin", qty: 0.5, unit: "tsp" },
        { ing: "curry-leaves", qty: 10, unit: "leaves" },
        { ing: "green-chilli", qty: 2, unit: "piece" },
        { ing: "onion", qty: 1, unit: "piece" },
        {
          ing: "potato",
          qty: 0.5,
          unit: "piece",
          optional: true,
          note: { en: "diced small, for batata poha", hi: "छोटे टुकड़ों में, बटाटा पोहे के लिए" },
        },
      ],
    },
    {
      name: { en: "To finish", hi: "आख़िर में" },
      items: [
        { ing: "lemon", qty: 1, unit: "tbsp" },
        { ing: "coriander-leaves", qty: 2, unit: "tbsp" },
      ],
    },
  ],
  steps: [
    {
      text: {
        en: "Put the poha in the strainer and rinse under running water for about 20 seconds, moving it with your fingers. Don't soak it.",
        hi: "पोहे को छलनी में रखकर बहते पानी में लगभग 20 सेकंड उँगलियों से चलाते हुए धोएँ। भिगोकर न रखें।",
      },
      uses: ["poha"],
      terms: ["rinse"],
      timerSec: 20,
    },
    {
      text: {
        en: "Let it drain, then sprinkle turmeric, salt and sugar over it and mix gently with your fingers. Leave it for 5 minutes.",
        hi: "पानी निकलने दें, फिर ऊपर से हल्दी, नमक और चीनी डालकर उँगलियों से हल्के से मिलाएँ। 5 मिनट रहने दें।",
      },
      uses: ["turmeric", "salt", "sugar"],
      timerSec: 300,
      look: {
        en: "A flake presses flat easily between two fingers but isn't mushy.",
        hi: "एक दाना दो उँगलियों के बीच आसानी से दब जाता है, पर गीला नहीं होता।",
      },
      fixes: [
        { en: "Still hard? Sprinkle 1–2 tbsp water and wait 2 more minutes.", hi: "अब भी सख़्त? 1–2 बड़े चम्मच पानी छिड़कें और 2 मिनट रुकें।" },
        { en: "Mushy? It was rinsed too long. It will still taste good.", hi: "गीला हो गया? ज़्यादा देर धुल गया। स्वाद फिर भी अच्छा रहेगा।" },
      ],
    },
    {
      text: {
        en: "Heat the oil in the kadhai on medium heat. Fry the peanuts for about 2 minutes, then lift them out with a spoon and keep aside.",
        hi: "कढ़ाई में मध्यम आँच पर तेल गरम करें। मूंगफली लगभग 2 मिनट तलें, फिर चम्मच से निकालकर अलग रखें।",
      },
      uses: ["oil", "peanuts"],
      timerSec: 120,
      look: { en: "Peanuts turn a shade darker and crunchy.", hi: "मूंगफली थोड़ी गहरी और कुरकुरी हो जाती है।" },
    },
    {
      text: {
        en: "In the same oil, add mustard seeds and let them splutter. Then add cumin, curry leaves and green chillies.",
        hi: "उसी तेल में राई डालें और चटकने दें। फिर जीरा, करी पत्ता और हरी मिर्च डालें।",
      },
      uses: ["mustard-seeds", "cumin", "curry-leaves", "green-chilli"],
      terms: ["tadka", "splutter"],
      timerSec: 30,
      safety: {
        en: "Curry leaves spit in hot oil. Stand back and add them with a spoon.",
        hi: "करी पत्ते गरम तेल में छिटकते हैं। थोड़ा पीछे हटकर चम्मच से डालें।",
      },
    },
    {
      text: {
        en: "Add the onion (and potato, if using). Cook until the onion is translucent.",
        hi: "प्याज़ (और आलू, अगर डाल रहे हैं) डालें। प्याज़ नरम और पारदर्शी होने तक पकाएँ।",
      },
      uses: ["onion", "potato"],
      terms: ["translucent"],
      timerSec: 180,
      fixes: [
        {
          en: "Using potato? Cover and cook 4–5 minutes on low until a knife slides in easily.",
          hi: "आलू डाला है? ढककर धीमी आँच पर 4–5 मिनट पकाएँ, जब तक चाकू आसानी से न घुसे।",
        },
      ],
    },
    {
      text: {
        en: "Add the poha and mix gently on low heat. Cover and let it steam for 2 minutes.",
        hi: "पोहा डालें और धीमी आँच पर हल्के से मिलाएँ। ढककर 2 मिनट भाप में पकने दें।",
      },
      uses: ["poha"],
      timerSec: 120,
      look: { en: "Poha is evenly yellow, hot and soft.", hi: "पोहा एक-सा पीला, गरम और नरम है।" },
    },
    {
      text: {
        en: "Turn off the heat. Add lemon juice, coriander and the fried peanuts, mix once and serve.",
        hi: "आँच बंद करें। नींबू का रस, हरा धनिया और तली मूंगफली डालें, एक बार मिलाएँ और परोसें।",
      },
      uses: ["lemon", "coriander-leaves", "peanuts"],
    },
  ],
  tags: ["quick"],
  keywords: ["poha", "pohe", "kanda pohe", "kande pohe", "batata poha", "पोहा", "पोहे", "कांदे पोहे"],
};
