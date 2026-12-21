import type { T } from "@/lib/types";

export type Term = { id: string; word: T; meaning: T };

export const GLOSSARY: Term[] = [
  {
    id: "tadka",
    word: { en: "tadka (phodni)", hi: "तड़का (फोडणी)" },
    meaning: {
      en: "Whole spices fried in hot oil or ghee for a few seconds, so their flavour goes into the fat. Poured over a dish or cooked at the start.",
      hi: "गरम तेल या घी में कुछ सेकंड के लिए साबुत मसाले भूनना, ताकि उनका स्वाद तेल में आ जाए। इसे खाने के ऊपर डालते हैं या शुरुआत में पकाते हैं।",
    },
  },
  {
    id: "splutter",
    word: { en: "splutter", hi: "चटकना" },
    meaning: {
      en: "When mustard or cumin seeds pop and crackle in hot oil. It means the oil is hot enough and the seeds are done. Takes 10–20 seconds.",
      hi: "जब राई या जीरा गरम तेल में चट-चट की आवाज़ करके फूटने लगे। इसका मतलब तेल सही गरम है। इसमें 10–20 सेकंड लगते हैं।",
    },
  },
  {
    id: "bhuno",
    word: { en: "bhuno (sauté until oil separates)", hi: "भूनना" },
    meaning: {
      en: "Cook the masala on medium heat, stirring often, until it darkens slightly and oil shows at the edges. This removes the raw taste.",
      hi: "मसाले को मध्यम आँच पर बार-बार चलाते हुए पकाना, जब तक वह थोड़ा गहरा न हो जाए और किनारों पर तेल न दिखने लगे। इससे कच्चापन चला जाता है।",
    },
  },
  {
    id: "simmer",
    word: { en: "simmer", hi: "धीमी आँच पर पकाना" },
    meaning: {
      en: "Cook on low heat so only small bubbles rise gently. Not a rolling boil.",
      hi: "धीमी आँच पर पकाना, ताकि बस छोटे-छोटे बुलबुले धीरे-धीरे उठें। तेज़ उबाल नहीं।",
    },
  },
  {
    id: "whistle",
    word: { en: "whistle (pressure cooker)", hi: "सीटी (प्रेशर कुकर)" },
    meaning: {
      en: "The loud hiss when the cooker's weight lifts to release steam. Recipes count whistles to measure cooking time. Never open the cooker until all pressure has gone by itself.",
      hi: "जब कुकर का वज़न उठकर भाप निकालता है, तब की तेज़ आवाज़। रेसिपी में सीटियाँ गिनकर समय नापते हैं। जब तक प्रेशर अपने आप पूरा न निकल जाए, कुकर कभी न खोलें।",
    },
  },
  {
    id: "translucent",
    word: { en: "translucent", hi: "पारदर्शी / नरम गुलाबी" },
    meaning: {
      en: "Onions turn soft and slightly see-through, before they go brown. Usually 3–4 minutes on medium heat.",
      hi: "प्याज़ नरम और थोड़ा पारदर्शी हो जाता है, भूरा होने से पहले। मध्यम आँच पर आमतौर पर 3–4 मिनट।",
    },
  },
  {
    id: "soak",
    word: { en: "soak", hi: "भिगोना" },
    meaning: {
      en: "Leave grains or pulses in plenty of water before cooking so they cook evenly and faster.",
      hi: "पकाने से पहले अनाज या दाल को भरपूर पानी में रखना, ताकि वह जल्दी और एक-सा पके।",
    },
  },
  {
    id: "rinse",
    word: { en: "rinse", hi: "धोना" },
    meaning: {
      en: "Wash in water, rub gently and pour the water off. Repeat until the water runs almost clear.",
      hi: "पानी में धोकर हल्के से मलना और पानी निकाल देना। तब तक दोहराएँ जब तक पानी लगभग साफ़ न हो जाए।",
    },
  },
];

export const TERM_BY_ID = Object.fromEntries(GLOSSARY.map((t) => [t.id, t]));
