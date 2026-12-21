import type { Lang, T } from "@/lib/types";

/** Interface strings. Written by hand in both languages, never machine-translated. */
const STRINGS = {
  appName: { en: "Phodni Diaries", hi: "फोडणी डायरीज़" },
  tagline: { en: "Cook it right the first time", hi: "पहली बार में ही सही बनाएँ" },
  searchPlaceholder: { en: "Search dishes or ingredients", hi: "व्यंजन या सामग्री खोजें" },
  whatsInKitchen: { en: "What's in my kitchen?", hi: "मेरी रसोई में क्या है?" },
  whatsInKitchenSub: { en: "Tick what you have, see what you can make", hi: "जो है उस पर टिक करें, देखें क्या बन सकता है" },

  navHome: { en: "Home", hi: "होम" },
  navSearch: { en: "Search", hi: "खोज" },
  navAdd: { en: "Add", hi: "जोड़ें" },
  navSaved: { en: "Saved", hi: "सेव" },
  navProfile: { en: "Profile", hi: "प्रोफ़ाइल" },

  rowQuick: { en: "Ready in 20 minutes", hi: "20 मिनट में तैयार" },
  rowBreakfast: { en: "Breakfast", hi: "नाश्ता" },
  rowBeginner: { en: "Never cooked before? Start here", hi: "पहले कभी नहीं पकाया? यहाँ से शुरू करें" },
  rowProtein: { en: "High protein", hi: "हाई प्रोटीन" },
  rowAll: { en: "All recipes", hi: "सभी रेसिपी" },

  filterVeg: { en: "Veg", hi: "शाकाहारी" },
  filterNonveg: { en: "Non-veg", hi: "मांसाहारी" },
  filterEgg: { en: "Egg", hi: "अंडा" },
  filterJain: { en: "Jain", hi: "जैन" },
  filterNoOG: { en: "No onion-garlic", hi: "बिना प्याज़-लहसुन" },
  filterQuick: { en: "Under 30 min", hi: "30 मिनट से कम" },
  filterBeginner: { en: "Beginner", hi: "शुरुआती" },
  filterProtein: { en: "High protein", hi: "हाई प्रोटीन" },

  min: { en: "min", hi: "मिनट" },
  kcal: { en: "kcal", hi: "कैलोरी" },
  perPerson: { en: "per person", hi: "प्रति व्यक्ति" },
  difficulty1: { en: "Easy", hi: "आसान" },
  difficulty2: { en: "Medium", hi: "मध्यम" },
  difficulty3: { en: "Hard", hi: "कठिन" },
  prep: { en: "Prep", hi: "तैयारी" },
  cook: { en: "Cook", hi: "पकाना" },
  by: { en: "by", hi: "द्वारा" },
  noRatings: { en: "No ratings yet", hi: "अभी कोई रेटिंग नहीं" },

  cookingFor: { en: "Cooking for", hi: "कितने लोगों के लिए" },
  people: { en: "people", hi: "लोग" },
  person: { en: "person", hi: "व्यक्ति" },
  fewer: { en: "Fewer people", hi: "कम लोग" },
  more: { en: "More people", hi: "ज़्यादा लोग" },

  nutrition: { en: "Nutrition", hi: "पोषण" },
  seeFullNutrition: { en: "See full nutrition", hi: "पूरा पोषण देखें" },
  hideFullNutrition: { en: "Hide full nutrition", hi: "पूरा पोषण छिपाएँ" },
  perPersonTab: { en: "Per person", hi: "प्रति व्यक्ति" },
  wholeDishTab: { en: "Whole dish", hi: "पूरी डिश" },
  dailyNeeds: { en: "of daily needs", hi: "दैनिक ज़रूरत का" },
  nutritionNote: {
    en: "Estimated from ingredients using IFCT 2017 and USDA data. Prototype values, being checked. Not medical advice. % uses a reference adult (ICMR-NIN).",
    hi: "सामग्री से IFCT 2017 और USDA डेटा के आधार पर अनुमान। प्रोटोटाइप मान, जाँच जारी है। यह चिकित्सकीय सलाह नहीं है। % एक संदर्भ वयस्क (ICMR-NIN) पर आधारित है।",
  },
  salt_note: {
    en: "Salt is counted at the amount shown.",
    hi: "नमक दिखाई गई मात्रा के हिसाब से गिना गया है।",
  },
  n_kcal: { en: "Calories", hi: "कैलोरी" },
  n_protein: { en: "Protein", hi: "प्रोटीन" },
  n_carbs: { en: "Carbs", hi: "कार्ब्स" },
  n_fat: { en: "Fat", hi: "वसा" },
  n_satFat: { en: "Saturated fat", hi: "संतृप्त वसा" },
  n_fibre: { en: "Fibre", hi: "फ़ाइबर" },
  n_sugar: { en: "Sugar", hi: "शक्कर" },
  n_sodium: { en: "Sodium", hi: "सोडियम" },
  n_iron: { en: "Iron", hi: "आयरन" },
  n_calcium: { en: "Calcium", hi: "कैल्शियम" },
  n_vitC: { en: "Vitamin C", hi: "विटामिन C" },

  b_veg: { en: "Veg", hi: "शाकाहारी" },
  b_egg: { en: "Contains egg", hi: "अंडा है" },
  b_nonveg: { en: "Non-veg", hi: "मांसाहारी" },
  b_jain: { en: "Jain-friendly", hi: "जैन के लिए" },
  b_noOG: { en: "No onion-garlic", hi: "बिना प्याज़-लहसुन" },
  b_vegan: { en: "Vegan", hi: "वीगन" },
  b_protein: { en: "High protein", hi: "हाई प्रोटीन" },
  contains: { en: "Contains", hi: "इसमें है" },
  a_dairy: { en: "dairy", hi: "डेयरी" },
  a_gluten: { en: "gluten", hi: "ग्लूटेन" },
  a_nuts: { en: "nuts", hi: "मेवे" },
  a_peanuts: { en: "peanuts", hi: "मूंगफली" },
  a_egg: { en: "egg", hi: "अंडा" },
  a_sesame: { en: "sesame", hi: "तिल" },
  glutenHingNote: {
    en: "Most hing sold in India contains wheat flour. Use gluten-free hing if needed.",
    hi: "भारत में मिलने वाली ज़्यादातर हींग में गेहूँ का आटा होता है। ज़रूरत हो तो ग्लूटेन-फ़्री हींग लें।",
  },

  ingredients: { en: "Ingredients", hi: "सामग्री" },
  kitchenMeasures: { en: "Spoons & cups", hi: "चम्मच और कप" },
  grams: { en: "Grams", hi: "ग्राम" },
  toTaste: { en: "or to taste", hi: "या स्वादानुसार" },
  optional: { en: "optional", hi: "वैकल्पिक" },
  substitute: { en: "Substitute", hi: "विकल्प" },
  approxNote: { en: "rounded for easy measuring", hi: "नापने में आसानी के लिए गोल किया गया" },
  addToList: { en: "Add ticked items to shopping list", hi: "टिक की गई चीज़ें शॉपिंग लिस्ट में डालें" },
  addedToList: { en: "Added to your shopping list", hi: "शॉपिंग लिस्ट में जोड़ दिया" },
  tickMissing: { en: "Tick anything you don't have", hi: "जो आपके पास नहीं है, उस पर टिक करें" },
  utensils: { en: "Utensils you'll need", hi: "ज़रूरी बर्तन" },
  beforeYouStart: { en: "Before you start", hi: "शुरू करने से पहले" },
  steps: { en: "Steps", hi: "विधि" },
  startCooking: { en: "Start cooking", hi: "पकाना शुरू करें" },
  save: { en: "Save", hi: "सेव करें" },
  saved: { en: "Saved", hi: "सेव किया" },
  share: { en: "Share", hi: "शेयर" },
  ad: { en: "Ad", hi: "विज्ञापन" },
  adPlaceholder: { en: "Ad space (placeholder in the prototype)", hi: "विज्ञापन की जगह (प्रोटोटाइप में खाली)" },
  community: { en: "From the community", hi: "समुदाय से" },
  communitySoon: {
    en: "Ratings, tips and \"I made this\" photos arrive with login in the next update.",
    hi: "रेटिंग, टिप्स और \"मैंने बनाया\" फ़ोटो अगले अपडेट में लॉगिन के साथ आएँगे।",
  },
  suggestEdit: { en: "Suggest an edit", hi: "बदलाव सुझाएँ" },

  step: { en: "Step", hi: "स्टेप" },
  of: { en: "of", hi: "में से" },
  back: { en: "Back", hi: "पीछे" },
  next: { en: "Next", hi: "आगे" },
  finish: { en: "Finish", hi: "पूरा हुआ" },
  exitCook: { en: "Exit cook mode", hi: "कुक मोड बंद करें" },
  youNeed: { en: "You need", hi: "ज़रूरत" },
  shouldLookLike: { en: "It should look like…", hi: "ऐसा दिखना चाहिए…" },
  ifThisHappens: { en: "If this happens…", hi: "अगर ऐसा हो…" },
  safety: { en: "Safety", hi: "सावधानी" },
  startTimer: { en: "Start timer", hi: "टाइमर शुरू करें" },
  pause: { en: "Pause", hi: "रोकें" },
  resume: { en: "Resume", hi: "फिर शुरू" },
  reset: { en: "Reset", hi: "रीसेट" },
  timerDone: { en: "Time's up!", hi: "समय पूरा!" },
  whistles: { en: "Whistles", hi: "सीटियाँ" },
  whistleTarget: { en: "Turn off the heat after", hi: "आँच बंद करें इतनी सीटियों के बाद:" },
  countWhistle: { en: "Heard a whistle", hi: "सीटी सुनी" },
  whistleDone: { en: "That's enough. Turn off the heat now.", hi: "बस। अब आँच बंद कर दें।" },
  screenAwake: { en: "Screen stays on while you cook", hi: "पकाते समय स्क्रीन चालू रहेगी" },
  howDidItTurnOut: { en: "How did it turn out?", hi: "कैसा बना?" },
  thanksRating: { en: "Thanks! Saved on this phone.", hi: "धन्यवाद! इस फ़ोन पर सेव हो गया।" },
  backToRecipe: { en: "Back to recipe", hi: "रेसिपी पर वापस" },
  close: { en: "Close", hi: "बंद करें" },

  searchTitle: { en: "Search", hi: "खोज" },
  results: { en: "results", hi: "नतीजे" },
  result: { en: "result", hi: "नतीजा" },
  noResults: { en: "Nothing found. Try another spelling or fewer filters.", hi: "कुछ नहीं मिला। दूसरी स्पेलिंग या कम फ़िल्टर आज़माएँ।" },
  kitchenTitle: { en: "What's in my kitchen?", hi: "मेरी रसोई में क्या है?" },
  kitchenHint: {
    en: "Tick what you have. Salt, oil and common masalas are assumed.",
    hi: "जो है उस पर टिक करें। नमक, तेल और आम मसाले मान लिए गए हैं।",
  },
  canMakeNow: { en: "You can make this now", hi: "यह अभी बन सकता है" },
  missing: { en: "Missing", hi: "कमी" },

  savedTitle: { en: "Saved recipes", hi: "सेव की गई रेसिपी" },
  savedEmpty: { en: "Tap the heart on any recipe to keep it here.", hi: "किसी भी रेसिपी पर दिल दबाएँ, वह यहाँ दिखेगी।" },
  shoppingList: { en: "Shopping list", hi: "शॉपिंग लिस्ट" },
  shoppingEmpty: { en: "Nothing on your list yet.", hi: "लिस्ट अभी खाली है।" },
  clearList: { en: "Clear list", hi: "लिस्ट साफ़ करें" },
  onThisPhone: { en: "Kept on this phone until you log in.", hi: "लॉगिन करने तक इसी फ़ोन पर रहेगा।" },

  comingNext: { en: "Coming in the next update", hi: "अगले अपडेट में आ रहा है" },
  addTitle: { en: "Add a recipe", hi: "रेसिपी जोड़ें" },
  addSoon: {
    en: "Paste text, snap a photo, or drop a website or video link, and the AI turns it into a recipe page. This screen is being built next.",
    hi: "टेक्स्ट पेस्ट करें, फ़ोटो लें, या वेबसाइट या वीडियो लिंक डालें, और AI उसे रेसिपी पेज में बदल देगा। यह स्क्रीन अगली बनेगी।",
  },
  profileTitle: { en: "Profile", hi: "प्रोफ़ाइल" },
  language: { en: "Language", hi: "भाषा" },
  profileSoon: {
    en: "Login, diet settings and your submissions arrive in the next update.",
    hi: "लॉगिन, डाइट सेटिंग और आपकी भेजी रेसिपी अगले अपडेट में आएँगी।",
  },
  prototypeBadge: { en: "Prototype", hi: "प्रोटोटाइप" },
} satisfies Record<string, T>;

export type StringKey = keyof typeof STRINGS;

export function t(lang: Lang, key: StringKey): string {
  return STRINGS[key][lang];
}

export function tx(lang: Lang, text: T): string {
  return text[lang];
}

/** Path for the same page in a given language. */
export function href(lang: Lang, path = "") {
  return `/${lang}${path}`;
}

export function isLang(v: string): v is Lang {
  return v === "en" || v === "hi";
}
