import { env } from '../config/env.js';
import { INDIA_STATES_CATALOG } from '../data/indiaCatalog.js';

export type RegionalLanguageCode =
  | 'en'
  | 'hi'
  | 'bn'
  | 'pa'
  | 'gu'
  | 'mr'
  | 'ta'
  | 'te'
  | 'kn'
  | 'ml'
  | 'or'
  | 'as';

export interface RegionalLanguageInfo {
  code: RegionalLanguageCode;
  name: string;
  nativeName: string;
}

export interface TranslatedAlertResult {
  languageCode: RegionalLanguageCode;
  languageName: string;
  nativeLanguageName: string;
  englishMessage: string;
  translatedMessage: string;
  translationSource: 'llm' | 'template' | 'english';
}

const LANGUAGES: Record<RegionalLanguageCode, RegionalLanguageInfo> = {
  en: { code: 'en', name: 'English', nativeName: 'English' },
  hi: { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी' },
  bn: { code: 'bn', name: 'Bengali', nativeName: 'বাংলা' },
  pa: { code: 'pa', name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ' },
  gu: { code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી' },
  mr: { code: 'mr', name: 'Marathi', nativeName: 'मराठी' },
  ta: { code: 'ta', name: 'Tamil', nativeName: 'தமிழ்' },
  te: { code: 'te', name: 'Telugu', nativeName: 'తెలుగు' },
  kn: { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ' },
  ml: { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം' },
  or: { code: 'or', name: 'Odia', nativeName: 'ଓଡ଼ିଆ' },
  as: { code: 'as', name: 'Assamese', nativeName: 'অসমীয়া' },
};

const STATE_LANGUAGE_MAP: Record<string, RegionalLanguageCode> = {
  'andhra-pradesh': 'te',
  'arunachal-pradesh': 'en',
  assam: 'as',
  bihar: 'hi',
  chhattisgarh: 'hi',
  goa: 'mr',
  gujarat: 'gu',
  haryana: 'hi',
  'himachal-pradesh': 'hi',
  jharkhand: 'hi',
  karnataka: 'kn',
  kerala: 'ml',
  'madhya-pradesh': 'hi',
  maharashtra: 'mr',
  manipur: 'en',
  meghalaya: 'en',
  mizoram: 'en',
  nagaland: 'en',
  odisha: 'or',
  punjab: 'pa',
  rajasthan: 'hi',
  sikkim: 'en',
  'tamil-nadu': 'ta',
  telangana: 'te',
  tripura: 'bn',
  'uttar-pradesh': 'hi',
  uttarakhand: 'hi',
  'west-bengal': 'bn',
  'andaman-nicobar': 'en',
  chandigarh: 'hi',
  'dadra-nagar-haveli-daman-diu': 'gu',
  delhi: 'hi',
  'jammu-kashmir': 'hi',
  ladakh: 'hi',
  lakshadweep: 'ml',
  puducherry: 'ta',
};

/**
 * Resolves the primary regional language for a target Indian district or state.
 */
export function resolveDistrictLanguage(
  districtIdOrName: string,
  stateName?: string
): RegionalLanguageInfo {
  if (stateName) {
    const normState = stateName.trim().toLowerCase();
    const matchedState = INDIA_STATES_CATALOG.find(
      (s) => s.stateId === normState || s.name.toLowerCase() === normState
    );
    if (matchedState) {
      const code = STATE_LANGUAGE_MAP[matchedState.stateId] ?? 'en';
      return LANGUAGES[code];
    }
  }

  const normDistrict = districtIdOrName.trim().toLowerCase();
  for (const state of INDIA_STATES_CATALOG) {
    const found = state.districts.find(
      (d) =>
        d.districtId.toLowerCase() === normDistrict ||
        d.name.toLowerCase() === normDistrict ||
        d.name.toLowerCase().startsWith(`${normDistrict} (`) ||
        normDistrict.includes(d.name.toLowerCase())
    );
    if (found) {
      const code = STATE_LANGUAGE_MAP[state.stateId] ?? 'en';
      return LANGUAGES[code];
    }
  }

  return LANGUAGES.en;
}

function buildRegionalTemplate(
  lang: RegionalLanguageInfo,
  planId: string,
  districtName: string,
  summary: string,
  approverName: string
): string {
  switch (lang.code) {
    case 'hi':
      return `[विंटरऑप्स स्वीकृत] ${districtName} जिले के लिए योजना ${planId} को ${approverName} द्वारा स्वीकृति दी गई है। राहत दल और आश्रय केंद्र तुरंत सक्रिय करें। विवरण: ${summary}`;
    case 'bn':
      return `[উইন্টারঅপস অনুমোদিত] ${districtName} জেলার জন্য পরিকল্পনা ${planId} অনুমোদন করেছেন ${approverName}। ত্রাণ দল ও আশ্রয়কেন্দ্র অবিলম্বে সক্রিয় করুন। বিবরণ: ${summary}`;
    case 'pa':
      return `[ਵਿੰਟਰਔਪਸ ਮਨਜ਼ੂਰ] ${districtName} ਜ਼ਿਲ੍ਹੇ ਲਈ ਯੋਜਨਾ ${planId} ਨੂੰ ${approverName} ਵੱਲੋਂ ਮਨਜ਼ੂਰੀ ਦਿੱਤੀ ਗਈ ਹੈ। ਰਾਹਤ ਟੀਮਾਂ ਤੁਰੰਤ ਤਾਇਨਾਤ ਕਰੋ। ਵੇਰਵਾ: ${summary}`;
    case 'gu':
      return `[વિન્ટરઓપ્સ મંજૂર] ${districtName} જિલ્લા માટે યોજના ${planId} ને ${approverName} દ્વારા મંજૂરી આપવામાં આવી છે. રાહત ટીમો તાત્કાલિક સક્રિય કરો. વિગત: ${summary}`;
    case 'mr':
      return `[विंटरऑप्स मंजूर] ${districtName} जिल्ह्यासाठी योजना ${planId} ला ${approverName} यांनी मंजुरी दिली आहे. मदत पथके तात्काळ कार्यान्वित करा. तपशील: ${summary}`;
    case 'ta':
      return `[வின்டர்ஆப்ஸ் அனுமதி] ${districtName} மாவட்டத்திற்கான திட்டம் ${planId} ${approverName} அவர்களால் அங்கீகரிக்கப்பட்டது. நிவாரணக் குழுக்களை உடனே அனுப்பவும். விவரம்: ${summary}`;
    case 'te':
      return `[వింటర్‌ఆప్స్ ఆమోదిత] ${districtName} జిల్లాకు సంబంధించిన ప్రణాళిక ${planId} ను ${approverName} ఆమోదించారు. సహాయక బృందాలను వెంటనే పంపండి. వివరాలు: ${summary}`;
    case 'kn':
      return `[ವಿಂಟರ್‌ಆಪ್ಸ್ ಅನುಮೋದಿತ] ${districtName} ಜಿಲ್ಲೆಯ ಯೋಜನೆ ${planId} ಗೆ ${approverName} ಅನುಮೋದನೆ ನೀಡಿದ್ದಾರೆ. ಪರಿಹಾರ ತಂಡಗಳನ್ನು ತಕ್ಷಣ ಸಕ್ರಿಯಗೊಳಿಸಿ. ವಿವರ: ${summary}`;
    case 'ml':
      return `[വിന്റർഓപ്സ് അംഗീകൃതം] ${districtName} ജില്ലയ്ക്കുള്ള പദ്ധതി ${planId} ${approverName} അംഗീകരിച്ചു. ദുരിതാശ്വാസ സംഘങ്ങളെ ഉടൻ വിന്യസിക്കുക. വിവരം: ${summary}`;
    case 'or':
      return `[ୱିଣ୍ଟରଅପ୍ସ ଅନୁମୋଦିତ] ${districtName} ଜିଲ୍ଲା ପାଇଁ ଯୋଜନା ${planId} କୁ ${approverName} ଅନୁମୋଦନ କରିଛନ୍ତି। ରିଲିଫ୍ ଦଳକୁ ତୁରନ୍ତ ସକ୍ରିୟ କରନ୍ତୁ। ବିବରଣୀ: ${summary}`;
    case 'as':
      return `[উইণ্টাৰঅপছ অনুমোদিত] ${districtName} জিলাৰ বাবে পৰিকল্পনা ${planId} ${approverName}-এ অনুমোদন কৰিছে। সাহায্যকাৰী দল তৎক্ষণাত সক্ৰিয় কৰক। বিৱৰণ: ${summary}`;
    default:
      return `[WinterOps APPROVED] Plan ${planId} for ${districtName} approved by ${approverName}. ${summary}`;
  }
}

async function translateWithLlmIfConfigured(
  englishMessage: string,
  lang: RegionalLanguageInfo
): Promise<string | null> {
  const providerMode = process.env.LLM_PROVIDER ?? env.LLM_PROVIDER;
  if (providerMode === 'deterministic' || lang.code === 'en') {
    return null;
  }

  const prompt =
    `Translate the following emergency cold-wave SMS/SNS alert into ${lang.name} (${lang.nativeName}). ` +
    `Preserve all plan IDs, numbers, quantities, temperatures, and proper names accurately. ` +
    `Return ONLY the translated SMS text with no markdown or extra commentary.\n\n` +
    englishMessage;

  if ((providerMode === 'auto' || providerMode === 'gemini') && env.GEMINI_API_KEY) {
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(6000),
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
          }),
        }
      );
      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (text) return text;
      }
    } catch {
      // Fall through to Grok or deterministic template
    }
  }

  if ((providerMode === 'auto' || providerMode === 'grok') && env.GROK_API_KEY) {
    try {
      const res = await fetch('https://api.x.ai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.GROK_API_KEY}`,
        },
        signal: AbortSignal.timeout(6000),
        body: JSON.stringify({
          model: env.GROK_MODEL,
          messages: [
            {
              role: 'system',
              content: 'You translate emergency disaster-response SMS alerts accurately.',
            },
            { role: 'user', content: prompt },
          ],
          temperature: 0.1,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const text = data.choices?.[0]?.message?.content?.trim();
        if (text) return text;
      }
    } catch {
      // Fall through to deterministic template
    }
  }

  return null;
}

/**
 * Translates an outbound WinterOps approval alert into the target district's regional language.
 */
export async function translatePlanAlert(params: {
  planId: string;
  districtId?: string;
  districtName: string;
  stateName?: string;
  summary: string;
  approverName: string;
}): Promise<TranslatedAlertResult> {
  const lang = resolveDistrictLanguage(
    params.districtId ?? params.districtName,
    params.stateName
  );
  const englishMessage = `[WinterOps APPROVED] Plan ${params.planId} for ${params.districtName} approved by ${params.approverName}. ${params.summary}`;

  if (lang.code === 'en') {
    return {
      languageCode: 'en',
      languageName: 'English',
      nativeLanguageName: 'English',
      englishMessage,
      translatedMessage: englishMessage,
      translationSource: 'english',
    };
  }

  const llmTranslated = await translateWithLlmIfConfigured(englishMessage, lang);
  if (llmTranslated) {
    return {
      languageCode: lang.code,
      languageName: lang.name,
      nativeLanguageName: lang.nativeName,
      englishMessage,
      translatedMessage: llmTranslated,
      translationSource: 'llm',
    };
  }

  return {
    languageCode: lang.code,
    languageName: lang.name,
    nativeLanguageName: lang.nativeName,
    englishMessage,
    translatedMessage: buildRegionalTemplate(
      lang,
      params.planId,
      params.districtName,
      params.summary,
      params.approverName
    ),
    translationSource: 'template',
  };
}
