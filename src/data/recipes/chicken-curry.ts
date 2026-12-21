import type { Recipe } from "@/lib/types";

export const chickenCurry: Recipe = {
  slug: "chicken-curry",
  title: { en: "Home-style Chicken Curry", hi: "घर जैसा चिकन करी" },
  description: {
    en: "Chicken in an onion-tomato gravy, the way it's made at home on a Sunday. No cream, no fuss.",
    hi: "प्याज़-टमाटर की ग्रेवी में चिकन, जैसा घर पर रविवार को बनता है। बिना क्रीम, बिना झंझट।",
  },
  region: { en: "North Indian", hi: "उत्तर भारतीय" },
  meal: ["lunch", "dinner"],
  difficulty: 2,
  prepMin: 30,
  cookMin: 45,
  baseServings: 4,
  author: "Phodni Diaries",
  rating: 0,
  ratingCount: 0,
  art: { kind: "bowl", color: "#B5542C", accent: "#3E7B3A" },
  utensils: [
    { en: "Heavy kadhai or pot with a lid", hi: "ढक्कन वाली भारी कढ़ाई या पतीला" },
    { en: "Bowl for marinating", hi: "मैरिनेट करने के लिए कटोरा" },
  ],
  beforeYouStart: [
    { en: "Thinly slice the onions; finely chop the tomatoes", hi: "प्याज़ पतले-पतले काटें; टमाटर बारीक काटें" },
    {
      en: "Keep raw chicken on a separate board and wash your hands after touching it",
      hi: "कच्चे चिकन के लिए अलग चॉपिंग बोर्ड रखें और छूने के बाद हाथ धोएँ",
    },
  ],
  groups: [
    {
      name: { en: "To marinate", hi: "मैरिनेट करने के लिए" },
      items: [
        { ing: "chicken", qty: 500, unit: "g" },
        { ing: "curd", qty: 3, unit: "tbsp" },
        { ing: "turmeric", qty: 0.5, unit: "tsp" },
        { ing: "red-chilli-powder", qty: 1, unit: "tsp" },
        { ing: "salt", qty: 0.5, unit: "tsp" },
      ],
    },
    {
      name: { en: "For the gravy", hi: "ग्रेवी के लिए" },
      items: [
        { ing: "oil", qty: 3, unit: "tbsp" },
        { ing: "bay-leaf", qty: 1, unit: "piece" },
        { ing: "onion", qty: 2, unit: "piece" },
        { ing: "ginger-garlic-paste", qty: 1, unit: "tbsp" },
        { ing: "tomato", qty: 2, unit: "piece" },
        { ing: "coriander-powder", qty: 1.5, unit: "tsp" },
        { ing: "red-chilli-powder", qty: 0.5, unit: "tsp" },
        { ing: "salt", qty: 0.5, unit: "tsp", toTaste: true },
        { ing: "water", qty: 1, unit: "cup" },
        { ing: "garam-masala", qty: 1, unit: "tsp" },
        { ing: "coriander-leaves", qty: 2, unit: "tbsp" },
      ],
    },
  ],
  steps: [
    {
      text: {
        en: "Mix the chicken with curd, turmeric, red chilli powder and salt. Cover and keep it in the fridge for 20 minutes.",
        hi: "चिकन में दही, हल्दी, लाल मिर्च पाउडर और नमक मिलाएँ। ढककर 20 मिनट फ्रिज में रखें।",
      },
      uses: ["chicken", "curd", "turmeric", "red-chilli-powder#0", "salt#0"],
      timerSec: 1200,
      safety: {
        en: "Don't rinse raw chicken under the tap: the splashes spread germs. Cleaned curry cut can be used as it is.",
        hi: "कच्चे चिकन को नल के नीचे न धोएँ: छींटों से कीटाणु फैलते हैं। साफ़ किया हुआ करी कट सीधे इस्तेमाल करें।",
      },
    },
    {
      text: {
        en: "Heat the oil in the kadhai on medium heat. Add the bay leaf, then the onions. Cook, stirring every minute, until deep golden brown.",
        hi: "कढ़ाई में मध्यम आँच पर तेल गरम करें। तेज पत्ता डालें, फिर प्याज़। हर मिनट चलाते हुए गहरा सुनहरा-भूरा होने तक पकाएँ।",
      },
      uses: ["oil", "bay-leaf", "onion"],
      timerSec: 540,
      look: {
        en: "Onions are evenly deep golden, like the colour of tea. Not black.",
        hi: "प्याज़ एक-सा गहरा सुनहरा है, चाय के रंग जैसा। काला नहीं।",
      },
      fixes: [
        {
          en: "Some onion pieces burning? Lower the heat and add 1 tbsp water.",
          hi: "कुछ प्याज़ जल रहे हैं? आँच धीमी करें और 1 बड़ा चम्मच पानी डालें।",
        },
      ],
    },
    {
      text: {
        en: "Add the ginger-garlic paste and stir for 1 minute until the raw smell goes.",
        hi: "अदरक-लहसुन का पेस्ट डालें और 1 मिनट चलाएँ जब तक कच्ची गंध न चली जाए।",
      },
      uses: ["ginger-garlic-paste"],
      timerSec: 60,
    },
    {
      text: {
        en: "Add the tomatoes, coriander powder, red chilli powder and salt. Cook, stirring, until the tomatoes melt and oil separates.",
        hi: "टमाटर, धनिया पाउडर, लाल मिर्च पाउडर और नमक डालें। चलाते हुए पकाएँ जब तक टमाटर घुल न जाएँ और तेल अलग न हो जाए।",
      },
      uses: ["tomato", "coriander-powder", "red-chilli-powder#1", "salt#1"],
      terms: ["bhuno"],
      timerSec: 420,
      look: {
        en: "A thick, dark red paste with oil shining at the edges.",
        hi: "गाढ़ा, गहरा लाल मसाला, किनारों पर तेल चमकता हुआ।",
      },
    },
    {
      text: {
        en: "Add the chicken with all the marinade. Turn the heat up and stir for 5 minutes so every piece is coated.",
        hi: "चिकन को पूरे मैरिनेड के साथ डालें। आँच तेज़ करें और 5 मिनट चलाएँ ताकि हर टुकड़े पर मसाला लग जाए।",
      },
      uses: ["chicken"],
      timerSec: 300,
      look: { en: "Chicken turns from pink to white on the outside.", hi: "चिकन बाहर से गुलाबी से सफ़ेद हो जाता है।" },
      fixes: [
        {
          en: "Curd split into little white bits? It's still safe and tastes fine. Next time add the chicken on medium heat.",
          hi: "दही फटकर सफ़ेद कण बन गए? फिर भी सुरक्षित है और स्वाद ठीक रहेगा। अगली बार चिकन मध्यम आँच पर डालें।",
        },
      ],
    },
    {
      text: {
        en: "Add the water and bring to a boil. Cover, lower the heat and simmer for 20 minutes, stirring once halfway.",
        hi: "पानी डालें और उबाल आने दें। ढककर आँच धीमी करें और 20 मिनट पकाएँ, बीच में एक बार चलाएँ।",
      },
      uses: ["water"],
      terms: ["simmer"],
      timerSec: 1200,
      safety: {
        en: "Check it's cooked: cut the thickest piece to the bone. No pink meat, and the juices run clear.",
        hi: "पका है या नहीं जाँचें: सबसे मोटे टुकड़े को हड्डी तक काटें। अंदर गुलाबी नहीं होना चाहिए और रस साफ़ निकलना चाहिए।",
      },
      fixes: [
        { en: "Gravy too thin? Uncover and boil for 5 more minutes.", hi: "ग्रेवी बहुत पतली? ढक्कन हटाकर 5 मिनट और उबालें।" },
        { en: "Gravy too thick? Add ¼ cup hot water.", hi: "ग्रेवी बहुत गाढ़ी? ¼ कप गरम पानी डालें।" },
      ],
    },
    {
      text: {
        en: "Stir in the garam masala and coriander. Turn off the heat and let it rest, covered, for 5 minutes before serving.",
        hi: "गरम मसाला और हरा धनिया मिलाएँ। आँच बंद करें और परोसने से पहले 5 मिनट ढककर रहने दें।",
      },
      uses: ["garam-masala", "coriander-leaves"],
      timerSec: 300,
    },
  ],
  tags: ["sunday"],
  keywords: ["chicken curry", "murgh curry", "murg", "chicken gravy", "चिकन करी", "मुर्ग करी"],
};
