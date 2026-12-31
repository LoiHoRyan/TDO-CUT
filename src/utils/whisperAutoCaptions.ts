import {
  TimelineClip,
  createDefaultClip,
  isImageMediaClip,
  parseSrtToTextClips,
} from './timelineEngine';
import { toSafeMediaUrl } from './videoCompat';
import {
  AI_PROVIDER_CATALOG,
  GEMINI_MODEL_CASCADE,
  loadAiVaultConfig,
  normalizeGeminiModelId,
  persistGeminiRuntimeDiscovery,
  type AiProviderId,
} from './aiAgentEngine';
import {
  GEMINI_LIVE_MODELS,
  isGeminiLiveModel,
  runGeminiLiveWithCascade,
} from './geminiLiveClient';
import { transcribeViaLocalPythonFasterWhisper } from './localDesktopEngine';
import { fetchCloudApi } from '../lib/apiBase';

export interface TranscribedSubtitleSegment {
  text: string;
  translatedText?: string;
  startTime: number;
  duration: number;
}

export interface WhisperLanguageOption {
  code: string;
  label: string;
  whisperLang?: string;
}

// 99 core Whisper languages + 144 additional world/regional languages (243 total)
const CORE_WHISPER_LANGS: Array<[string, string, string]> = [
  ['vi', 'Tiếng Việt (Vietnamese)', 'vietnamese'],
  ['en', 'English (Tiếng Anh)', 'english'],
  ['zh', '中文 (Chinese / Mandarin)', 'chinese'],
  ['ja', '日本語 (Japanese)', 'japanese'],
  ['ko', '한국어 (Korean)', 'korean'],
  ['fr', 'Français (French)', 'french'],
  ['de', 'Deutsch (German)', 'german'],
  ['es', 'Español (Spanish)', 'spanish'],
  ['pt', 'Português (Portuguese)', 'portuguese'],
  ['ru', 'Русский (Russian)', 'russian'],
  ['th', 'ไทย (Thai)', 'thai'],
  ['id', 'Bahasa Indonesia (Indonesian)', 'indonesian'],
  ['ms', 'Bahasa Melayu (Malay)', 'malay'],
  ['hi', 'हिन्दी (Hindi)', 'hindi'],
  ['ar', 'العربية (Arabic)', 'arabic'],
  ['it', 'Italiano (Italian)', 'italian'],
  ['nl', 'Nederlands (Dutch)', 'dutch'],
  ['pl', 'Polski (Polish)', 'polish'],
  ['tr', 'Türkçe (Turkish)', 'turkish'],
  ['uk', 'Українська (Ukrainian)', 'ukrainian'],
  ['sv', 'Svenska (Swedish)', 'swedish'],
  ['no', 'Norsk (Norwegian)', 'norwegian'],
  ['da', 'Dansk (Danish)', 'danish'],
  ['fi', 'Suomi (Finnish)', 'finnish'],
  ['cs', 'Čeština (Czech)', 'czech'],
  ['el', 'Ελληνικά (Greek)', 'greek'],
  ['he', 'עברית (Hebrew)', 'hebrew'],
  ['hu', 'Magyar (Hungarian)', 'hungarian'],
  ['ro', 'Română (Romanian)', 'romanian'],
  ['sk', 'Slovenčina (Slovak)', 'slovak'],
  ['bg', 'Български (Bulgarian)', 'bulgarian'],
  ['hr', 'Hrvatski (Croatian)', 'croatian'],
  ['sr', 'Српски (Serbian)', 'serbian'],
  ['sl', 'Slovenščina (Slovenian)', 'slovenian'],
  ['lt', 'Lietuvių (Lithuanian)', 'lithuanian'],
  ['lv', 'Latviešu (Latvian)', 'latvian'],
  ['et', 'Eesti (Estonian)', 'estonian'],
  ['tl', 'Tagalog / Filipino', 'tagalog'],
  ['km', 'ភាសាខ្មែរ (Khmer)', 'khmer'],
  ['lo', 'ລາວ (Lao)', 'lao'],
  ['my', 'မြန်မာ (Myanmar / Burmese)', 'myanmar'],
  ['bn', 'বাংলা (Bengali)', 'bengali'],
  ['ta', 'தமிழ் (Tamil)', 'tamil'],
  ['te', 'తెలుగు (Telugu)', 'telugu'],
  ['mr', 'मराठी (Marathi)', 'marathi'],
  ['gu', 'ગુજરાતી (Gujarati)', 'gujarati'],
  ['kn', 'ಕನ್ನಡ (Kannada)', 'kannada'],
  ['ml', 'മലയാളം (Malayalam)', 'malayalam'],
  ['pa', 'ਪੰਜਾਬੀ (Punjabi)', 'punjabi'],
  ['ur', 'اردو (Urdu)', 'urdu'],
  ['fa', 'فارسی (Persian)', 'persian'],
  ['ne', 'नेपाली (Nepali)', 'nepali'],
  ['si', 'සිංහල (Sinhala)', 'sinhala'],
  ['sw', 'Kiswahili (Swahili)', 'swahili'],
  ['af', 'Afrikaans', 'afrikaans'],
  ['am', 'አማርኛ (Amharic)', 'amharic'],
  ['az', 'Azərbaycan (Azerbaijani)', 'azerbaijani'],
  ['be', 'Беларуская (Belarusian)', 'belarusian'],
  ['bs', 'Bosanski (Bosnian)', 'bosnian'],
  ['ca', 'Català (Catalan)', 'catalan'],
  ['cy', 'Cymraeg (Welsh)', 'welsh'],
  ['eu', 'Euskara (Basque)', 'basque'],
  ['gl', 'Galego (Galician)', 'galician'],
  ['ka', 'ქართული (Georgian)', 'georgian'],
  ['hy', 'Հայերեն (Armenian)', 'armenian'],
  ['is', 'Íslenska (Icelandic)', 'icelandic'],
  ['jw', 'Basa Jawa (Javanese)', 'javanese'],
  ['kk', 'Қазақша (Kazakh)', 'kazakh'],
  ['uz', "O'zbek (Uzbek)", 'uzbek'],
  ['tg', 'Тоҷикӣ (Tajik)', 'tajik'],
  ['tk', 'Türkmen (Turkmen)', 'turkmen'],
  ['mn', 'Монгол (Mongolian)', 'mongolian'],
  ['bo', 'བོད་ཡིག (Tibetan)', 'tibetan'],
  ['mk', 'Македонски (Macedonian)', 'macedonian'],
  ['sq', 'Shqip (Albanian)', 'albanian'],
  ['mt', 'Malti (Maltese)', 'maltese'],
  ['lb', 'Lëtzebuergesch (Luxembourgish)', 'luxembourgish'],
  ['ga', 'Gaeilge (Irish)', 'irish'],
  ['gd', 'Gàidhlig (Scottish Gaelic)', 'scottish gaelic'],
  ['br', 'Brezhoneg (Breton)', 'breton'],
  ['fo', 'Føroyskt (Faroese)', 'faroese'],
  ['oc', 'Occitan', 'occitan'],
  ['la', 'Latina (Latin)', 'latin'],
  ['sa', 'संस्कृतम् (Sanskrit)', 'sanskrit'],
  ['ps', 'پښتو (Pashto)', 'pashto'],
  ['sd', 'سنڌي (Sindhi)', 'sindhi'],
  ['as', 'অসমীয়া (Assamese)', 'assamese'],
  ['so', 'Soomaali (Somali)', 'somali'],
  ['ha', 'Hausa', 'hausa'],
  ['yo', 'Yorùbá', 'yoruba'],
  ['sn', 'chiShona (Shona)', 'shona'],
  ['mg', 'Malagasy', 'malagasy'],
  ['mi', 'Te Reo Māori (Maori)', 'maori'],
  ['haw', 'ʻŌlelo Hawaiʻi (Hawaiian)', 'hawaiian'],
  ['ht', 'Kreyòl Ayisyen (Haitian Creole)', 'haitian creole'],
  ['yi', 'ייִדיש (Yiddish)', 'yiddish'],
  ['ln', 'Lingála (Lingala)', 'lingala'],
  ['su', 'Basa Sunda (Sundanese)', 'sundanese'],
  ['ba', 'Башҡортса (Bashkir)', 'bashkir'],
  ['tt', 'Татарча (Tatar)', 'tatar'],
];

const EXTRA_WORLD_LANGS: Array<[string, string]> = [
  ['yue', '粵語 (Cantonese)'], ['wuu', '吳語 (Wu Chinese)'], ['nan', '閩南語 (Min Nan / Hokkien)'],
  ['hak', '客家話 (Hakka)'], ['zh-tw', '繁體中文 (Traditional Chinese)'], ['en-us', 'English (US)'],
  ['en-gb', 'English (UK)'], ['en-au', 'English (Australia)'], ['es-mx', 'Español (México)'],
  ['es-ar', 'Español (Argentina)'], ['pt-br', 'Português (Brasil)'], ['fr-ca', 'Français (Canada)'],
  ['de-at', 'Deutsch (Österreich)'], ['de-ch', 'Deutsch (Schweiz)'], ['ar-eg', 'العربية (Egypt)'],
  ['ar-sa', 'العربية (Saudi Arabia)'], ['ceb', 'Cebuano'], ['ilo', 'Ilokano'], ['hil', 'Hiligaynon'],
  ['war', 'Waray'], ['bik', 'Bikol'], ['pam', 'Kapampangan'], ['pag', 'Pangasinan'],
  ['ace', 'Acèh (Acehnese)'], ['ban', 'Basa Bali (Balinese)'], ['bjn', 'Banjar'], ['bug', 'Basa Ugi (Buginese)'],
  ['mad', 'Madhurâ (Madurese)'], ['min', 'Baso Minangkabau'], ['nia', 'Li Niha (Nias)'], ['sas', 'Base Sasak'],
  ['tet', 'Tetun (Tetum)'], ['tpi', 'Tok Pisin'], ['fj', 'Na Vosa Vakaviti (Fijian)'], ['sm', 'Gagana Samoa (Samoan)'],
  ['to', 'Lea Faka-Tonga (Tongan)'], ['ty', 'Reo Tahiti (Tahitian)'], ['ch', 'Chamoru (Chamorro)'],
  ['mh', 'Kajin M̧ajeļ (Marshallese)'], ['pau', 'a tekoi er a Belau (Palauan)'], ['na', 'Dorerin Naoero (Nauruan)'],
  ['tvl', 'Te Ggana Tuvalu (Tuvaluan)'], ['gil', 'Taetae ni Kiribati'], ['bi', 'Bislama'],
  ['hmn', 'Hmoob (Hmong)'], ['ium', 'Iu Mien'], ['mnw', 'ဘာသာမန် (Mon)'], ['shn', 'ၵႂၢမ်းတႆး (Shan)'],
  ['kar', 'Karen (Sgaw)'], ['kac', 'Jingpho (Kachin)'], ['lus', 'Mizo'], ['mni', 'Meitei (Manipuri)'],
  ['brx', 'Bodo'], ['sat', 'Santali'], ['mai', 'Maithili'], ['bho', 'Bhojpuri'], ['mag', 'Magahi'],
  ['awa', 'Awadhi'], ['hne', 'Chhattisgarhi'], ['raj', 'Rajasthani'], ['mar', 'Marwari'],
  ['bgc', 'Haryanvi'], ['ks', 'कॉशुर (Kashmiri)'], ['doi', 'डोगरी (Dogri)'], ['kok', 'कोंकणी (Konkani)'],
  ['tcy', 'ತುಳು (Tulu)'], ['dv', 'ދިވެހި (Dhivehi)'], ['dz', 'རྫོང་ཁ (Dzongkha)'], ['ug', 'ئۇيغۇرچە (Uyghur)'],
  ['ky', 'Кыргызча (Kyrgyz)'], ['crh', 'Qırımtatarca (Crimean Tatar)'], ['sah', 'Саха тыла (Sakha/Yakut)'],
  ['tyv', 'Тыва дыл (Tuvan)'], ['xal', 'Хальмг (Kalmyk)'], ['bua', 'Буряад (Buryat)'],
  ['cv', 'Чӑвашла (Chuvash)'], ['udm', 'Удмурт (Udmurt)'], ['kv', 'Коми (Komi)'], ['mhr', 'Марий (Mari)'],
  ['myv', 'Эрзянь (Erzya)'], ['mdf', 'Мокшень (Moksha)'], ['ce', 'Нохчийн (Chechen)'], ['av', 'Авар (Avar)'],
  ['lez', 'Лезги (Lezgian)'], ['os', 'Ирон (Ossetian)'], ['ab', 'Аҧсуа (Abkhaz)'], ['kbd', 'Къэбэрдей (Kabardian)'],
  ['ady', 'Адыгабзэ (Adyghe)'], ['ku', 'Kurdî (Kurmanji)'], ['ckb', 'کوردی (Sorani)'], ['zza', 'Zazaki'],
  ['bal', 'بلوچی (Balochi)'], ['prs', 'دری (Dari)'], ['ug-latn', 'Uyghur (Latin)'], ['arc', 'ܐܪܡܝܐ (Aramaic)'],
  ['syr', 'ܣܘܪܝܝܐ (Syriac)'], ['ti', 'ትግርኛ (Tigrinya)'], ['om', 'Afaan Oromoo (Oromo)'], ['aa', 'Qafar af (Afar)'],
  ['ss', 'siSwati (Swazi)'], ['st', 'Sesotho (Southern Sotho)'], ['tn', 'Setswana (Tswana)'], ['ts', 'Xitsonga'],
  ['ve', 'Tshivenda'], ['xh', 'isiXhosa'], ['zu', 'isiZulu'], ['nr', 'isiNdebele'], ['ny', 'Chichewa'],
  ['rw', 'Kinyarwanda'], ['rn', 'Kirundi'], ['lg', 'Luganda'], ['nyn', 'Runyankole'], ['ki', 'Gĩkũyũ (Kikuyu)'],
  ['kam', 'Kikamba'], ['luo', 'Dholuo'], ['mas', 'Maa (Maasai)'], ['bem', 'Chibemba'], ['loz', 'Silozi'],
  ['tum', 'Chitumbuka'], ['kg', 'Kikongo'], ['lua', 'Tshiluba'], ['wo', 'Wolof'], ['ff', 'Fulfulde (Fula)'],
  ['bm', 'Bamanankan (Bambara)'], ['dyu', 'Julakan (Dyula)'], ['ee', 'Eʋegbe (Ewe)'], ['tw', 'Twi'],
  ['ak', 'Akan'], ['ig', 'Asụsụ Igbo (Igbo)'], ['efi', 'Efik'], ['ibb', 'Ibibio'], ['fon', 'Fɔngbè (Fon)'],
  ['mos', 'Mooré'], ['sg', 'Sängö'], ['kmb', 'Kimbundu'], ['umb', 'Umbundu'], ['her', 'Otjiherero'],
  ['ng', 'Oshindonga'], ['kj', 'Oshikwanyama'], ['qu', 'Runasimi (Quechua)'], ['ay', 'Aymar aru (Aymara)'],
  ['gn', "Avañe'ẽ (Guarani)"], ['nah', 'Nāhuatl'], ['yua', 'Maaya t’aan (Yucatec Maya)'], ['pap', 'Papiamentu'],
  ['srn', 'Sranan Tongo'], ['jam', 'Patois (Jamaican)'], ['chr', 'ᏣᎳᎩ (Cherokee)'], ['nv', 'Diné bizaad (Navajo)'],
  ['iu', 'ᐃᓄᒃᑎᑐᑦ (Inuktitut)'], ['kl', 'Kalaallisut (Greenlandic)'], ['ik', 'Iñupiaq'], ['cr', 'ᓀᐦᐃᔭᐍᐏᐣ (Cree)'],
  ['oj', 'ᐊᓂᔑᓈᐯᒧᐎᓐ (Ojibwe)'], ['eo', 'Esperanto'], ['ia', 'Interlingua'], ['ie', 'Interlingue'],
  ['vo', 'Volapük'], ['io', 'Ido'], ['fy', 'Frysk (Western Frisian)'], ['li', 'Lèmburgs (Limburgish)'],
  ['nds', 'Plattdüütsch (Low German)'], ['gsw', 'Schwyzerdütsch (Swiss German)'], ['bar', 'Boarisch (Bavarian)'],
  ['ksh', 'Kölsch (Ripuarian)'], ['pdc', 'Pennsilfaanisch Deitsch'], ['sc', 'Sardu (Sardinian)'],
  ['co', 'Corsu (Corsican)'], ['scn', 'Sicilianu (Sicilian)'], ['nap', 'Nnapulitano (Neapolitan)'],
  ['vec', 'Vèneto (Venetian)'], ['lmo', 'Lombard'], ['pms', 'Piemontèis'], ['fur', 'Furlan (Friulian)'],
  ['rm', 'Rumantsch (Romansh)'], ['ast', 'Asturianu'], ['an', 'Aragonés'], ['ext', 'Estremeñu'],
  ['mwl', 'Mirandês'], ['gv', 'Gaelg (Manx)'], ['kw', 'Kernewek (Cornish)'], ['se', 'Davvisámegiella (Northern Sami)'],
  ['sma', 'Åarjelsaemien (Southern Sami)'], ['smj', 'Julevsámegiella'], ['smn', 'Anarâškielâ'],
  ['vep', 'Vepsän'], ['vro', 'Võro'], ['liv', 'Līvõ kēļ (Livonian)'], ['hsb', 'Hornjoserbšćina (Upper Sorbian)'],
  ['dsb', 'Dolnoserbšćina (Lower Sorbian)'], ['csb', 'Kaszëbsczi (Kashubian)'], ['szl', 'Ślōnski (Silesian)'],
  ['rue', 'Русиньскый (Rusyn)'], ['rup', 'Armãneashti (Aromanian)'], ['gag', 'Gagauz'], ['krc', 'Къарачай-Малкъар'],
  ['kum', 'Къумукъ (Kumyk)'], ['nog', 'Ногай (Nogai)'], ['kjh', 'Хакас (Khakas)'], ['alt', 'Алтай (Altai)'],
];

export const WHISPER_243_LANGUAGES: WhisperLanguageOption[] = [
  { code: 'auto', label: 'Tự động nhận diện (Auto Detect)' },
  ...CORE_WHISPER_LANGS.map(([code, label, whisperLang]) => ({ code, label, whisperLang })),
  ...EXTRA_WORLD_LANGS.map(([code, label]) => ({
    code,
    label,
    whisperLang: code.split('-')[0] === 'en' ? 'english' : code.split('-')[0] === 'zh' ? 'chinese' : code.split('-')[0] === 'es' ? 'spanish' : code.split('-')[0] === 'pt' ? 'portuguese' : code.split('-')[0] === 'fr' ? 'french' : code.split('-')[0] === 'de' ? 'german' : code.split('-')[0] === 'ar' ? 'arabic' : undefined,
  })),
].slice(0, 244); // Auto + 243 languages

export interface WhisperTranscribeOptions {
  language?: string;
  isMobile?: boolean;
  accuracyMode?: 'fast' | 'accurate';
  whisperModelSize?: 'auto' | 'tiny' | 'base' | 'small';
  engineMode?: 'auto' | 'cloud' | 'live' | 'local';
  bilingual?: boolean;
  translateToLang?: string;
  signal?: AbortSignal;
  onProgress?: (pct: number, message: string) => void;
}

function createCombinedAbortSignal(timeoutMs: number, external?: AbortSignal): { signal: AbortSignal; cleanup: () => void } {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(new Error(`Request timed out (${timeoutMs}ms)`)), timeoutMs);
  const onExt = () => ctrl.abort(new Error('CANCELLED_BY_USER'));
  if (external) {
    if (external.aborted) {
      clearTimeout(timer);
      ctrl.abort(new Error('CANCELLED_BY_USER'));
    } else {
      external.addEventListener('abort', onExt, { once: true });
    }
  }
  return {
    signal: ctrl.signal,
    cleanup: () => {
      clearTimeout(timer);
      external?.removeEventListener('abort', onExt);
    },
  };
}

let cachedPipelinePromise: Promise<any> | null = null;
let cachedModelId: string | null = null;

export async function extractTimelineAudio16kHzMono(
  clips: TimelineClip[],
  onProgress?: (pct: number, message: string) => void,
  signal?: AbortSignal
): Promise<{ audio: Float32Array; startTimeOffset: number; durationSec: number }> {
  if (signal?.aborted) {
    throw new Error('CANCELLED_BY_USER');
  }
  const activeAudioClips = clips.filter(
    (c) =>
      !c.disabled &&
      !c.muted &&
      !c.isFrozenFrame &&
      !c.motifConfig &&
      !c.vfx3dConfig &&
      !isImageMediaClip(c) &&
      (c.volume ?? 100) > 0 &&
      Boolean(c.mediaUrl) &&
      (c.trackIndex === 0 || c.trackIndex === 1 || c.trackIndex === 3 || c.trackIndex >= 4) &&
      c.trackIndex !== 7 &&
      !c.id.startsWith('tts-aud-') &&
      !c.id.startsWith('tts-note-aud-') &&
      !c.subtitleText &&
      !c.stickerEmoji
  );

  if (activeAudioClips.length === 0) {
    throw new Error('Không tìm thấy clip có âm thanh trên Timeline.');
  }

  const minStart = Math.min(...activeAudioClips.map((c) => c.startTime));
  const maxEnd = Math.max(...activeAudioClips.map((c) => c.startTime + c.duration));
  const spanSec = Math.max(0.5, maxEnd - minStart);
  const sampleRate = 16000;
  const totalSamples = Math.max(sampleRate, Math.ceil(spanSec * sampleRate));

  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;

  if (!OfflineCtx) {
    throw new Error('Trình duyệt không hỗ trợ OfflineAudioContext.');
  }

  onProgress?.(10, 'Đang tách âm thanh 16kHz từ video...');

  const offlineCtx = new OfflineCtx(1, totalSamples, sampleRate);
  const decodedCache = new Map<string, AudioBuffer | null>();
  let scheduledCount = 0;

  for (let i = 0; i < activeAudioClips.length; i++) {
    if (signal?.aborted) {
      throw new Error('CANCELLED_BY_USER');
    }
    const clip = activeAudioClips[i];
    if (!clip.mediaUrl) continue;

    let decoded = decodedCache.get(clip.mediaUrl);
    if (decoded === undefined) {
      const safeMediaUrl = toSafeMediaUrl(clip.mediaUrl);
      if (!safeMediaUrl) {
        decoded = null;
      } else {
        try {
          const resp = await fetch(safeMediaUrl, signal ? { signal } : undefined);
          if (!resp.ok) {
            throw new Error(`HTTP ${resp.status}`);
          }
          const ab = await resp.arrayBuffer();
          decoded = await offlineCtx.decodeAudioData(ab);
        } catch {
          if (signal?.aborted) {
            throw new Error('CANCELLED_BY_USER');
          }
          decoded = null;
        }
      }
      decodedCache.set(clip.mediaUrl, decoded);
    }

    if (!decoded) continue;

    const src = offlineCtx.createBufferSource();
    src.buffer = decoded;
    const spd = Math.max(0.25, Math.min(4.0, clip.speed || 1.0));
    src.playbackRate.value = spd;

    const gain = offlineCtx.createGain();
    gain.gain.value = Math.max(0, Math.min(2, (clip.volume ?? 100) / 100));
    src.connect(gain);
    gain.connect(offlineCtx.destination);

    const relStart = Math.max(0, clip.startTime - minStart);
    const sourceIn = Math.max(0, Math.min(Math.max(0, decoded.duration - 0.05), clip.sourceIn || 0));
    const playDur = Math.max(0.05, Math.min(clip.duration * spd, decoded.duration - sourceIn));

    try {
      src.start(relStart, sourceIn, playDur);
      scheduledCount++;
    } catch {
      // Ignore out-of-range sourceIn
    }
  }

  if (scheduledCount === 0) {
    throw new Error('Video không có luồng âm thanh hợp lệ để nhận diện.');
  }

  const rendered = await offlineCtx.startRendering();
  if (signal?.aborted) {
    throw new Error('CANCELLED_BY_USER');
  }
  const channelData = rendered.getChannelData(0);

  let peak = 0;
  for (let i = 0; i < channelData.length; i += 16) {
    const v = Math.abs(channelData[i]);
    if (v > peak) peak = v;
  }
  if (peak < 0.0001) {
    for (let i = 0; i < channelData.length; i++) {
      const v = Math.abs(channelData[i]);
      if (v > peak) peak = v;
      if (peak >= 0.0001) break;
    }
  }
  if (peak < 0.0001) {
    throw new Error('Âm thanh quá nhỏ hoặc bị tắt tiếng, không thể nhận diện giọng nói.');
  }
  // Normalize very quiet recordings so fixed-25s slicing and Whisper/Cloud STT never miss soft speech
  if (peak < 0.08) {
    const gainBoost = Math.min(12, 0.5 / peak);
    for (let i = 0; i < channelData.length; i++) {
      channelData[i] = Math.max(-1, Math.min(1, channelData[i] * gainBoost));
    }
  }

  return {
    audio: channelData,
    startTimeOffset: minStart,
    durationSec: spanSec,
  };
}

export async function detectWebGpuSupport(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !(navigator as any).gpu) return false;
  try {
    const adapter = await (navigator as any).gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

export function selectWhisperExecutionProfile(opts: {
  hasWebGpu: boolean;
  isMobileDevice: boolean;
  accuracyMode: 'fast' | 'accurate';
  whisperModelSize?: 'auto' | 'tiny' | 'base' | 'small';
  language?: string;
  totalDurationSec: number;
}): {
  modelId: string;
  device: 'webgpu' | 'wasm';
  chunkSec: number;
  chunkTimeoutMs: number;
} {
  const size = opts.whisperModelSize || 'auto';
  const useWebGpu = opts.hasWebGpu && !opts.isMobileDevice;

  // 'small' ONLY when explicitly requested ('small') on desktop
  if (size === 'small' && !opts.isMobileDevice) {
    return {
      modelId: 'Xenova/whisper-small',
      device: useWebGpu ? 'webgpu' : 'wasm',
      chunkSec: 25,
      chunkTimeoutMs: 45000,
    };
  }

  // Mobile, >60s (when auto), fast mode, or explicit 'tiny' -> Xenova/whisper-tiny (q8)
  if (
    size === 'tiny' ||
    opts.isMobileDevice ||
    opts.accuracyMode === 'fast' ||
    (size === 'auto' && opts.totalDurationSec > 60)
  ) {
    return {
      modelId: 'Xenova/whisper-tiny',
      device: useWebGpu ? 'webgpu' : 'wasm',
      chunkSec: 25,
      chunkTimeoutMs: 45000,
    };
  }

  // Desktop <=60s or explicit 'base' -> onnx-community/whisper-base (q8)
  return {
    modelId: 'onnx-community/whisper-base',
    device: useWebGpu ? 'webgpu' : 'wasm',
    chunkSec: 25,
    chunkTimeoutMs: 45000,
  };
}

async function createWhisperPipeline(
  modelId: string,
  forceWasm: boolean,
  onProgress?: (pct: number, message: string) => void
) {
  const { pipeline, env } = await import('@huggingface/transformers');
  env.allowLocalModels = false;
  if (env.backends?.onnx?.wasm) {
    // Multi-thread WASM only when crossOriginIsolated; single-thread avoids SharedArrayBuffer errors on Vercel
    const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 1;
    env.backends.onnx.wasm.numThreads =
      typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated ? Math.min(4, cores) : 1;
  }

  const progressCallback = (info: any) => {
    if (info?.status === 'progress' && typeof info.progress === 'number') {
      const pct = Math.min(72, Math.max(25, Math.round(25 + info.progress * 0.45)));
      onProgress?.(pct, `Đang tải mô hình AI: ${Math.round(info.progress)}%...`);
    }
  };

  const canWebGpu = !forceWasm && (await detectWebGpuSupport());

  if (canWebGpu) {
    try {
      return await pipeline('automatic-speech-recognition', modelId, {
        device: 'webgpu',
        dtype: 'q8',
        progress_callback: progressCallback,
      });
    } catch {
      // Fall back to WASM
    }
  }

  return await pipeline('automatic-speech-recognition', modelId, {
    device: 'wasm',
    dtype: 'q8',
    progress_callback: progressCallback,
  });
}

function containsCjk(text: string): boolean {
  return /[\u3040-\u30ff\u3400-\u9fff]/.test(text);
}

const SPACELESS_CJK_CHAR_RE = /[\u3040-\u30ff\u3400-\u9fff]/g;
const PUNCT_STRIP_RE = /[\s,.!?;:'"()[\]{}，。！？；：、“”‘’…—–-]+/g;

export function normalizeCjkSpacing(text: string): string {
  if (!text) return '';
  const out = text
    .replace(
      /([\u3040-\u30ff\u3400-\u9fff])\s+([\u3040-\u30ff\u3400-\u9fff])/g,
      '$1$2'
    )
    .replace(
      /([\u3040-\u30ff\u3400-\u9fff])\s+([\u3040-\u30ff\u3400-\u9fff])/g,
      '$1$2'
    )
    .replace(/([\u3040-\u30ff\u3400-\u9fff])\s+([，。！？；：、…,.!?;:])/g, '$1$2')
    .replace(/([，。！？；：、…])\s+([\u3040-\u30ff\u3400-\u9fff])/g, '$1$2');
  return out.replace(/[ \t]+/g, ' ').trim();
}

function countCjkChars(text: string): number {
  return (text.match(SPACELESS_CJK_CHAR_RE) || []).length;
}

function countCoreChars(text: string): number {
  return text.replace(PUNCT_STRIP_RE, '').length;
}

function isCjkDominant(text: string): boolean {
  const cjk = countCjkChars(text);
  if (cjk === 0) return false;
  const spacedWords = text
    .replace(SPACELESS_CJK_CHAR_RE, ' ')
    .replace(PUNCT_STRIP_RE, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return cjk >= 2 && cjk >= spacedWords * 2;
}

function splitCjkBalanced(text: string, maxChars: number = 14): string[] {
  const normalized = normalizeCjkSpacing(text);
  const rawParts = normalized
    .split(/(?<=[，。！？；：、…,.!?;:])/)
    .map((p) => p.trim())
    .filter(Boolean);

  // Coalesce comma/clause parts so neither left nor right side becomes an orphaned <= 4 char stub
  const punctParts: string[] = [];
  for (let i = 0; i < rawParts.length; i++) {
    let part = rawParts[i];
    const isCommaBreak = /[，、,]$/.test(part);
    const curCore = countCoreChars(part);
    if (isCommaBreak && i + 1 < rawParts.length) {
      const nextCore = countCoreChars(rawParts[i + 1]);
      if ((curCore <= 4 || nextCore <= 4) && part.length + rawParts[i + 1].length <= maxChars + 6) {
        rawParts[i + 1] = `${part}${rawParts[i + 1]}`;
        continue;
      }
    }
    if (curCore <= 4) {
      if (punctParts.length > 0 && punctParts[punctParts.length - 1].length + part.length <= maxChars + 4) {
        punctParts[punctParts.length - 1] += part;
        continue;
      }
      if (i + 1 < rawParts.length && part.length + rawParts[i + 1].length <= maxChars + 4) {
        rawParts[i + 1] = `${part}${rawParts[i + 1]}`;
        continue;
      }
    }
    punctParts.push(part);
  }

  const result: string[] = [];
  for (const part of punctParts) {
    if (part.length <= maxChars) {
      if (
        result.length > 0 &&
        countCoreChars(part) <= 4 &&
        result[result.length - 1].length + part.length <= maxChars + 4
      ) {
        result[result.length - 1] += part;
      } else {
        result.push(part);
      }
      continue;
    }
    let idx = 0;
    while (idx < part.length) {
      let end = Math.min(part.length, idx + maxChars);
      const rem = part.length - end;
      if (rem > 0 && rem <= 4) {
        end = part.length;
      }
      result.push(part.slice(idx, end).trim());
      idx = end;
    }
  }
  return result.filter(Boolean);
}

export const WHISPER_SILENT_ARTIFACT_RE =
  /^(?:(?:thanks for watching|thank you for watching|please subscribe|subscribe to my channel|amara\.org|字幕由|字幕制作|优优独播剧场|请订阅|请不吝点赞|感谢观看|谢谢观看|感谢收看|谢谢收看|subtitles by)[.!！?？。\s]*|(?:纯?音乐)[。.!！?？\s]*|[♪♫\s]+)$/i;

export function collapseWhisperRepetitions(raw: string): string {
  let text = normalizeCjkSpacing((raw || '').replace(/\s+/g, ' ').trim());
  if (!text) return '';
  // Strip pure music markers or bracketed [音乐]/(音乐)/【音乐】 tags
  text = text
    .replace(/(?:\[|\(|【)\s*(?:音乐|music|bgm|applause|laughter)\s*(?:\]|\)|】)/gi, '')
    .replace(/^[♪♫\s]+|[♪♫\s]+$/g, '')
    .trim();
  if (!text) return '';
  if (WHISPER_SILENT_ARTIFACT_RE.test(text)) return '';

  // Collapse repeated Latin phrases, alternating A-B loops, and CJK 1-char / multi-char runs
  for (let pass = 0; pass < 3; pass++) {
    // Single-char CJK runs of 3+ identical chars ("啊啊啊" -> "啊"), preserving natural 2-char words ("哈哈", "谢谢")
    text = text.replace(/([\u3040-\u30ff\u3400-\u9fff])(?:\s*\1){2,}/g, '$1');

    // Alternating A-B CJK loops separated by punctuation/spaces (e.g. "对吧。哈哈。对吧。哈哈。")
    text = text.replace(
      /([\u3040-\u30ff\u3400-\u9fff]{1,10}[\s,，。！？!?、]+[\u3040-\u30ff\u3400-\u9fff]{1,10})(?:[\s,，。！？!?、]*\1)+/g,
      '$1'
    );

    // Repeated CJK sequences of 2..12 chars (with optional separator punctuation/spaces)
    text = text.replace(
      /([\u3040-\u30ff\u3400-\u9fff]{2,12})(?:[\s,，。！？!?、]*\1)+/g,
      '$1'
    );

    // Alternating Latin A-B loops
    text = text.replace(
      /\b([A-Za-zÀ-ỹ0-9']+(?:\s+[A-Za-zÀ-ỹ0-9']+){0,3})[\s,.;!?]+([A-Za-zÀ-ỹ0-9']+(?:\s+[A-Za-zÀ-ỹ0-9']+){0,3})(?:[\s,.;!?]+\1[\s,.;!?]+\2)+\b/gi,
      '$1 $2'
    );

    // Repeated Latin multi-word phrases
    text = text.replace(
      /\b([A-Za-zÀ-ỹ0-9']+(?:\s+[A-Za-zÀ-ỹ0-9']+){0,4})(?:\s+\1\b)+/gi,
      '$1'
    );
  }
  text = text.trim();
  if (!text || WHISPER_SILENT_ARTIFACT_RE.test(text)) return '';
  return text;
}

function normalizeCmp(s: string): string {
  return normalizeCjkSpacing(s)
    .toLowerCase()
    .replace(PUNCT_STRIP_RE, '')
    .trim();
}

export function cjkSimilarityScore(na: string, nb: string): number {
  const countsA = new Map<string, number>();
  for (const ch of na) countsA.set(ch, (countsA.get(ch) || 0) + 1);
  let charInter = 0;
  for (const ch of nb) {
    const c = countsA.get(ch) || 0;
    if (c > 0) {
      charInter++;
      countsA.set(ch, c - 1);
    }
  }
  const charDice = (2 * charInter) / (na.length + nb.length);

  if (na.length < 2 || nb.length < 2) return charDice;
  const biA = new Map<string, number>();
  for (let i = 0; i < na.length - 1; i++) {
    const bg = na.slice(i, i + 2);
    biA.set(bg, (biA.get(bg) || 0) + 1);
  }
  let biInter = 0;
  for (let i = 0; i < nb.length - 1; i++) {
    const bg = nb.slice(i, i + 2);
    const c = biA.get(bg) || 0;
    if (c > 0) {
      biInter++;
      biA.set(bg, c - 1);
    }
  }
  const biDice = (2 * biInter) / (na.length - 1 + (nb.length - 1));
  return 0.7 * charDice + 0.3 * biDice;
}

function isNearDuplicateText(a: string, b: string): boolean {
  const na = normalizeCmp(a);
  const nb = normalizeCmp(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.length >= 6 && nb.length >= 6 && (na.includes(nb) || nb.includes(na))) {
    const ratio = Math.min(na.length, nb.length) / Math.max(na.length, nb.length);
    const minRatio = containsCjk(a) || containsCjk(b) ? 0.90 : 0.85;
    if (ratio >= minRatio) return true;
  }
  if ((containsCjk(a) || containsCjk(b)) && na.length >= 2 && nb.length >= 2) {
    // Exact normalized match only for < 6 char CJK cues so distinct phrases like "我知道" vs "我不知道" are never deleted
    if (Math.min(na.length, nb.length) < 6) {
      return false;
    }
    if (cjkSimilarityScore(na, nb) >= 0.90) return true;
  }
  if (!containsCjk(a) && !containsCjk(b)) {
    const wa = new Set(a.toLowerCase().split(/\s+/).filter(Boolean));
    const wb = new Set(b.toLowerCase().split(/\s+/).filter(Boolean));
    if (wa.size >= 3 && wb.size >= 3) {
      let inter = 0;
      wa.forEach((w) => {
        if (wb.has(w)) inter++;
      });
      if (inter / Math.max(wa.size, wb.size) >= 0.82) return true;
    }
  }
  return false;
}

function stripBoundaryOverlap(prevText: string, curText: string): string {
  const pNorm = normalizeCjkSpacing(prevText);
  const cNorm = normalizeCjkSpacing(curText);
  if (containsCjk(pNorm) || containsCjk(cNorm)) {
    const maxLen = Math.min(8, pNorm.length, cNorm.length);
    for (let k = maxLen; k >= 3; k--) {
      if (pNorm.slice(-k) === cNorm.slice(0, k)) {
        return cNorm.slice(k).trim();
      }
    }
    return cNorm;
  }
  const prevWords = pNorm.trim().split(/\s+/);
  const curWords = cNorm.trim().split(/\s+/);
  const maxW = Math.min(6, prevWords.length, curWords.length);
  for (let k = maxW; k >= 2; k--) {
    const tail = prevWords.slice(-k).join(' ').toLowerCase();
    const head = curWords.slice(0, k).join(' ').toLowerCase();
    if (tail === head) {
      return curWords.slice(k).join(' ').trim();
    }
  }
  return cNorm;
}

function dedupeBoundarySegments(segments: TranscribedSubtitleSegment[]): TranscribedSubtitleSegment[] {
  const sorted = [...segments].sort((a, b) => a.startTime - b.startTime);
  const out: TranscribedSubtitleSegment[] = [];
  const lastEchoEnd: number[] = [];

  for (const seg of sorted) {
    let clean = collapseWhisperRepetitions(seg.text || '');
    if (!clean) continue;

    // Check against the last 10 segments and track rolling echo end up to 6.5s gap so sustained spam never re-enters
    let droppedAsEcho = false;
    for (let bi = Math.max(0, out.length - 10); bi < out.length; bi++) {
      const prior = out[bi];
      const priorEnd = prior.startTime + prior.duration;
      const rollingEnd = Math.max(priorEnd, lastEchoEnd[bi]);
      const gapFromPrior = seg.startTime - rollingEnd;
      if (gapFromPrior < 6.5 && isNearDuplicateText(prior.text, clean)) {
        lastEchoEnd[bi] = Math.max(rollingEnd, seg.startTime + seg.duration);
        if (clean.length > prior.text.length && seg.startTime <= priorEnd + 0.3) {
          prior.text = clean;
          prior.duration = Number(Math.max(prior.duration, seg.startTime + seg.duration - prior.startTime).toFixed(2));
          if (!prior.translatedText && seg.translatedText) {
            prior.translatedText = seg.translatedText;
          }
        }
        droppedAsEcho = true;
        break;
      }
    }
    if (droppedAsEcho) continue;

    const prev = out[out.length - 1];
    if (prev) {
      const prevEnd = prev.startTime + prev.duration;
      const gapSec = seg.startTime - prevEnd;
      if (gapSec < 0.8) {
        clean = stripBoundaryOverlap(prev.text, clean);
        if (!clean) continue;
      }
      if (gapSec < 0) {
        prev.duration = Number(Math.max(0.35, seg.startTime - prev.startTime).toFixed(2));
      }
    }
    out.push({ ...seg, text: clean });
    lastEchoEnd.push(seg.startTime + seg.duration);
  }
  return out;
}

function isTinyCaptionFragment(text: string): boolean {
  const cjk = containsCjk(text);
  if (cjk) return countCoreChars(text) <= 4;
  const words = text.replace(PUNCT_STRIP_RE, ' ').trim().split(/\s+/).filter(Boolean);
  return words.length <= 2;
}

function joinSegmentsText(prevText: string, curText: string, cjk: boolean, softPrevPeriod: boolean): string {
  let left = normalizeCjkSpacing(prevText.trim());
  const right = normalizeCjkSpacing(curText.trim());
  if (softPrevPeriod) {
    if (cjk) {
      left = left.replace(/[。.]$/, '，');
    } else {
      left = left.replace(/\.$/, ',');
    }
  }
  const joiner = cjk ? '' : ' ';
  return normalizeCjkSpacing(`${left}${joiner}${right}`);
}

function mergeContinuousThoughts(
  segments: TranscribedSubtitleSegment[],
  maxLatinWords: number,
  maxCjkChars: number
): TranscribedSubtitleSegment[] {
  if (segments.length <= 1) return segments;
  const merged: TranscribedSubtitleSegment[] = [{ ...segments[0], text: normalizeCjkSpacing(segments[0].text || '') }];
  for (let i = 1; i < segments.length; i++) {
    const curText = normalizeCjkSpacing(segments[i].text || '');
    const cur = { ...segments[i], text: curText };
    const prev = merged[merged.length - 1];
    const prevEnd = prev.startTime + prev.duration;
    const gap = cur.startTime - prevEnd;
    const endsSentence = /[.!?。！？]$/.test(prev.text.trim());
    const combinedSpan = cur.startTime + cur.duration - prev.startTime;
    const cjk = containsCjk(prev.text) || containsCjk(cur.text);

    const prevTiny = isTinyCaptionFragment(prev.text);
    const curTiny = isTinyCaptionFragment(cur.text);
    const hasTiny = prevTiny || curTiny;
    const maxGap = hasTiny ? 0.45 : 0.26;
    const allowSentenceBridge = !endsSentence || hasTiny;

    const candidate = joinSegmentsText(prev.text, cur.text, cjk, endsSentence && prevTiny);
    const cjkBudget = hasTiny ? Math.max(maxCjkChars, 16) : maxCjkChars;
    const withinBudget = cjk
      ? countCoreChars(candidate) <= cjkBudget
      : candidate.split(/\s+/).length <= maxLatinWords;

    if (
      allowSentenceBridge &&
      gap <= maxGap &&
      combinedSpan <= 4.8 &&
      withinBudget &&
      !cur.translatedText &&
      !prev.translatedText
    ) {
      prev.text = candidate;
      prev.duration = Number(Math.max(0.45, combinedSpan).toFixed(2));
    } else {
      merged.push(cur);
    }
  }
  return merged;
}

function splitTranslatedTextProportionally(translatedText: string, weights: number[]): string[] {
  const clean = String(translatedText || '').trim();
  const k = weights.length;
  if (!clean || k <= 1) return weights.map(() => clean);

  // 1. If the translation already has matching clause punctuation breaks, align 1:1
  const punctClauses = clean
    .split(/(?<=[,.;!?，。！？；：、])\s+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (punctClauses.length === k) {
    return punctClauses;
  }

  const totalW = weights.reduce((s, w) => s + Math.max(1, w), 0) || k;
  const words = clean.split(/\s+/).filter(Boolean);

  // 2. Space-separated translation with enough words -> split proportionally at word boundaries
  if (words.length >= k) {
    const out: string[] = [];
    let cursor = 0;
    for (let i = 0; i < k; i++) {
      if (i === k - 1) {
        out.push(words.slice(cursor).join(' '));
      } else {
        const remainingSlots = k - 1 - i;
        const maxTake = words.length - cursor - remainingSlots;
        const target = Math.max(1, Math.round((Math.max(1, weights[i]) / totalW) * words.length));
        const take = Math.min(maxTake, target);
        out.push(words.slice(cursor, cursor + take).join(' '));
        cursor += take;
      }
    }
    return out;
  }

  // 3. CJK spaceless translation -> split proportionally at character boundaries
  if (clean.length >= k) {
    const out: string[] = [];
    let cursor = 0;
    for (let i = 0; i < k; i++) {
      if (i === k - 1) {
        out.push(clean.slice(cursor));
      } else {
        const remainingSlots = k - 1 - i;
        const maxTake = clean.length - cursor - remainingSlots;
        const target = Math.max(1, Math.round((Math.max(1, weights[i]) / totalW) * clean.length));
        const take = Math.min(maxTake, target);
        out.push(clean.slice(cursor, cursor + take));
        cursor += take;
      }
    }
    return out;
  }

  return weights.map(() => clean);
}

function finalizeBalancedSegments(
  grouped: TranscribedSubtitleSegment[],
  options: {
    maxWordsPerCue?: number;
    minWordsPerCue?: number;
    bridgeGapSec?: number;
    maxCjkChars?: number;
    preserveCueBoundaries?: boolean;
  } = {}
): TranscribedSubtitleSegment[] {
  const maxWords = Math.max(4, options.maxWordsPerCue ?? 9);
  const minWords = Math.max(2, options.minWordsPerCue ?? 3);
  const maxCjk = Math.max(10, options.maxCjkChars ?? 16);
  const bridgeGap = Math.max(0, options.bridgeGapSec ?? 0.14);
  const preserveBoundaries = Boolean(options.preserveCueBoundaries);

  const clauseConjunctions = new Set([
    'và', 'nhưng', 'vì', 'nên', 'mà', 'thì', 'khi', 'nếu', 'hoặc', 'rồi', 'sau', 'để',
    'and', 'but', 'so', 'because', 'when', 'if', 'or', 'then', 'that', 'while', 'which',
  ]);

  const expanded: TranscribedSubtitleSegment[] = [];

  for (const seg of grouped) {
    const cleanText = cleanupSubtitlePunctuation(normalizeCjkSpacing(seg.text || ''));
    if (!cleanText) continue;

    // Route CJK-dominant cues cleanly to splitCjkBalanced regardless of stray whitespace
    if (isCjkDominant(cleanText) || (containsCjk(cleanText) && cleanText.split(/\s+/).length <= 3)) {
      const cjkText = normalizeCjkSpacing(cleanText);
      const cjkClauses = splitCjkBalanced(cjkText, maxCjk);
      if (cjkClauses.length <= 1) {
        expanded.push({
          text: cjkClauses[0] || cjkText,
          ...(seg.translatedText ? { translatedText: seg.translatedText } : {}),
          startTime: seg.startTime,
          duration: Math.max(0.45, seg.duration),
        });
        continue;
      }
      const totalLen = Math.max(1, cjkClauses.reduce((s, p) => s + p.length, 0));
      const trParts = seg.translatedText
        ? splitTranslatedTextProportionally(
            seg.translatedText,
            cjkClauses.map((p) => p.length)
          )
        : null;
      let curT = seg.startTime;
      for (let ci = 0; ci < cjkClauses.length; ci++) {
        const phrase = cjkClauses[ci];
        const sliceDur =
          ci === cjkClauses.length - 1
            ? Math.max(0.45, seg.startTime + seg.duration - curT)
            : Math.max(0.45, seg.duration * (phrase.length / totalLen));
        expanded.push({
          text: phrase,
          ...(trParts?.[ci] ? { translatedText: trParts[ci] } : {}),
          startTime: Number(curT.toFixed(2)),
          duration: Number(sliceDur.toFixed(2)),
        });
        curT += sliceDur;
      }
      continue;
    }

    const words = cleanText.split(/\s+/).filter(Boolean);
    if (words.length <= maxWords) {
      expanded.push({
        text: cleanText,
        ...(seg.translatedText ? { translatedText: seg.translatedText } : {}),
        startTime: seg.startTime,
        duration: Math.max(0.45, seg.duration),
      });
      continue;
    }

    // Balanced multi-clause splitting (keeps 4..7 words per phrase without 1-2 word orphans)
    const chunks: string[][] = [];
    let current: string[] = [];
    for (let wi = 0; wi < words.length; wi++) {
      const w = words[wi];
      current.push(w);
      const remaining = words.length - 1 - wi;
      const endsPunct = /[,.;:!?—…]$/.test(w);
      const nextIsConj = wi + 1 < words.length && clauseConjunctions.has(words[wi + 1].toLowerCase().replace(/[,.!?]/g, ''));

      if (current.length >= maxWords && remaining >= minWords) {
        chunks.push(current);
        current = [];
      } else if (current.length >= minWords && remaining >= minWords && (endsPunct || nextIsConj)) {
        chunks.push(current);
        current = [];
      }
    }
    if (current.length > 0) {
      if (chunks.length > 0 && current.length < 3 && chunks[chunks.length - 1].length + current.length <= maxWords + 2) {
        chunks[chunks.length - 1].push(...current);
      } else {
        chunks.push(current);
      }
    }

    const totalChars = Math.max(1, chunks.reduce((acc, arr) => acc + arr.join(' ').length, 0));
    const trParts = seg.translatedText
      ? splitTranslatedTextProportionally(
          seg.translatedText,
          chunks.map((arr) => arr.join(' ').length)
        )
      : null;
    let cursor = seg.startTime;
    for (let ci = 0; ci < chunks.length; ci++) {
      const phrase = chunks[ci].join(' ');
      const weight = phrase.length / totalChars;
      const sliceDur =
        ci === chunks.length - 1
          ? Math.max(0.45, seg.startTime + seg.duration - cursor)
          : Math.max(0.45, seg.duration * weight);
      expanded.push({
        text: cleanupSubtitlePunctuation(phrase),
        ...(trParts?.[ci] ? { translatedText: trParts[ci] } : {}),
        startTime: Number(cursor.toFixed(2)),
        duration: Number(sliceDur.toFixed(2)),
      });
      cursor += sliceDur;
    }
  }

  // Sort chronologically, then run orphan-merge post-pass so no cue ends up < 4 CJK chars or < 0.7s when adjacent within 0.8s
  expanded.sort((a, b) => a.startTime - b.startTime);

  const canMergePair = (a: TranscribedSubtitleSegment, b: TranscribedSubtitleSegment, forceOrphan: boolean): boolean => {
    if (a.translatedText || b.translatedText) return false;
    const gap = b.startTime - (a.startTime + a.duration);
    // When preserving Cloud STT phrase onsets, never pull future words backward across a spoken pause (> 0.05s)
    if (gap > (preserveBoundaries ? 0.05 : 0.8)) return false;
    const cjk = containsCjk(a.text) || containsCjk(b.text);
    const combinedCore = countCoreChars(a.text) + countCoreChars(b.text);
    if (cjk) {
      return forceOrphan ? combinedCore <= maxCjk + 6 : combinedCore <= maxCjk + 2;
    }
    const combinedWords = a.text.split(/\s+/).filter(Boolean).length + b.text.split(/\s+/).filter(Boolean).length;
    return forceOrphan ? combinedWords <= maxWords + 4 : combinedWords <= maxWords + 2;
  };

  let mergedOrphan = true;
  while (mergedOrphan && expanded.length > 1) {
    mergedOrphan = false;
    for (let i = 0; i < expanded.length; i++) {
      const cue = expanded[i];
      const isCjkOrphan = containsCjk(cue.text) && countCoreChars(cue.text) < 4;
      const isShortDurOrphan = cue.duration < 0.7;
      if (!isCjkOrphan && !isShortDurOrphan) continue;

      const prev = i > 0 ? expanded[i - 1] : null;
      const next = i + 1 < expanded.length ? expanded[i + 1] : null;
      const prevGap = prev ? cue.startTime - (prev.startTime + prev.duration) : Number.POSITIVE_INFINITY;
      const nextGap = next ? next.startTime - (cue.startTime + cue.duration) : Number.POSITIVE_INFINITY;

      const canPrev = prev ? canMergePair(prev, cue, isCjkOrphan) : false;
      const canNext = next ? canMergePair(cue, next, isCjkOrphan) : false;
      if (!canPrev && !canNext) continue;

      const mergeWithPrev = canPrev && (!canNext || prevGap <= nextGap);
      if (mergeWithPrev && prev) {
        const cjk = containsCjk(prev.text) || containsCjk(cue.text);
        const softPrev = /[.。]$/.test(prev.text.trim()) && countCoreChars(prev.text) <= 4;
        prev.text = joinSegmentsText(prev.text, cue.text, cjk, softPrev);
        prev.duration = Number(Math.max(prev.duration, cue.startTime + cue.duration - prev.startTime).toFixed(2));
        expanded.splice(i, 1);
      } else if (next) {
        const cjk = containsCjk(cue.text) || containsCjk(next.text);
        const softCur = /[.。]$/.test(cue.text.trim()) && countCoreChars(cue.text) <= 4;
        next.text = joinSegmentsText(cue.text, next.text, cjk, softCur);
        next.duration = Number(Math.max(0.45, next.startTime + next.duration - cue.startTime).toFixed(2));
        next.startTime = cue.startTime;
        expanded.splice(i, 1);
      }
      mergedOrphan = true;
      break;
    }
  }

  // Bridge only micro-gaps (<= 0.14s) while clamping overlaps strictly
  for (let i = 0; i < expanded.length - 1; i++) {
    const cur = expanded[i];
    const nxt = expanded[i + 1];
    const endCur = cur.startTime + cur.duration;
    const gap = nxt.startTime - endCur;
    if (gap > 0 && gap <= bridgeGap) {
      cur.duration = Number(Math.max(0.35, nxt.startTime - cur.startTime - 0.02).toFixed(2));
    } else if (gap < 0) {
      cur.duration = Number(Math.max(0.35, nxt.startTime - cur.startTime - 0.02).toFixed(2));
    }
  }

  return expanded;
}

export interface TimedWordToken {
  word: string;
  start: number;
  end: number;
}

/**
 * Groups word-level timestamps (from Faster-Whisper or HuggingFace Whisper `'word'` mode)
 * into crisp, readable subtitle cues ending strictly on the last spoken word so text
 * never clumps into one giant block or lingers over trailing silence.
 */
export function splitTimedWordsIntoCues(
  words: TimedWordToken[],
  options: {
    maxLatinWords?: number;
    maxCjkChars?: number;
    pauseBreakSec?: number;
    maxCueDurationSec?: number;
    timeOffsetSec?: number;
  } = {}
): TranscribedSubtitleSegment[] {
  const maxWords = Math.max(3, options.maxLatinWords ?? 8);
  const maxCjk = Math.max(6, options.maxCjkChars ?? 14);
  const pauseBreak = Math.max(0.2, options.pauseBreakSec ?? 0.42);
  const maxDur = Math.max(1.8, options.maxCueDurationSec ?? 4.2);
  const offset = options.timeOffsetSec ?? 0;

  const cleanWords: TimedWordToken[] = [];
  for (const w of words) {
    const raw = String(w.word || '');
    if (!raw.trim()) continue;
    if (!Number.isFinite(w.start)) continue;
    const start = Math.max(0, w.start);
    const end = Number.isFinite(w.end) && w.end > start ? w.end : start + 0.14;
    cleanWords.push({ word: raw, start, end });
  }
  if (cleanWords.length === 0) return [];

  const cues: TranscribedSubtitleSegment[] = [];
  let bucket: TimedWordToken[] = [];

  const flush = () => {
    if (bucket.length === 0) return;
    const joinedRaw = bucket
      .map((item, idx) => {
        if (idx === 0) return item.word.trim();
        const tok = item.word;
        if (/^\s/.test(tok)) return tok;
        const prevTxt = bucket[idx - 1].word.trim();
        const cjkPair = containsCjk(prevTxt) || containsCjk(tok);
        const isPunct = /^[,.!?;:，。！？；：、]/.test(tok.trim());
        return cjkPair || isPunct ? tok.trim() : ` ${tok.trim()}`;
      })
      .join('');
    const text = cleanupSubtitlePunctuation(normalizeCjkSpacing(joinedRaw));
    if (text) {
      const startT = Math.max(0, offset + bucket[0].start);
      const endT = Math.max(startT + 0.2, offset + bucket[bucket.length - 1].end);
      cues.push({
        text,
        startTime: Number(startT.toFixed(2)),
        duration: Number(Math.max(0.2, endT - startT).toFixed(2)),
      });
    }
    bucket = [];
  };

  for (let i = 0; i < cleanWords.length; i++) {
    const item = cleanWords[i];
    if (bucket.length > 0) {
      const prev = bucket[bucket.length - 1];
      const gap = item.start - prev.end;
      const curText = bucket.map((b) => b.word.trim()).join(' ');
      const cjk = containsCjk(curText);
      const curSpan = item.end - bucket[0].start;
      const prevTrim = prev.word.trim();
      const endsSentence = /[.!?。！？…]$/.test(prevTrim);
      const endsClause = /[,;:,，；：、]$/.test(prevTrim);
      const units = cjk ? countCoreChars(curText) : curText.split(/\s+/).filter(Boolean).length;
      const overUnits = cjk ? units >= maxCjk : units >= maxWords;
      const clauseReady = cjk ? units >= 6 : units >= 4;
      if (gap >= pauseBreak || endsSentence || (endsClause && clauseReady) || overUnits || curSpan >= maxDur) {
        flush();
      }
    }
    bucket.push(item);
  }
  flush();
  return cues;
}

export function balanceCaptionSegments(
  rawSegments: TranscribedSubtitleSegment[],
  options: {
    maxWordsPerCue?: number;
    minWordsPerCue?: number;
    bridgeGapSec?: number;
    maxCjkChars?: number;
    preserveCueBoundaries?: boolean;
  } = {}
): TranscribedSubtitleSegment[] {
  const maxWords = Math.max(4, options.maxWordsPerCue ?? 9);
  const maxCjk = Math.max(10, options.maxCjkChars ?? 16);
  const deduped = dedupeBoundarySegments(rawSegments);
  const grouped = options.preserveCueBoundaries
    ? deduped.map((s) => ({ ...s, text: normalizeCjkSpacing(s.text || '') }))
    : mergeContinuousThoughts(deduped, maxWords, maxCjk);
  return finalizeBalancedSegments(grouped, options);
}

/**
 * Aligns subtitle cue timestamps to real vocal onset/offset energy in the 16kHz audio
 * so captions never appear early in silence or vanish before the speaker finishes a word.
 */
export function alignSubtitleSegmentsToAudioEnergy(
  segments: TranscribedSubtitleSegment[],
  audio16k: Float32Array,
  startTimeOffset: number = 0,
  sampleRate: number = 16000
): TranscribedSubtitleSegment[] {
  if (!segments || segments.length === 0 || !audio16k || audio16k.length < sampleRate * 0.5) {
    return segments;
  }

  const frameDurSec = 0.02; // 20ms resolution
  const hopSamples = Math.max(80, Math.round(frameDurSec * sampleRate));
  const frameCount = Math.floor(audio16k.length / hopSamples);
  if (frameCount < 10) return segments;

  const rms = new Float32Array(frameCount);
  for (let f = 0; f < frameCount; f++) {
    const start = f * hopSamples;
    const end = Math.min(audio16k.length, start + hopSamples);
    let sumSq = 0;
    for (let s = start; s < end; s += 2) {
      const v = audio16k[s];
      sumSq += v * v;
    }
    rms[f] = Math.sqrt(sumSq / Math.max(1, Math.ceil((end - start) / 2)));
  }

  // Compute percentile contrast so flat synthetic tones/steady BGM never trigger false trims
  const sortedRms = Array.from(rms).sort((a, b) => a - b);
  const p15 = sortedRms[Math.floor(sortedRms.length * 0.15)] ?? 0;
  const p90 = sortedRms[Math.floor(sortedRms.length * 0.90)] ?? 0;
  if (p90 < 0.005 || p90 / Math.max(1e-5, p15) < 1.35) {
    return segments;
  }

  const voiceThresh = Math.max(0.008, p15 + (p90 - p15) * 0.2);
  const smoothRms = new Float32Array(frameCount);
  for (let f = 0; f < frameCount; f++) {
    smoothRms[f] = Math.max(rms[f], f + 1 < frameCount ? rms[f + 1] : 0);
  }
  const isActive = (f: number) => f >= 0 && f < frameCount && smoothRms[f] >= voiceThresh;
  const isQuiet = (f: number) => f >= 0 && f < frameCount && rms[f] < voiceThresh;

  const totalRelEnd = audio16k.length / sampleRate;
  const alignedStarts = new Array<number>(segments.length);
  const alignedEnds = new Array<number>(segments.length);

  // Pass 1: Snap cue starts forward off leading silence & onto the actual speech onset
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const relStart = Math.max(0, seg.startTime - startTimeOffset);
    const origDur = Math.max(0.35, seg.duration);
    const minFromPrev = i > 0 ? alignedStarts[i - 1] + 0.32 : 0;
    const baseStart = Math.max(minFromPrev, relStart);
    const fBase = Math.max(0, Math.min(frameCount - 1, Math.floor(baseStart / frameDurSec)));
    const maxFwdFrames = Math.min(
      Math.round(0.9 / frameDurSec),
      Math.max(4, Math.round((origDur * 0.65) / frameDurSec))
    );

    let chosenStart = baseStart;
    if (!isActive(fBase)) {
      // Cue starts during silence before speaker opens mouth -> push start to first active vocal frame
      const limitF = Math.min(frameCount - 2, fBase + maxFwdFrames);
      for (let f = fBase + 1; f <= limitF; f++) {
        if (isActive(f) && (f + 1 >= frameCount || isActive(f + 1))) {
          chosenStart = Math.max(minFromPrev, f * frameDurSec - 0.02);
          break;
        }
      }
    } else if (i > 0) {
      // If cue stamped right onto previous sentence's trailing syllable before a pause valley, move to the pause's voice onset
      const valleyScanEnd = Math.min(frameCount - 2, fBase + Math.round(0.45 / frameDurSec));
      let seenQuiet = false;
      for (let f = fBase + 1; f <= valleyScanEnd; f++) {
        if (!seenQuiet && isQuiet(f)) {
          seenQuiet = true;
        } else if (seenQuiet && isActive(f) && (f + 1 >= frameCount || isActive(f + 1))) {
          chosenStart = Math.max(minFromPrev, f * frameDurSec - 0.02);
          break;
        }
      }
    } else {
      // Cue starts slightly mid-phoneme: allow tiny 120ms lookback to avoid clipping first syllable
      const backLimit = Math.max(0, fBase - 6);
      let earliestActive = fBase;
      for (let f = fBase - 1; f >= backLimit; f--) {
        if (isActive(f)) {
          earliestActive = f;
        } else {
          break;
        }
      }
      if (earliestActive < fBase) {
        chosenStart = Math.max(0, earliestActive * frameDurSec - 0.02);
      }
    }

    alignedStarts[i] = Number(Math.max(0, chosenStart).toFixed(2));
  }

  // Pass 2: Keep each cue visible until the speaker finishes talking (never vanish mid-word)
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    const relStart = alignedStarts[i];
    const rawRelEnd = Math.max(relStart + 0.35, seg.startTime - startTimeOffset + seg.duration);
    const hardMaxEnd =
      i + 1 < segments.length
        ? Math.max(relStart + 0.25, alignedStarts[i + 1] - 0.02)
        : totalRelEnd;

    let fEnd = Math.max(
      0,
      Math.min(frameCount - 1, Math.round(Math.min(rawRelEnd, hardMaxEnd) / frameDurSec))
    );
    const fMax = Math.max(
      fEnd,
      Math.min(
        frameCount - 1,
        Math.floor(Math.min(hardMaxEnd, rawRelEnd + 0.95) / frameDurSec)
      )
    );

    // If voice is STILL active near cue end, extend forward until >= 60ms real pause
    if (isActive(Math.max(0, fEnd - 1)) || isActive(fEnd)) {
      let quietStreak = 0;
      let lastVoiceFrame = fEnd;
      for (let f = fEnd + 1; f <= fMax; f++) {
        if (isActive(f)) {
          quietStreak = 0;
          lastVoiceFrame = f;
        } else {
          quietStreak += 1;
          if (quietStreak >= 3) break;
        }
      }
      fEnd = Math.min(fMax, lastVoiceFrame + 2);
    } else {
      // Speaker already finished talking before cue's stamped end -> trim trailing silence backward
      // so subtitles disappear cleanly instead of lingering on screen after speech ends.
      const fMinKeep = Math.min(
        fEnd,
        Math.max(0, Math.ceil((relStart + 0.35) / frameDurSec))
      );
      let lastVoiceFrame = -1;
      for (let f = fEnd; f >= fMinKeep; f--) {
        if (isActive(f)) {
          lastVoiceFrame = f;
          break;
        }
      }
      if (lastVoiceFrame >= fMinKeep && fEnd - lastVoiceFrame >= 14) {
        // >= 280ms trailing dead silence detected -> pull end back to voice offset + 140ms tail pad
        fEnd = Math.min(fEnd, lastVoiceFrame + 7);
      }
    }

    const alignedEnd = Math.min(
      hardMaxEnd,
      Math.max(relStart + 0.25, Number(((fEnd + 1) * frameDurSec).toFixed(2)))
    );
    alignedEnds[i] = alignedEnd;
  }

  return segments.map((seg, i) => ({
    ...seg,
    startTime: Number((startTimeOffset + alignedStarts[i]).toFixed(2)),
    duration: Number(Math.max(0.25, alignedEnds[i] - alignedStarts[i]).toFixed(2)),
  }));
}

/**
 * Clamps generated subtitle segments so no cue starts at or overflows past the active
 * audio/video timeline boundary (`maxEndSec`), preventing a trailing tail past EOF.
 */
export function clampSubtitleSegmentsToTimelineEnd(
  segments: TranscribedSubtitleSegment[],
  maxEndSec: number,
  minClipDurationSec: number = 0.15
): TranscribedSubtitleSegment[] {
  if (!Number.isFinite(maxEndSec) || maxEndSec <= 0) {
    return segments;
  }
  const safeMaxEnd = Number(Math.max(0, maxEndSec).toFixed(3));
  const clamped: TranscribedSubtitleSegment[] = [];
  for (const seg of segments) {
    const start = Number(Math.max(0, seg.startTime).toFixed(3));
    if (start >= safeMaxEnd - 0.05) {
      continue;
    }
    const maxAllowedDur = Number(Math.max(0, safeMaxEnd - start).toFixed(3));
    if (maxAllowedDur < minClipDurationSec && seg.duration >= minClipDurationSec) {
      // Short remnant at very edge: still allow >= 0.08s only if at least 0.08s exists
      if (maxAllowedDur < 0.08) continue;
    }
    const rawDur = Number(Math.max(0.08, seg.duration).toFixed(3));
    const boundedDur = Number(Math.min(rawDur, maxAllowedDur).toFixed(3));
    if (boundedDur <= 0.05) continue;
    clamped.push({
      ...seg,
      startTime: start,
      duration: boundedDur,
    });
  }
  return clamped;
}

async function balanceAndTranslateCaptionSegments(
  rawSegments: TranscribedSubtitleSegment[],
  options: {
    bilingual?: boolean;
    translateToLang?: string;
    sourceLang?: string;
    maxWordsPerCue?: number;
    minWordsPerCue?: number;
    bridgeGapSec?: number;
    maxCjkChars?: number;
    preserveCueBoundaries?: boolean;
    reharmonizeMultiChunkWithLlm?: boolean;
    signal?: AbortSignal;
    onProgress?: (pct: number, message: string) => void;
  } = {}
): Promise<TranscribedSubtitleSegment[]> {
  if (options.signal?.aborted) {
    throw new Error('CANCELLED_BY_USER');
  }
  const maxWords = Math.max(4, options.maxWordsPerCue ?? 9);
  const maxCjk = Math.max(10, options.maxCjkChars ?? 16);
  const deduped = dedupeBoundarySegments(rawSegments);
  const grouped = options.preserveCueBoundaries
    ? deduped.map((s) => ({ ...s, text: normalizeCjkSpacing(s.text || '') }))
    : mergeContinuousThoughts(deduped, maxWords, maxCjk);

  if (options.bilingual && options.translateToLang && grouped.length > 0) {
    const missingIdxs: number[] = [];
    for (let i = 0; i < grouped.length; i++) {
      if (!grouped[i].translatedText || !grouped[i].translatedText!.trim()) {
        missingIdxs.push(i);
      }
    }
    const hasPronounDrift =
      grouped.length > 1 &&
      (grouped.length <= 24 ||
        options.reharmonizeMultiChunkWithLlm === true ||
        (grouped.some((g) => /\b(tôi|bạn|quý vị)\b/i.test(g.translatedText || '')) &&
          grouped.some((g) => /\b(mẹ|bố|ba|con|anh|em|chị|cậu|tớ|mình|chú|bác|ông|bà|cháu)\b/i.test(g.translatedText || ''))));
    if (options.reharmonizeMultiChunkWithLlm && grouped.length > 1 && (missingIdxs.length > 0 || hasPronounDrift)) {
      const hasLlmKey = pickAllCloudSttCredentials().length > 0 || (() => {
        const v = loadAiVaultConfig();
        return (['gemini', 'groq', 'openai', 'openrouter', 'anthropic'] as AiProviderId[]).some(
          (p) => Boolean((v.keys[p] || '').trim())
        );
      })();
      if (hasLlmKey) {
        options.onProgress?.(98, `Đang rà soát ngữ cảnh & xưng hô toàn bài (${grouped.length} câu)...`);
        try {
          const harmonized = await translateSubtitlesBatch(
            grouped.map((g) => g.text),
            options.translateToLang,
            options.sourceLang || 'auto',
            (done, total) => {
              const p = total > 0 ? Math.min(99, 96 + Math.round((done / total) * 3)) : 98;
              options.onProgress?.(p, `Đang thống nhất ngữ cảnh & xưng hô (${done}/${total} câu)...`);
            },
            options.signal,
            { preserveDialogueSequence: true, llmOnly: true }
          );
          if (options.signal?.aborted) {
            throw new Error('CANCELLED_BY_USER');
          }
          if (harmonized.length === grouped.length) {
            let appliedCount = 0;
            for (let i = 0; i < grouped.length; i++) {
              const candidate = String(harmonized[i] || '').trim();
              if (candidate && candidate !== grouped[i].text.trim()) {
                grouped[i] = { ...grouped[i], translatedText: candidate };
                appliedCount++;
              }
            }
            if (appliedCount > 0) {
              missingIdxs.length = 0;
            }
          }
        } catch (err) {
          if (options.signal?.aborted || (err instanceof Error && err.message === 'CANCELLED_BY_USER')) {
            throw err;
          }
          // Keep existing per-chunk translations if harmonization step fails
        }
      }
    }
    if (missingIdxs.length > 0) {
      options.onProgress?.(98, `Đang dịch song ngữ theo ngữ cảnh (${missingIdxs.length} câu)...`);
      try {
        const translated = await translateSubtitlesBatch(
          missingIdxs.map((idx) => grouped[idx].text),
          options.translateToLang,
          options.sourceLang || 'auto',
          (done, total) => {
            const p = total > 0 ? Math.min(99, 96 + Math.round((done / total) * 3)) : 98;
            options.onProgress?.(p, `Đang dịch song ngữ (${done}/${total} câu)...`);
          },
          options.signal
        );
        if (options.signal?.aborted) {
          throw new Error('CANCELLED_BY_USER');
        }
        missingIdxs.forEach((segIdx, pos) => {
          const tr = String(translated[pos] || '').trim();
          if (tr) {
            grouped[segIdx] = { ...grouped[segIdx], translatedText: tr };
          }
        });
      } catch (err) {
        if (options.signal?.aborted || (err instanceof Error && err.message === 'CANCELLED_BY_USER')) {
          throw err;
        }
        // App.tsx will still run fallback translation if any translatedText is missing
      }
    }
  }

  return finalizeBalancedSegments(grouped, options);
}

export function encodeFloat32MonoToWavBytes(samples: Float32Array, sampleRate: number = 16000): Uint8Array {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  const writeStr = (off: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++, offset += 2) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  return new Uint8Array(buffer);
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, Math.min(bytes.length, i + chunk)));
  }
  return btoa(binary);
}

export interface CloudSttCredential {
  provider: 'groq' | 'openai' | 'gemini';
  apiKey: string;
  model: string;
}

const DEFAULT_GEMINI_CAPTION_MODEL = 'gemini-4-hydrogen';
const GEMINI_STT_CASCADE = [
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'gemini-4-carbon',
  'gemini-3.8-flash',
  'gemini-3.7-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash',
  'gemini-3.5-flash-lite',
  'gemini-3.1-pro',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
];

function isRetiredGeminiModelId(modelId: string): boolean {
  const id = String(modelId || '').trim().replace(/^models\//i, '');
  return (
    /^gemini-(?:2\.0|1\.5|1\.0)-/i.test(id) ||
    /^gemini-pro$/i.test(id) ||
    /^gemini-4-argon(?:$|[-_])/i.test(id)
  );
}

function normalizeGeminiCaptionModelId(raw?: string): string {
  const cleaned = String(raw || '').trim().replace(/^models\//i, '');
  if (!cleaned) return '';
  if (/^gemini-4-argon(?:$|[-_])/i.test(cleaned)) {
    return 'gemini-4-carbon';
  }
  if (/^gemini-(?:2\.0|1\.5|1\.0)-/i.test(cleaned) || /^gemini-pro$/i.test(cleaned)) {
    return DEFAULT_GEMINI_CAPTION_MODEL;
  }
  const upstream = normalizeGeminiModelId(cleaned);
  if (!upstream) return DEFAULT_GEMINI_CAPTION_MODEL;
  if (/^gemini-4-argon(?:$|[-_])/i.test(upstream)) {
    return 'gemini-4-carbon';
  }
  if (/^gemini-(?:2\.0|1\.5|1\.0)-/i.test(upstream) || /^gemini-pro$/i.test(upstream)) {
    return DEFAULT_GEMINI_CAPTION_MODEL;
  }
  return upstream;
}

function resolveCloudSttModel(
  provider: 'groq' | 'openai' | 'gemini',
  configuredModel?: string
): string {
  const raw = String(configuredModel || '').trim();
  if (provider === 'gemini') {
    return normalizeGeminiCaptionModelId(raw) || DEFAULT_GEMINI_CAPTION_MODEL;
  }
  if (provider === 'groq') {
    if (raw && /whisper/i.test(raw)) return raw;
    return 'whisper-large-v3-turbo';
  }
  if (raw && /(whisper|transcribe)/i.test(raw)) return raw;
  return 'whisper-1';
}

export function pickAllCloudSttCredentials(): CloudSttCredential[] {
  const vault = loadAiVaultConfig();
  const baseOrder: Array<'gemini' | 'groq' | 'openai'> = ['groq', 'gemini', 'openai'];
  const orderedProviders: Array<'gemini' | 'groq' | 'openai'> = [];
  const active = vault.activeProvider;
  if (active === 'groq' || active === 'openai' || active === 'gemini') {
    orderedProviders.push(active);
  }
  for (const p of baseOrder) {
    if (!orderedProviders.includes(p)) orderedProviders.push(p);
  }

  const out: CloudSttCredential[] = [];
  for (const p of orderedProviders) {
    const key = (vault.keys[p] || '').trim();
    if (!key) continue;
    out.push({
      provider: p,
      apiKey: key,
      model: resolveCloudSttModel(p, vault.models?.[p]),
    });
  }
  return out;
}

export function pickCloudSttCredentials(): CloudSttCredential | null {
  return pickAllCloudSttCredentials()[0] ?? null;
}

export interface AudioSpeechSlice {
  startSample: number;
  endSample: number;
  speechStartSec: number;
  speechEndSec: number;
}

/**
 * Splits 16kHz PCM audio strictly on quiet silent pauses between 10..maxChunkSec,
 * preventing mid-word cuts and recording exact active-speech bounds for timestamp sync.
 */
export function splitAudioAtSilenceBoundaries(
  audio16k: Float32Array,
  minChunkSec: number = 9,
  maxChunkSec: number = 17,
  sampleRate: number = 16000
): AudioSpeechSlice[] {
  if (audio16k.length === 0) return [];
  const winSamples = Math.max(160, Math.round(sampleRate * 0.02)); // 20ms frame
  const totalFrames = Math.ceil(audio16k.length / winSamples);
  const frameRms = new Float32Array(totalFrames);
  const frameVocalRatio = new Float32Array(totalFrames);
  const frameZcr = new Float32Array(totalFrames);
  let peakRms = 0;

  // Lightweight 1-pole DC/sub-bass blocker (~75Hz) + 2-tap HF attenuator (~3.5kHz)
  const hpAlpha = 0.03;
  let lpState = 0;
  let prevHp = 0;

  for (let f = 0; f < totalFrames; f++) {
    const s0 = f * winSamples;
    const s1 = Math.min(audio16k.length, s0 + winSamples);
    const n = Math.max(1, s1 - s0);
    let sumSq = 0;
    let vocalSq = 0;
    let zcrCount = 0;
    let prevSample = s0 > 0 ? audio16k[s0 - 1] : 0;

    for (let i = s0; i < s1; i++) {
      const v = audio16k[i];
      sumSq += v * v;
      if ((v >= 0 && prevSample < 0) || (v < 0 && prevSample >= 0)) zcrCount++;
      prevSample = v;

      lpState += hpAlpha * (v - lpState);
      const hp = v - lpState;
      const bp = 0.5 * (hp + prevHp);
      prevHp = hp;
      vocalSq += bp * bp;
    }
    const rms = Math.sqrt(sumSq / n);
    const vocalRms = Math.sqrt(vocalSq / n);
    frameRms[f] = rms;
    frameVocalRatio[f] = rms > 1e-6 ? vocalRms / rms : 0;
    frameZcr[f] = zcrCount / n;
    if (rms > peakRms) peakRms = rms;
  }

  // Adaptive BGM-resistant threshold using quietest 3%/8% floor & 92% vocal peak;
  // capped safely below highRms so <3%-silence jump-cut speech and softer speakers are never dropped.
  const sortedRms = Array.from(frameRms).sort((a, b) => a - b);
  const quietRms = sortedRms[Math.floor(sortedRms.length * 0.03)] || 0;
  const floorRms = sortedRms[Math.floor(sortedRms.length * 0.08)] || 0;
  const highRms = sortedRms[Math.floor(sortedRms.length * 0.92)] || peakRms;
  const hasBgmContrast = quietRms > 0.008 && highRms > quietRms * 1.45;
  const speechThreshold = hasBgmContrast
    ? Math.min(highRms * 0.6, Math.min(quietRms * 1.35, quietRms + (highRms - quietRms) * 0.08))
    : Math.min(
        Math.max(0.004, highRms * 0.32),
        Math.max(0.005, floorRms + (highRms - floorRms) * 0.14)
      );

  const isVocalFrame = (f: number): boolean =>
    frameRms[f] >= speechThreshold && frameVocalRatio[f] >= 0.3 && frameZcr[f] <= 0.55;

  // Extract genuine contiguous vocal islands (bridging brief < 0.85s pauses) so mid-sentence breathing never breaks context
  const rawIslands: Array<{ fStart: number; fEnd: number }> = [];
  const bridgeFrames = Math.round(0.85 / (winSamples / sampleRate));
  const padFrames = Math.round(0.18 / (winSamples / sampleRate));
  let curStart = -1;
  let silentRun = 0;

  for (let f = 0; f < totalFrames; f++) {
    if (isVocalFrame(f)) {
      if (curStart < 0) curStart = f;
      silentRun = 0;
    } else if (curStart >= 0) {
      silentRun++;
      if (silentRun >= bridgeFrames) {
        rawIslands.push({ fStart: curStart, fEnd: Math.max(curStart, f - silentRun) });
        curStart = -1;
        silentRun = 0;
      }
    }
  }
  if (curStart >= 0) {
    rawIslands.push({ fStart: curStart, fEnd: Math.max(curStart, totalFrames - 1 - silentRun) });
  }

  // Reject sustained steady BGM / non-vocal islands (flat envelope over continuous background or non-vocal spectrum)
  const vocalIslands = rawIslands.filter((isl) => {
    const frameCount = isl.fEnd - isl.fStart + 1;
    const islDurSec = (frameCount * winSamples) / sampleRate;
    let sumRms = 0;
    let sumVoc = 0;
    let sumZcr = 0;
    let activeCount = 0;
    for (let f = isl.fStart; f <= isl.fEnd; f++) {
      if (frameRms[f] >= speechThreshold * 0.6) {
        sumRms += frameRms[f];
        sumVoc += frameVocalRatio[f];
        sumZcr += frameZcr[f];
        activeCount++;
      }
    }
    if (activeCount === 0) return false;
    const meanRms = sumRms / activeCount;
    const avgVoc = sumVoc / activeCount;
    const avgZcr = sumZcr / activeCount;
    if (avgVoc < 0.3 || avgZcr > 0.55) return false;

    let varSq = 0;
    for (let f = isl.fStart; f <= isl.fEnd; f++) {
      if (frameRms[f] >= speechThreshold * 0.6) {
        const d = frameRms[f] - meanRms;
        varSq += d * d;
      }
    }
    const cv = Math.sqrt(varSq / activeCount) / Math.max(1e-5, meanRms);
    if (islDurSec >= 2.5 && hasBgmContrast && cv < 0.08 && meanRms < quietRms * 1.4) {
      return false;
    }
    if (islDurSec >= 4.0 && meanRms < 0.008 && cv < 0.03) {
      return false;
    }
    return true;
  });

  const slices: AudioSpeechSlice[] = [];
  const minSamples = Math.round(minChunkSec * sampleRate);
  const maxSamples = Math.round(maxChunkSec * sampleRate);

  for (const isl of vocalIslands) {
    const islStartSample = Math.max(0, (isl.fStart - padFrames) * winSamples);
    const islEndSample = Math.min(audio16k.length, (isl.fEnd + 1 + padFrames) * winSamples);
    let cursor = islStartSample;

    while (cursor < islEndSample) {
      const targetMin = Math.min(islEndSample, cursor + minSamples);
      const targetMax = Math.min(islEndSample, cursor + maxSamples);
      let splitSample = targetMax;
      if (targetMax < islEndSample && targetMin < targetMax) {
        let bestF = Math.floor(targetMax / winSamples);
        let low = Number.POSITIVE_INFINITY;
        const fA = Math.floor(targetMin / winSamples);
        const fB = Math.min(totalFrames - 1, Math.floor(targetMax / winSamples));
        for (let f = fA; f <= fB; f++) {
          if (frameRms[f] < low) {
            low = frameRms[f];
            bestF = f;
          }
        }
        splitSample = Math.min(islEndSample, (bestF + 1) * winSamples);
        if (splitSample <= cursor) splitSample = targetMax;
      }

      const f0 = Math.floor(cursor / winSamples);
      const f1 = Math.min(totalFrames - 1, Math.floor((splitSample - 1) / winSamples));
      let activeA = -1;
      let activeB = -1;
      for (let f = f0; f <= f1; f++) {
        if (isVocalFrame(f)) {
          if (activeA < 0) activeA = f;
          activeB = f;
        }
      }
      if (activeA >= 0 && activeB >= activeA) {
        slices.push({
          startSample: cursor,
          endSample: splitSample,
          speechStartSec: Number(((activeA * winSamples) / sampleRate).toFixed(2)),
          speechEndSec: Number(
            Math.min(splitSample / sampleRate, ((activeB + 1) * winSamples) / sampleRate).toFixed(2)
          ),
        });
      }
      cursor = splitSample;
    }
  }

  return slices;
}

export function sliceAudioAtNaturalPauses(
  audio16k: Float32Array,
  minChunkSec: number = 14,
  targetChunkSec: number = 20,
  maxChunkSec: number = 26,
  sampleRate: number = 16000
): Array<{ startSample: number; endSample: number }> {
  if (audio16k.length === 0) return [];
  const maxSamples = Math.max(sampleRate, Math.round(maxChunkSec * sampleRate));
  if (audio16k.length <= maxSamples) {
    return [{ startSample: 0, endSample: audio16k.length }];
  }

  const minSamples = Math.max(sampleRate, Math.round(minChunkSec * sampleRate));
  const targetSamples = Math.max(minSamples, Math.round(targetChunkSec * sampleRate));
  const winSamples = Math.max(640, Math.round(0.16 * sampleRate)); // 160ms pause valley scan (avoids mid-word stops)
  const slices: Array<{ startSample: number; endSample: number }> = [];

  let cursor = 0;
  while (cursor < audio16k.length) {
    const remaining = audio16k.length - cursor;
    if (remaining <= maxSamples) {
      slices.push({ startSample: cursor, endSample: audio16k.length });
      break;
    }

    const scanStart = Math.min(audio16k.length - winSamples, cursor + minSamples);
    const scanEnd = Math.min(audio16k.length - winSamples, cursor + maxSamples);
    let bestEnd = Math.min(audio16k.length, cursor + targetSamples);
    let bestScore = Infinity;

    for (let pos = scanStart; pos <= scanEnd; pos += Math.max(160, Math.floor(winSamples / 2))) {
      let sumSq = 0;
      let count = 0;
      for (let s = pos; s < pos + winSamples && s < audio16k.length; s += 8) {
        const a = audio16k[s];
        sumSq += a * a;
        count++;
      }
      const winRms = Math.sqrt(sumSq / Math.max(1, count));
      // Small bias toward targetChunkSec when multiple pure pauses exist
      const distPenalty = (Math.abs(pos - (cursor + targetSamples)) / sampleRate) * 0.002;
      const score = winRms + distPenalty;
      if (score < bestScore) {
        bestScore = score;
        bestEnd = pos + Math.floor(winSamples / 2);
      }
    }

    const clampedEnd = Math.max(cursor + sampleRate, Math.min(audio16k.length, bestEnd));
    slices.push({ startSample: cursor, endSample: clampedEnd });
    cursor = clampedEnd;
  }

  return slices;
}

export function sliceAudioFixed25s(
  audio16k: Float32Array,
  chunkSec: number = 25,
  sampleRate: number = 16000
): AudioSpeechSlice[] {
  if (audio16k.length === 0) return [];
  const chunkSamples = Math.max(sampleRate, Math.round(chunkSec * sampleRate));
  const totalChunks = Math.max(1, Math.ceil(audio16k.length / chunkSamples));
  const out: AudioSpeechSlice[] = [];

  for (let cIdx = 0; cIdx < totalChunks; cIdx++) {
    const startSample = cIdx * chunkSamples;
    const endSample = Math.min(audio16k.length, startSample + chunkSamples);
    let peak = 0;
    for (let i = startSample; i < endSample; i += 16) {
      const v = Math.abs(audio16k[i]);
      if (v > peak) {
        peak = v;
        if (peak >= 0.0005) break;
      }
    }
    if (peak < 0.0005) {
      // Check dense samples in case narrow transient was missed by stride-16 scan
      for (let i = startSample; i < endSample; i++) {
        const v = Math.abs(audio16k[i]);
        if (v > peak) {
          peak = v;
          if (peak >= 0.0005) break;
        }
      }
    }
    if (peak < 0.0005) continue;

    out.push({
      startSample,
      endSample,
      speechStartSec: Number((startSample / sampleRate).toFixed(2)),
      speechEndSec: Number((endSample / sampleRate).toFixed(2)),
    });
  }
  return out;
}

function buildGeminiModelTryList(primaryModel?: string): string[] {
  const normalized = normalizeGeminiCaptionModelId(primaryModel);
  const raw = [normalized, ...GEMINI_STT_CASCADE, ...GEMINI_MODEL_CASCADE].filter(
    (m) => Boolean(m) && !isRetiredGeminiModelId(m)
  );
  return Array.from(new Set(raw));
}

async function discoverLiveGeminiCaptionModels(apiKey: string): Promise<string[]> {
  try {
    const resp = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'GET',
        signal: AbortSignal.timeout(4000),
      }
    );
    if (!resp.ok) return [];
    const json: any = await resp.json().catch(() => null);
    const items = Array.isArray(json?.models) ? json.models : [];
    const candidates: string[] = [];
    for (const item of items) {
      const methods: string[] = Array.isArray(item?.supportedGenerationMethods)
        ? item.supportedGenerationMethods
        : [];
      if (!methods.includes('generateContent')) continue;
      const id = String(item?.name || '').trim().replace(/^models\//i, '');
      if (!id || !/^gemini/i.test(id)) continue;
      if (!/(flash|pro)/i.test(id)) continue;
      if (/embedding|embed|imagen|tts|aqa|image-generation|veo|lyria|native-audio|-image(?:$|[-_])/i.test(id)) {
        continue;
      }
      if (isRetiredGeminiModelId(id)) continue;
      candidates.push(id);
    }

    const scoreModel = (id: string): number => {
      let score = 0;
      if (/^gemini-4-hydrogen/i.test(id)) score += 0;
      else if (/^gemini-4-neon/i.test(id)) score += 2;
      else if (/^gemini-4-carbon/i.test(id)) score += 4;
      else if (/gemini-4/i.test(id)) score += 6;
      else if (/gemini-3\.8/i.test(id)) score += 10;
      else if (/gemini-3\.7/i.test(id)) score += 14;
      else if (/gemini-3\.6/i.test(id)) score += 17;
      else if (/gemini-3\.5/i.test(id)) score += 20;
      else if (/gemini-3\.1/i.test(id)) score += 25;
      else if (/gemini-3/i.test(id)) score += 30;
      else if (/gemini-2\.5/i.test(id)) score += 40;
      else score += 50;

      if (/flash-lite/i.test(id)) score += 2;
      else if (/flash/i.test(id)) score += 0;
      else if (/pro/i.test(id)) score += 4;

      if (/preview|exp/i.test(id)) score += 1;
      return score;
    };

    const sorted = Array.from(new Set(candidates)).sort((a, b) => scoreModel(a) - scoreModel(b));
    if (sorted.length > 0) {
      persistGeminiRuntimeDiscovery(apiKey, undefined, sorted);
    }
    return sorted;
  } catch {
    return [];
  }
}

async function fetchGeminiGenerateContentWithCascade(options: {
  apiKey: string;
  primaryModel?: string;
  body: Record<string, unknown>;
  timeoutMs: number;
  probeTimeoutMs?: number;
  signal?: AbortSignal;
}): Promise<{ model: string; json: any }> {
  const vault = loadAiVaultConfig();
  const vaultMatchesKey = (vault.keys?.gemini || '').trim() === options.apiKey.trim();
  const knownWorking = vaultMatchesKey ? normalizeGeminiCaptionModelId(vault.workingModels?.gemini) : '';
  const vaultDiscovered =
    vaultMatchesKey && Array.isArray(vault.discoveredGeminiModels)
      ? vault.discoveredGeminiModels
          .map((m) => normalizeGeminiCaptionModelId(m))
          .filter((m) => Boolean(m) && !isRetiredGeminiModelId(m))
      : [];
  const verifiedSet = new Set<string>([knownWorking, ...vaultDiscovered].filter(Boolean));

  const primary = normalizeGeminiCaptionModelId(options.primaryModel) || DEFAULT_GEMINI_CAPTION_MODEL;
  const staticModels = buildGeminiModelTryList(options.primaryModel);
  const probeMs = options.probeTimeoutMs ?? 6000;

  const tried = new Set<string>();
  let primaryError: string | null = null;
  let lastError = 'Gemini request failed';
  let saw404 = false;
  let consecutiveTimeouts = 0;
  let liveDiscoveredModels: string[] = [...vaultDiscovered];

  const tryModels = async (
    candidateModels: string[],
    reqTimeoutMs: number
  ): Promise<{ model: string; json: any } | null> => {
    for (const modelId of candidateModels) {
      if (options.signal?.aborted) throw new Error('CANCELLED_BY_USER');
      if (!modelId || tried.has(modelId)) continue;
      if (consecutiveTimeouts >= 2) break;
      tried.add(modelId);
      const combined = createCombinedAbortSignal(reqTimeoutMs, options.signal);
      try {
        let resp = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            modelId
          )}:generateContent?key=${encodeURIComponent(options.apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(options.body),
            signal: combined.signal,
          }
        );
        if (resp.status === 503 && modelId === primary && !options.signal?.aborted) {
          await new Promise((r) => setTimeout(r, 550));
          if (!options.signal?.aborted) {
            resp = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
                modelId
              )}:generateContent?key=${encodeURIComponent(options.apiKey)}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(options.body),
                signal: combined.signal,
              }
            );
          }
        }

        const json: any = await resp.json().catch(() => null);
        consecutiveTimeouts = 0;
        if (!resp.ok) {
          const msg = json?.error?.message || `Gemini HTTP ${resp.status}`;
          const errText = `${modelId}: ${msg}`;
          if (!primaryError) primaryError = errText;
          lastError = errText;
          if (resp.status === 404 || (resp.status === 400 && /model.*not\s*(found|supported)|unknown model|invalid model/i.test(msg))) {
            saw404 = true;
            continue;
          }
          if (resp.status === 429 || resp.status === 503) {
            continue;
          }
          throw new Error(primaryError || lastError);
        }

        persistGeminiRuntimeDiscovery(
          options.apiKey,
          modelId,
          liveDiscoveredModels.length > 0 ? liveDiscoveredModels : [modelId]
        );
        return { model: modelId, json };
      } catch (err: any) {
        if (options.signal?.aborted) throw new Error('CANCELLED_BY_USER');
        const msg = err?.message || 'Gemini timeout';
        if (err instanceof Error && msg.startsWith(`${modelId}:`)) {
          throw err;
        }
        const errText = `${modelId}: ${msg}`;
        if (!primaryError) primaryError = errText;
        lastError = errText;
        if (/timed out|abort|timeout/i.test(msg)) {
          consecutiveTimeouts++;
          continue;
        }
        throw err;
      } finally {
        combined.cleanup();
      }
    }
    return null;
  };

  // 1. Try selected model first — never truncate multimodal inlineData audio calls down to short ping probeMs
  const hasInlineAudioPayload = JSON.stringify(options.body).includes('inlineData');
  const effectiveFallbackTimeout = hasInlineAudioPayload
    ? Math.max(25000, Math.round(options.timeoutMs * 0.75))
    : probeMs;
  const primaryTimeout = hasInlineAudioPayload
    ? Math.max(35000, options.timeoutMs)
    : verifiedSet.has(primary)
    ? options.timeoutMs
    : verifiedSet.size > 0
    ? probeMs
    : Math.min(options.timeoutMs, Math.max(probeMs, options.timeoutMs >= 30000 ? 15000 : probeMs));
  const primaryHit = await tryModels([primary], primaryTimeout);
  if (primaryHit) return primaryHit;

  // 2. Immediately jump to persisted workingModels.gemini & vault-discovered models before dead preview IDs
  const priorityVerified = Array.from(
    new Set([...(knownWorking ? [knownWorking] : []), ...vaultDiscovered.slice(0, 4)])
  ).filter((m) => Boolean(m) && !tried.has(m));
  if (priorityVerified.length > 0) {
    const verifiedHit = await tryModels(priorityVerified, options.timeoutMs);
    if (verifiedHit) return verifiedHit;
  }

  // 3. On 404/timeout, immediately discover real key-supported models (4000ms) instead of probing 7+ dead preview IDs
  if ((saw404 || consecutiveTimeouts > 0) && consecutiveTimeouts < 2) {
    const liveModels = await discoverLiveGeminiCaptionModels(options.apiKey);
    if (liveModels.length > 0) {
      liveDiscoveredModels = Array.from(new Set([...liveModels, ...liveDiscoveredModels]));
      const rescueModels = liveModels.filter((m) => !tried.has(m)).slice(0, 4);
      const rescueHit = await tryModels(rescueModels, options.timeoutMs);
      if (rescueHit) return rescueHit;
    }
  }

  // 4. Static cascade fallback (uses audio-safe timeout for multimodal inlineData payloads, fast probeMs for text)
  const remainingStatic = staticModels.filter((m) => !tried.has(m));
  const staticHit = await tryModels(remainingStatic, effectiveFallbackTimeout);
  if (staticHit) return staticHit;

  throw new Error(
    primaryError && lastError && primaryError !== lastError
      ? `${primaryError} (fallback: ${lastError})`
      : primaryError || lastError
  );
}

export function extractGeminiResponseText(json: any): string {
  const parts = json?.candidates?.[0]?.content?.parts;
  if (Array.isArray(parts) && parts.length > 0) {
    const nonThought = parts
      .filter((p: any) => !p?.thought && typeof p?.text === 'string' && p.text.trim().length > 0)
      .map((p: any) => String(p.text));
    if (nonThought.length > 0) return nonThought.join('\n');
    const anyText = parts
      .filter((p: any) => typeof p?.text === 'string' && p.text.trim().length > 0)
      .map((p: any) => String(p.text));
    if (anyText.length > 0) return anyText.join('\n');
  }
  return '';
}

function parseFlexibleTimeSec(val: unknown): number | null {
  if (typeof val === 'number' && Number.isFinite(val)) return Math.max(0, val);
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return null;
    const asNum = Number(trimmed);
    if (Number.isFinite(asNum)) return Math.max(0, asNum);
    if (trimmed.includes(':')) {
      const parts = trimmed.replace(',', '.').split(':').map(Number);
      if (parts.every((n) => Number.isFinite(n))) {
        if (parts.length === 3) return Math.max(0, parts[0] * 3600 + parts[1] * 60 + parts[2]);
        if (parts.length === 2) return Math.max(0, parts[0] * 60 + parts[1]);
      }
    }
  }
  return null;
}

export function parseGeminiSegmentsJson(rawText: string): TranscribedSubtitleSegment[] {
  const cleanedJson = String(rawText || '').replace(/```json|```/gi, '').trim();
  if (!cleanedJson) return [];

  const unwrapArray = (parsed: unknown): any[] => {
    if (Array.isArray(parsed)) return parsed;
    if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      for (const key of ['segments', 'captions', 'subtitles', 'items', 'transcript', 'cues', 'data']) {
        if (Array.isArray(obj[key])) return obj[key] as any[];
      }
      for (const val of Object.values(obj)) {
        if (Array.isArray(val)) return val as any[];
      }
    }
    return [];
  };

  let parsedSegments: any[] = [];
  try {
    parsedSegments = unwrapArray(JSON.parse(cleanedJson));
  } catch {
    const arrMatch = cleanedJson.match(/\[[\s\S]*\]/);
    if (arrMatch) {
      try {
        parsedSegments = unwrapArray(JSON.parse(arrMatch[0]));
      } catch {
        parsedSegments = [];
      }
    }
  }

  const out: TranscribedSubtitleSegment[] = [];
  let cursorSec = 0;
  for (const s of parsedSegments) {
    if (!s || typeof s !== 'object') continue;
    const textCandidate = s.text ?? s.transcript ?? s.caption ?? s.content ?? '';
    const text = typeof textCandidate === 'string' ? textCandidate.trim() : '';
    if (!text) continue;

    const startParsed =
      parseFlexibleTimeSec(s.startTime) ??
      parseFlexibleTimeSec(s.start) ??
      parseFlexibleTimeSec(s.start_time) ??
      parseFlexibleTimeSec(s.from);
    const startTime = startParsed !== null ? startParsed : cursorSec;

    const durParsed = parseFlexibleTimeSec(s.duration) ?? parseFlexibleTimeSec(s.dur);
    const endParsed =
      parseFlexibleTimeSec(s.endTime) ??
      parseFlexibleTimeSec(s.end) ??
      parseFlexibleTimeSec(s.end_time) ??
      parseFlexibleTimeSec(s.to);
    const duration = Math.max(
      0.4,
      durParsed !== null && durParsed > 0
        ? durParsed
        : endParsed !== null && endParsed > startTime
        ? endParsed - startTime
        : 2.0
    );

    const trCandidate = s.translatedText ?? s.translation ?? s.translated ?? '';
    const translatedText = typeof trCandidate === 'string' && trCandidate.trim() ? trCandidate.trim() : undefined;

    out.push({
      startTime: Number(startTime.toFixed(2)),
      duration: Number(duration.toFixed(2)),
      text,
      ...(translatedText ? { translatedText } : {}),
    });
    cursorSec = startTime + duration;
  }

  return out;
}

function splitPlainTranscriptIntoTimedSegments(
  rawTranscript: string,
  chunkDurSec: number
): TranscribedSubtitleSegment[] {
  const clean = String(rawTranscript || '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/^[\[\{\s]+|[\]\}\s]+$/g, '')
    .trim();
  if (!clean || /^(ok|ready|received|understood|listening)[.!]?$/i.test(clean)) {
    return [];
  }
  const clauses = clean
    .split(/(?<=[。！？!?\.])\s*|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const parts = clauses.length > 0 ? clauses : [clean];
  const totalChars = Math.max(1, parts.reduce((acc, p) => acc + p.length, 0));
  const out: TranscribedSubtitleSegment[] = [];
  let cursor = 0;
  for (const part of parts) {
    const share = (part.length / totalChars) * chunkDurSec;
    const dur = Number(Math.max(0.5, share).toFixed(2));
    out.push({
      text: part,
      startTime: Number(cursor.toFixed(2)),
      duration: dur,
    });
    cursor += dur;
  }
  return out;
}

async function transcribeChunkWithGeminiLive(
  pcm16kChunk: Float32Array,
  apiKey: string,
  primaryModel: string,
  language?: string,
  translateToLang?: string,
  signal?: AbortSignal
): Promise<{ segments: TranscribedSubtitleSegment[]; model: string }> {
  let peak = 0;
  for (let i = 0; i < pcm16kChunk.length; i++) {
    const a = Math.abs(pcm16kChunk[i] || 0);
    if (a > peak) peak = a;
  }
  if (peak < 0.0025) {
    return { segments: [], model: primaryModel };
  }

  const primaryLang =
    language && language !== 'auto' ? language.toLowerCase().split('-')[0].trim() : '';
  const langIso = primaryLang.length === 2 ? primaryLang : '';
  const targetLangHint = translateToLang
    ? `Also include "translatedText" translated into natural colloquial spoken ${translateToLang} matching speaker roles and consistent pronouns (never literal word-by-word translation).`
    : '';
  const systemText = [
    'CRITICAL: You are a silent verbatim speech-to-text subtitle engine. NEVER reply conversationally, NEVER chat, and NEVER comment on the audio.',
    'Transcribe EVERY spoken word verbatim from the streamed 16kHz PCM audio with exact timestamps starting at 0.0.',
    langIso
      ? `The primary spoken language ISO code is "${langIso}". Do not omit fast speech or sentences.`
      : '',
    targetLangHint,
    'Output ONLY a valid raw JSON array (no markdown fences) where every element has: {"startTime": number, "duration": number, "text": string' +
      (translateToLang ? ', "translatedText": string' : '') +
      '}.',
  ]
    .filter(Boolean)
    .join('\n');

  const liveRes = await runGeminiLiveWithCascade({
    apiKey,
    primaryModel: isGeminiLiveModel(primaryModel) ? primaryModel : GEMINI_LIVE_MODELS[0],
    systemInstruction: systemText,
    userPrompt: 'Return ONLY the JSON array of verbatim spoken subtitles. Do not converse.',
    pcm16kChunk,
    timeoutMs: 32000,
    signal,
  });
  if (!liveRes.ok) {
    throw new Error(liveRes.error || 'Gemini Live WebSocket STT failed');
  }
  const chunkDurSec = Number(Math.max(1.0, pcm16kChunk.length / 16000).toFixed(2));
  const parsedFromMain = parseGeminiSegmentsJson(liveRes.text || liveRes.outputTranscription || '[]');
  if (parsedFromMain.length > 0) {
    return { segments: parsedFromMain, model: liveRes.model };
  }
  // Never turn conversational outputTranscription chatter into subtitles; use only server-side inputAudioTranscription ASR when JSON wasn't emitted
  if (liveRes.inputTranscription && liveRes.inputTranscription.trim()) {
    const asrSegs = splitPlainTranscriptIntoTimedSegments(liveRes.inputTranscription, chunkDurSec);
    if (asrSegs.length > 0) {
      return { segments: asrSegs, model: liveRes.model };
    }
  }
  return { segments: [], model: liveRes.model };
}

async function transcribeChunkWithGeminiDirect(
  audioBase64: string,
  mimeType: string,
  apiKey: string,
  primaryModel: string,
  language?: string,
  translateToLang?: string,
  signal?: AbortSignal,
  priorContextLines?: string[]
): Promise<{ segments: TranscribedSubtitleSegment[]; model: string }> {
  const primaryLang =
    language && language !== 'auto' ? language.toLowerCase().split('-')[0].trim() : '';
  const langIso = primaryLang.length === 2 ? primaryLang : '';
  const targetLangHint = translateToLang
    ? `Also include "translatedText" translated into natural colloquial spoken ${translateToLang} matching exact speaker roles and keeping pronouns 100% consistent across all lines (e.g., Bố/Con, Mẹ/Con, Anh/Em, Chú/Cháu — avoid literal translation or switching to tôi/bạn).`
    : '';
  const continuityHint =
    priorContextLines && priorContextLines.length > 0
      ? `Earlier scene dialogue reference (DO NOT re-transcribe or repeat these words; ONLY match speaker names & pronoun relationship): ${priorContextLines.join(' | ')}`
      : '';
  const promptText = [
    'Transcribe EVERY spoken word verbatim strictly as pronounced in the attached audio clip with exact phrase timestamps.',
    'Never guess or invent unpronounced words, never paraphrase, and never skip soft/child/fast voices or short interjections.',
    'Align "startTime" strictly to the exact moment the first syllable of each phrase begins (never include leading silence and never pull words from the next spoken sentence earlier).',
    'Split into a new cue at every natural pause (>= 0.25s) or sentence boundary so characters never show text before they speak it.',
    langIso
      ? `The primary spoken language ISO code is "${langIso}". Do not omit fast speech or sentences.`
      : '',
    continuityHint,
    targetLangHint,
    'Return ONLY a raw JSON array (no markdown fences) where every element has: {"startTime": number, "duration": number, "text": string' +
      (translateToLang ? ', "translatedText": string' : '') +
      '}.',
  ]
    .filter(Boolean)
    .join('\n');

  const { model: modelId, json } = await fetchGeminiGenerateContentWithCascade({
    apiKey,
    primaryModel,
    timeoutMs: 45000,
    signal,
    body: {
      contents: [
        {
          role: 'user',
          parts: [{ text: promptText }, { inlineData: { mimeType, data: audioBase64 } }],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
      },
    },
  });

  const rawText = extractGeminiResponseText(json) || '[]';
  const segments = parseGeminiSegmentsJson(rawText);

  return { segments, model: modelId };
}

export async function transcribeAudioSmart(
  audio16k: Float32Array,
  startTimeOffset: number,
  options: WhisperTranscribeOptions = {}
): Promise<{ segments: TranscribedSubtitleSegment[]; engineUsed: string; cloudError?: string }> {
  const { language = 'auto', engineMode = 'auto', bilingual = false, translateToLang, signal, onProgress: rawOnProgress } = options;
  let highWaterPct = 0;
  const onProgress = rawOnProgress
    ? (pct: number, label: string) => {
        const clamped = Math.max(highWaterPct, Math.min(100, Math.round(pct)));
        highWaterPct = clamped;
        rawOnProgress(clamped, label);
      }
    : undefined;
  if (signal?.aborted) throw new Error('CANCELLED_BY_USER');
  const rawAllCreds = engineMode !== 'local' ? pickAllCloudSttCredentials() : [];
  const allCreds =
    engineMode === 'live'
      ? rawAllCreds.filter((c) => c.provider === 'gemini')
      : rawAllCreds;
  const creds = allCreds[0] ?? null;
  let cloudError: string | undefined;

  if (engineMode !== 'local') {
    let serverHasKey = false;
    if (allCreds.length === 0) {
      try {
        const probeResp = await fetchCloudApi('/api/transcribe', {
          method: 'GET',
          signal: AbortSignal.timeout(3500),
        });
        const probeJson: any = await probeResp.json().catch(() => null);
        serverHasKey = Boolean(probeResp.ok && probeJson?.hasServerKey);
      } catch {
        serverHasKey = false;
      }
    }

    const candidateCreds: Array<CloudSttCredential | null> =
      allCreds.length > 0 ? allCreds : serverHasKey ? [null] : [];

    if (candidateCreds.length > 0) {
      const failedReasons: string[] = [];

      for (const cred of candidateCreds) {
        try {
          // Only use conversational Live WebSocket when user explicitly chose the Live API tab;
          // Auto & Cloud REST prefer deterministic Speech-to-JSON REST (3.1 Flash Lite / working REST) for high transcription/translation accuracy, rescuing to Live on 429/timeout.
          const isExplicitLiveMode = engineMode === 'live';
          const cloudAudioChunks = isExplicitLiveMode
            ? sliceAudioAtNaturalPauses(audio16k, 10, 14, 18, 16000)
            : cred?.provider === 'gemini'
            ? sliceAudioAtNaturalPauses(audio16k, 16, 20, 24, 16000)
            : sliceAudioAtNaturalPauses(audio16k, 24, 32, 40, 16000);
          const totalChunks = Math.max(1, cloudAudioChunks.length);
          const vaultSnapshot = cred?.provider === 'gemini' ? loadAiVaultConfig() : null;
          const discoveredRestModels = Array.isArray(vaultSnapshot?.discoveredGeminiModels)
            ? vaultSnapshot.discoveredGeminiModels.filter((m) => Boolean(m) && !isGeminiLiveModel(m))
            : [];
          const workingRestFallback =
            vaultSnapshot?.workingModels?.gemini && !isGeminiLiveModel(vaultSnapshot.workingModels.gemini)
              ? normalizeGeminiCaptionModelId(vaultSnapshot.workingModels.gemini)
              : discoveredRestModels.includes('gemini-3.1-flash-lite')
              ? 'gemini-3.1-flash-lite'
              : discoveredRestModels[0] || 'gemini-3.1-flash-lite';
          const verifiedWorkingGemini =
            cred?.provider === 'gemini' &&
            vaultSnapshot &&
            (vaultSnapshot.keys?.gemini || '').trim() === cred.apiKey &&
            vaultSnapshot.workingModels?.gemini &&
            !isGeminiLiveModel(vaultSnapshot.workingModels.gemini) &&
            Array.isArray(vaultSnapshot.discoveredGeminiModels) &&
            vaultSnapshot.discoveredGeminiModels.length > 0 &&
            !vaultSnapshot.discoveredGeminiModels.includes(cred.model)
              ? normalizeGeminiCaptionModelId(vaultSnapshot.workingModels.gemini)
              : '';
          const verifiedLiveModel =
            cred?.provider === 'gemini' &&
            vaultSnapshot &&
            (vaultSnapshot.keys?.gemini || '').trim() === cred.apiKey &&
            vaultSnapshot.workingModels?.gemini &&
            isGeminiLiveModel(vaultSnapshot.workingModels.gemini)
              ? vaultSnapshot.workingModels.gemini
              : '';
          let activeModel = isExplicitLiveMode
            ? isGeminiLiveModel(cred?.model)
              ? verifiedLiveModel &&
                (!vaultSnapshot?.discoveredGeminiModels?.length ||
                  !vaultSnapshot.discoveredGeminiModels.includes(cred?.model || ''))
                ? verifiedLiveModel
                : String(cred?.model || '')
              : verifiedLiveModel || GEMINI_LIVE_MODELS[0]
            : cred?.provider === 'gemini' && isGeminiLiveModel(cred.model)
            ? workingRestFallback
            : verifiedWorkingGemini || cred?.model || '';
          let preferDirectGemini = false;
          let lastNonFatalLiveError = '';
          let completedChunks = 0;
          const chunkResults: Array<TranscribedSubtitleSegment[]> = new Array(cloudAudioChunks.length)
            .fill(null)
            .map(() => []);

          const transcribeSingleChunk = async (
            ci: number,
            contextHintLines: string[]
          ): Promise<string[]> => {
            if (signal?.aborted) throw new Error('CANCELLED_BY_USER');
            const { startSample: s0, endSample: s1 } = cloudAudioChunks[ci];
            const pcmSlice = audio16k.subarray(s0, s1);
            let slicePeak = 0;
            for (let si = 0; si < pcmSlice.length; si += 32) {
              const amp = Math.abs(pcmSlice[si]);
              if (amp > slicePeak) {
                slicePeak = amp;
                if (slicePeak >= 0.0005) break;
              }
            }
            if (slicePeak < 0.0005) {
              completedChunks += 1;
              return [];
            }

            let chunkRawSegments: any[] | null = null;
            if (isExplicitLiveMode && cred?.provider === 'gemini') {
              try {
                const liveRes = await transcribeChunkWithGeminiLive(
                  pcmSlice,
                  cred.apiKey,
                  activeModel,
                  language,
                  translateToLang,
                  signal
                );
                chunkRawSegments = liveRes.segments;
                activeModel = liveRes.model;
              } catch (liveChunkErr) {
                if (signal?.aborted) throw new Error('CANCELLED_BY_USER');
                const errMsg = liveChunkErr instanceof Error ? liveChunkErr.message : String(liveChunkErr);
                if (/api[_ ]?key|invalid.*key|permission|401|403/i.test(errMsg)) {
                  throw liveChunkErr;
                }
                lastNonFatalLiveError = errMsg;
                chunkRawSegments = [];
              }
            } else {
              const wavBytes = encodeFloat32MonoToWavBytes(pcmSlice, 16000);
              const wavBase64 = uint8ToBase64(wavBytes);
              if (!preferDirectGemini) {
                const routeTimeout = cred?.provider === 'gemini' ? 9000 : 55000;
                const routeCombined = createCombinedAbortSignal(routeTimeout, signal);
                try {
                  const resp = await fetchCloudApi('/api/transcribe', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      ...(cred
                        ? { provider: cred.provider, apiKey: cred.apiKey, model: activeModel || cred.model }
                        : {}),
                      audioBase64: wavBase64,
                      mimeType: 'audio/wav',
                      language,
                      translateToLang,
                    }),
                    signal: routeCombined.signal,
                  });
                  const data: any = await resp.json().catch(() => null);
                  if (resp.ok && data?.ok && Array.isArray(data.segments)) {
                    if (data.segments.length === 0 && cred?.provider === 'gemini') {
                      preferDirectGemini = true;
                    } else {
                      chunkRawSegments = data.segments;
                      if (data.model) activeModel = String(data.model);
                    }
                  } else if (
                    cred?.provider === 'gemini' &&
                    (resp.status === 404 ||
                      resp.status === 413 ||
                      resp.status === 429 ||
                      resp.status === 500 ||
                      resp.status === 502 ||
                      resp.status === 503 ||
                      resp.status === 504 ||
                      !data)
                  ) {
                    preferDirectGemini = true;
                  } else {
                    throw new Error(data?.error || `Cloud STT HTTP ${resp.status}`);
                  }
                } catch (routeErr) {
                  if (signal?.aborted) throw new Error('CANCELLED_BY_USER');
                  if (cred?.provider === 'gemini') {
                    preferDirectGemini = true;
                  } else {
                    throw routeErr;
                  }
                } finally {
                  routeCombined.cleanup();
                }
              }

              if (preferDirectGemini && cred?.provider === 'gemini') {
                try {
                  const directRes = await transcribeChunkWithGeminiDirect(
                    wavBase64,
                    'audio/wav',
                    cred.apiKey,
                    activeModel || cred.model,
                    language,
                    translateToLang,
                    signal,
                    contextHintLines
                  );
                  chunkRawSegments = directRes.segments;
                  activeModel = directRes.model;

                  // Rescue missed speech segments: if a non-silent voiced chunk returned empty JSON, retry once cleanly without bias
                  if ((!chunkRawSegments || chunkRawSegments.length === 0) && slicePeak >= 0.012 && pcmSlice.length >= 16000) {
                    const rescueRes = await transcribeChunkWithGeminiDirect(
                      wavBase64,
                      'audio/wav',
                      cred.apiKey,
                      activeModel || cred.model,
                      language,
                      translateToLang,
                      signal
                    );
                    if (rescueRes.segments.length > 0) {
                      chunkRawSegments = rescueRes.segments;
                      activeModel = rescueRes.model;
                    }
                  }
                } catch (restErr) {
                  if (signal?.aborted) throw new Error('CANCELLED_BY_USER');
                  const restMsg = restErr instanceof Error ? restErr.message : String(restErr);
                  if (engineMode !== 'cloud' && /429|503|timed out|timeout|limit/i.test(restMsg) && typeof WebSocket !== 'undefined') {
                    const liveRescue = await transcribeChunkWithGeminiLive(
                      pcmSlice,
                      cred.apiKey,
                      verifiedLiveModel || GEMINI_LIVE_MODELS[0],
                      language,
                      translateToLang,
                      signal
                    );
                    chunkRawSegments = liveRescue.segments;
                    activeModel = liveRescue.model;
                  } else {
                    throw restErr;
                  }
                }
              }
            }

            const offsetSec = startTimeOffset + s0 / 16000;
            const chunkTexts: string[] = [];
            const mapped: TranscribedSubtitleSegment[] = [];
            for (const seg of chunkRawSegments || []) {
              const segText = String(seg.text || '').trim();
              if (segText) chunkTexts.push(segText);
              mapped.push({
                text: segText,
                ...(typeof seg.translatedText === 'string' && seg.translatedText.trim()
                  ? { translatedText: seg.translatedText.trim() }
                  : {}),
                startTime: Number((offsetSec + Math.max(0, Number(seg.startTime) || 0)).toFixed(2)),
                duration: Number(Math.max(0.4, Number(seg.duration) || 1.8).toFixed(2)),
              });
            }
            chunkResults[ci] = mapped;
            completedChunks += 1;
            const donePct = Math.min(94, 30 + Math.round((completedChunks / totalChunks) * 62));
            onProgress?.(
              donePct,
              isExplicitLiveMode
                ? `Đang chép lời Gemini Live (${completedChunks}/${totalChunks})...`
                : cred
                ? `Đang chép lời Cloud ${cred.provider.toUpperCase()} (${completedChunks}/${totalChunks})...`
                : `Đang chép lời Cloud Server (${completedChunks}/${totalChunks})...`
            );
            return chunkTexts;
          };

          // Run chunk 0 first so route/model resolution & initial speaker pronouns are established cleanly,
          // then parallelize remaining chunks for Gemini/Cloud REST (~3x-4x faster: 10-15s on typical videos).
          onProgress?.(
            32,
            isExplicitLiveMode
              ? `Đang chép lời Gemini Live (1/${totalChunks})...`
              : cred
              ? `Đang chép lời Cloud ${cred.provider.toUpperCase()} (1/${totalChunks})...`
              : `Đang chép lời Cloud Server (1/${totalChunks})...`
          );
          const firstChunkTexts = await transcribeSingleChunk(0, []);
          const anchorContextLines = firstChunkTexts.slice(0, 4);

          if (cloudAudioChunks.length > 1) {
            const canParallelizeChunks = !isExplicitLiveMode && cred?.provider === 'gemini';
            if (canParallelizeChunks) {
              const MAX_STT_CONCURRENCY = Math.min(3, cloudAudioChunks.length - 1);
              let nextCi = 1;
              const runSttWorker = async () => {
                while (nextCi < cloudAudioChunks.length && !signal?.aborted) {
                  const cur = nextCi++;
                  await transcribeSingleChunk(cur, anchorContextLines);
                }
              };
              await Promise.all(Array.from({ length: MAX_STT_CONCURRENCY }, () => runSttWorker()));
            } else {
              let trailingContextLines = [...anchorContextLines];
              for (let ci = 1; ci < cloudAudioChunks.length; ci++) {
                const cTexts = await transcribeSingleChunk(ci, trailingContextLines);
                if (cTexts.length > 0) trailingContextLines = cTexts.slice(-3);
              }
            }
          }

          const allSegs: TranscribedSubtitleSegment[] = chunkResults.flat();

          onProgress?.(97, 'Đang tách câu & khớp nhịp giọng nói...');
          const balanced = await balanceAndTranslateCaptionSegments(allSegs, {
            bilingual,
            translateToLang,
            sourceLang: language,
            maxWordsPerCue: bilingual ? 12 : 9,
            maxCjkChars: bilingual ? 22 : 16,
            bridgeGapSec: 0,
            preserveCueBoundaries: true,
            reharmonizeMultiChunkWithLlm: totalChunks > 1,
            signal,
            onProgress,
          });
          const rawFinalSegs =
            balanced.length > 0
              ? balanced
              : allSegs.filter((s) => Boolean(s.text && s.text.trim()));
          const alignedSegs = alignSubtitleSegmentsToAudioEnergy(
            rawFinalSegs,
            audio16k,
            startTimeOffset,
            16000
          );
          const maxAudioEndSec = Number((startTimeOffset + audio16k.length / 16000).toFixed(3));
          const finalSegs = clampSubtitleSegmentsToTimelineEnd(alignedSegs, maxAudioEndSec);
          if (finalSegs.length > 0) {
            return {
              segments: finalSegs,
              engineUsed: cred
                ? `Cloud ${cred.provider} (${activeModel || cred.model})`
                : 'Cloud STT Server',
            };
          }
          failedReasons.push(
            lastNonFatalLiveError
              ? `${cred ? cred.provider.toUpperCase() : 'Server'}: ${lastNonFatalLiveError}`
              : `${cred ? cred.provider.toUpperCase() : 'Server'}: empty transcript`
          );
        } catch (err) {
          if (signal?.aborted) throw new Error('CANCELLED_BY_USER');
          const msg = err instanceof Error ? err.message : String(err);
          failedReasons.push(`${cred ? cred.provider.toUpperCase() : 'Server'}: ${msg}`);
        }
      }

      if (signal?.aborted) throw new Error('CANCELLED_BY_USER');
      if (failedReasons.length > 0) {
        cloudError = failedReasons.join(' | ');
        const strictLiveModel = Boolean(
          creds?.provider === 'gemini' && isGeminiLiveModel(creds.model)
        );
        if ((engineMode === 'cloud' || engineMode === 'live' || strictLiveModel) && creds) {
          throw new Error(cloudError);
        }
        onProgress?.(highWaterPct, `Cloud lỗi (${cloudError}) — chuyển Whisper trình duyệt...`);
      }
    } else if (engineMode === 'cloud' || engineMode === 'live') {
      cloudError = 'Chưa có API Key cho chế độ Cloud/Live — hệ thống đã tự chuyển sang Whisper Offline.';
      onProgress?.(Math.max(25, highWaterPct), cloudError);
    }
  }

  if (signal?.aborted) throw new Error('CANCELLED_BY_USER');

  // Self-Hosted Desktop Path: Prefer native Python Faster-Whisper (CUDA/CPU) when available
  try {
    const wavBytes = encodeFloat32MonoToWavBytes(audio16k, 16000);
    const wavBlob = new Blob([wavBytes.slice().buffer], { type: 'audio/wav' });
    const requestedPyModel =
      options.whisperModelSize && options.whisperModelSize !== 'auto'
        ? options.whisperModelSize
        : undefined;
    const pyFaster = await transcribeViaLocalPythonFasterWhisper(wavBlob, {
      language,
      model: requestedPyModel,
      signal,
    });
    if (pyFaster && pyFaster.segments.length > 0) {
      const flattenedWords = pyFaster.segments.flatMap((s) =>
        Array.isArray(s.words) ? s.words : []
      );
      const shifted: TranscribedSubtitleSegment[] =
        flattenedWords.length > 0
          ? splitTimedWordsIntoCues(flattenedWords, {
              maxLatinWords: bilingual ? 9 : 8,
              maxCjkChars: bilingual ? 18 : 14,
              pauseBreakSec: 0.42,
              maxCueDurationSec: 4.2,
              timeOffsetSec: startTimeOffset,
            })
          : pyFaster.segments.map((s) => ({
              text: s.text,
              startTime: Number((startTimeOffset + s.startTime).toFixed(2)),
              duration: s.duration,
            }));
      const balanced = await balanceAndTranslateCaptionSegments(shifted, {
        bilingual,
        translateToLang,
        sourceLang: language,
        maxWordsPerCue: bilingual ? 10 : 8,
        maxCjkChars: bilingual ? 18 : 14,
        bridgeGapSec: 0,
        preserveCueBoundaries: true,
        signal,
        onProgress,
      });
      const rawFinal = balanced.length > 0 ? balanced : shifted;
      const aligned = alignSubtitleSegmentsToAudioEnergy(rawFinal, audio16k, startTimeOffset, 16000);
      const maxEnd = Number((startTimeOffset + audio16k.length / 16000).toFixed(3));
      const finalSegs = clampSubtitleSegmentsToTimelineEnd(aligned, maxEnd);
      if (finalSegs.length > 0) {
        return {
          segments: finalSegs,
          engineUsed: pyFaster.engine,
          ...(cloudError ? { cloudError } : {}),
        };
      }
    }
  } catch (pyErr) {
    if (signal?.aborted || (pyErr instanceof Error && pyErr.message === 'CANCELLED_BY_USER')) {
      throw new Error('CANCELLED_BY_USER');
    }
  }

  const localSegments = await transcribeAudioWithWhisper(audio16k, startTimeOffset, options);
  return {
    segments: localSegments,
    engineUsed: 'Local Browser Whisper',
    ...(cloudError ? { cloudError } : {}),
  };
}

export interface CleanedWhisperRawChunk {
  clean: string;
  ts0: number | null | undefined;
  ts1: number | null | undefined;
}

/**
 * Collapses consecutive/cyclical repeated Whisper rawChunks inside a slice BEFORE timing,
 * and enforces a hallucination-spam density gate so BGM/singing loops never emit dozens of micro-strips.
 */
export function pruneWhisperSliceHallucinations(
  rawChunks: Array<{ text?: string; timestamp?: [number | null, number | null] }>,
  _sliceDurSec: number
): CleanedWhisperRawChunk[] {
  const validRaw: CleanedWhisperRawChunk[] = rawChunks
    .map((ch) => ({
      clean: collapseWhisperRepetitions(
        (ch.text || '')
          .replace(/\[BLANK_AUDIO\]/gi, '')
          .replace(/\[Music\]/gi, '')
          .replace(/\(âm thanh trống\)/gi, '')
          .trim()
      ),
      ts0: ch.timestamp?.[0],
      ts1: ch.timestamp?.[1],
    }))
    .filter((x) => x.clean.length > 0);

  if (validRaw.length === 0) return [];

  // Group into near-duplicate equivalence classes to detect runaway spam (>= 4 identical/near-identical chunks)
  const representatives: string[] = [];
  const itemGroup: number[] = [];
  const groupCounts: number[] = [];

  for (const item of validRaw) {
    let foundIdx = -1;
    for (let g = 0; g < representatives.length; g++) {
      if (isNearDuplicateText(representatives[g], item.clean)) {
        foundIdx = g;
        break;
      }
    }
    if (foundIdx === -1) {
      foundIdx = representatives.length;
      representatives.push(item.clean);
      groupCounts.push(0);
    }
    itemGroup.push(foundIdx);
    groupCounts[foundIdx]++;
  }

  // Non-destructive runaway spam guard: NEVER delete count >= 2 to 0, NEVER return [] when validRaw > 0.
  // Keep at least 1 occurrence per group and prune ONLY true runaway spam (>= 4 identical/near-identical chunks).
  const spamGroups = new Set<number>();
  for (let g = 0; g < representatives.length; g++) {
    if (groupCounts[g] >= 4) {
      spamGroups.add(g);
    }
  }

  const collapsed: CleanedWhisperRawChunk[] = [];
  const keptSpamOnce = new Set<number>();

  for (let i = 0; i < validRaw.length; i++) {
    const item = validRaw[i];
    const g = itemGroup[i];

    if (spamGroups.has(g)) {
      if (keptSpamOnce.has(g)) {
        continue;
      }
      keptSpamOnce.add(g);
    }

    // Collapse immediate consecutive duplicates while never dropping distinct fast speech
    const prev = collapsed[collapsed.length - 1];
    if (prev && isNearDuplicateText(prev.clean, item.clean)) {
      continue;
    }

    collapsed.push({ ...item });
  }

  // Safety guarantee: if validRaw was non-empty, never return []
  return collapsed.length > 0 ? collapsed : [{ ...validRaw[0] }];
}

export async function transcribeAudioWithWhisper(
  audio16k: Float32Array,
  startTimeOffset: number,
  options: WhisperTranscribeOptions = {}
): Promise<TranscribedSubtitleSegment[]> {
  const {
    language = 'auto',
    isMobile = false,
    accuracyMode = 'accurate',
    whisperModelSize = 'auto',
    bilingual = false,
    translateToLang,
    signal,
    onProgress,
  } = options;
  if (signal?.aborted) {
    throw new Error('CANCELLED_BY_USER');
  }

  let highestPct = 0;
  const emitProgress = (pct: number, msg: string) => {
    highestPct = Math.max(highestPct, Math.min(100, Math.round(pct)));
    onProgress?.(highestPct, msg);
  };

  emitProgress(22, 'Đang nạp thư viện Whisper AI...');
  const totalDur = audio16k.length / 16000;
  const isMobileDevice =
    isMobile ||
    (typeof window !== 'undefined' && window.innerWidth < 768) ||
    (typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent));
  const hasWebGpu = !isMobileDevice && (await detectWebGpuSupport());
  const execProfile = selectWhisperExecutionProfile({
    hasWebGpu,
    isMobileDevice,
    accuracyMode,
    whisperModelSize,
    language,
    totalDurationSec: totalDur,
  });
  let targetModelId = execProfile.modelId;

  if (!cachedPipelinePromise || cachedModelId !== targetModelId) {
    cachedModelId = targetModelId;
    cachedPipelinePromise = createWhisperPipeline(
      targetModelId,
      execProfile.device === 'wasm',
      emitProgress
    ).catch((err) => {
      cachedPipelinePromise = null;
      cachedModelId = null;
      throw err;
    });
  }

  let transcriber = await cachedPipelinePromise;
  const langEntry = WHISPER_243_LANGUAGES.find((l) => l.code === language);
  const whisperLang = langEntry?.whisperLang;

  // Contiguous fixed 25s slices (skipping only literal dead silence < 0.0005 peak) so NO spoken segments are ever dropped
  const speechSlices = sliceAudioFixed25s(audio16k, execProfile.chunkSec, 16000);
  const totalChunks = Math.max(1, speechSlices.length);
  const segments: TranscribedSubtitleSegment[] = [];
  let activeDevice: 'webgpu' | 'wasm' = execProfile.device;
  let lastSliceError: unknown = null;

  const runSliceInference = async (
    audioSlice: Float32Array,
    sliceOffsetSec: number,
    timeoutLabelPrefix: string
  ): Promise<{ segs: TranscribedSubtitleSegment[]; failed: boolean }> => {
    const localDurSec = audioSlice.length / 16000;
    const runWithTimeout = async (
      fn: any,
      inputSlice: Float32Array,
      timeoutMs: number,
      timeoutLabel: string,
      tsMode: 'word' | true
    ) => {
      if (signal?.aborted) throw new Error('CANCELLED_BY_USER');
      let timerId: ReturnType<typeof setTimeout> | undefined;
      let onAbort: (() => void) | undefined;
      try {
        return await Promise.race([
          fn(inputSlice, {
            return_timestamps: tsMode,
            chunk_length_s: 20,
            stride_length_s: 4,
            task: 'transcribe',
            ...(whisperLang ? { language: whisperLang } : {}),
          }),
          new Promise((_, reject) => {
            timerId = setTimeout(() => reject(new Error(timeoutLabel)), timeoutMs);
            if (signal) {
              onAbort = () => reject(new Error('CANCELLED_BY_USER'));
              signal.addEventListener('abort', onAbort, { once: true });
            }
          }),
        ]);
      } finally {
        if (timerId !== undefined) clearTimeout(timerId);
        if (signal && onAbort) signal.removeEventListener('abort', onAbort);
      }
    };

    const loadWasmFallbackModel = async (fallbackModelId: string) => {
      if (signal?.aborted) throw new Error('CANCELLED_BY_USER');
      targetModelId = fallbackModelId;
      cachedModelId = fallbackModelId;
      activeDevice = 'wasm';
      cachedPipelinePromise = createWhisperPipeline(fallbackModelId, true, emitProgress).catch(
        (err) => {
          cachedPipelinePromise = null;
          cachedModelId = null;
          throw err;
        }
      );
      transcriber = await cachedPipelinePromise;
      if (signal?.aborted) throw new Error('CANCELLED_BY_USER');
      return transcriber;
    };

    const runPreferredTs = async (
      fn: any,
      inputSlice: Float32Array,
      timeoutMs: number,
      label: string
    ): Promise<{ res: any; wordMode: boolean }> => {
      try {
        const res = await runWithTimeout(fn, inputSlice, timeoutMs, label, 'word');
        return { res, wordMode: true };
      } catch (wordErr) {
        if (signal?.aborted || (wordErr instanceof Error && wordErr.message === 'CANCELLED_BY_USER')) {
          throw new Error('CANCELLED_BY_USER');
        }
        const msg = wordErr instanceof Error ? wordErr.message : String(wordErr);
        // Only fall back to chunk timestamps immediately if backend doesn't support word timestamps
        if (/word|attention|timestamp|unsupported|dtype|invalid/i.test(msg)) {
          const res = await runWithTimeout(fn, inputSlice, timeoutMs, label, true);
          return { res, wordMode: false };
        }
        throw wordErr;
      }
    };

    const primaryTimeoutMs =
      activeDevice === 'wasm'
        ? Math.max(execProfile.chunkTimeoutMs, 75000)
        : execProfile.chunkTimeoutMs;
    let result: any = null;
    let usedWordMode = false;
    let sliceFailed = false;
    try {
      const out = await runPreferredTs(transcriber, audioSlice, primaryTimeoutMs, `${timeoutLabelPrefix} timeout`);
      result = out.res;
      usedWordMode = out.wordMode;
    } catch (firstErr) {
      if (signal?.aborted || (firstErr instanceof Error && firstErr.message === 'CANCELLED_BY_USER')) {
        throw new Error('CANCELLED_BY_USER');
      }
      lastSliceError = firstErr;
      sliceFailed = true;
      try {
        if (activeDevice === 'webgpu') {
          await loadWasmFallbackModel(targetModelId);
          const out = await runPreferredTs(transcriber, audioSlice, 75000, `${timeoutLabelPrefix} WASM timeout`);
          result = out.res;
          usedWordMode = out.wordMode;
          sliceFailed = false;
        } else {
          const stepDownModel = targetModelId.includes('whisper-small')
            ? 'onnx-community/whisper-base'
            : 'Xenova/whisper-tiny';
          await loadWasmFallbackModel(stepDownModel);
          result = await runWithTimeout(transcriber, audioSlice, 75000, `${timeoutLabelPrefix} WASM fallback timeout`, true);
          sliceFailed = false;
        }
      } catch (secondErr) {
        if (signal?.aborted || (secondErr instanceof Error && secondErr.message === 'CANCELLED_BY_USER')) {
          throw new Error('CANCELLED_BY_USER');
        }
        lastSliceError = secondErr;
        if (targetModelId !== 'Xenova/whisper-tiny') {
          try {
            await loadWasmFallbackModel('Xenova/whisper-tiny');
            result = await runWithTimeout(transcriber, audioSlice, 75000, `${timeoutLabelPrefix} WASM tiny timeout`, true);
            sliceFailed = false;
          } catch (thirdErr) {
            if (signal?.aborted || (thirdErr instanceof Error && thirdErr.message === 'CANCELLED_BY_USER')) {
              throw new Error('CANCELLED_BY_USER');
            }
            lastSliceError = thirdErr;
            return { segs: [], failed: true };
          }
        } else {
          return { segs: [], failed: true };
        }
      }
    }

    const rawChunks: Array<{ text?: string; timestamp?: [number | null, number | null] }> =
      Array.isArray(result?.chunks) && result.chunks.length > 0
        ? result.chunks
        : result?.text && String(result.text).trim()
        ? [{ text: String(result.text), timestamp: [0, localDurSec] }]
        : [];

    // Word-timestamp path: group exact word timestamps into tight phrase cues (no trailing hang!)
    if (usedWordMode && rawChunks.length >= 2) {
      const hasShortWordTokens = rawChunks.every(
        (ch) => !ch.text || ch.text.trim().split(/\s+/).length <= 3
      );
      if (hasShortWordTokens) {
        const cleanedWords: TimedWordToken[] = [];
        let runWord = '';
        let runCount = 0;
        for (const ch of rawChunks) {
          const clean = (ch.text || '')
            .replace(/\[BLANK_AUDIO\]/gi, '')
            .replace(/\[Music\]/gi, '')
            .replace(/\(âm thanh trống\)/gi, '')
            .replace(/\s+/g, ' ')
            .trim();
          const start = typeof ch.timestamp?.[0] === 'number' ? Math.max(0, ch.timestamp[0]) : Number.NaN;
          const end = typeof ch.timestamp?.[1] === 'number' ? Math.max(0, ch.timestamp[1]) : Number.NaN;
          if (!clean || !Number.isFinite(start)) continue;
          const norm = clean.toLowerCase();
          if (norm === runWord) {
            runCount += 1;
          } else {
            runWord = norm;
            runCount = 1;
          }
          // Only suppress runaway ASR loops (>= 4 consecutive identical tokens), never repeated common words
          if (runCount >= 4) continue;
          cleanedWords.push({ word: clean, start, end });
        }
        if (cleanedWords.length > 0) {
          const groupedFromWords = splitTimedWordsIntoCues(cleanedWords, {
            maxLatinWords: bilingual ? 9 : 8,
            maxCjkChars: bilingual ? 18 : 14,
            pauseBreakSec: 0.42,
            maxCueDurationSec: 4.2,
            timeOffsetSec: startTimeOffset + sliceOffsetSec,
          });
          if (groupedFromWords.length > 0) return { segs: groupedFromWords, failed: sliceFailed };
        }
      }
    }

    const validRaw = pruneWhisperSliceHallucinations(rawChunks, localDurSec);
    const estimateNaturalMaxDur = (txt: string) =>
      containsCjk(txt)
        ? Math.max(1.2, txt.length * 0.38 + 0.9)
        : Math.max(1.2, txt.split(/\s+/).length * 0.55 + 0.9);

    const outSegs: TranscribedSubtitleSegment[] = [];
    if (validRaw.length === 1) {
      const only = validRaw[0];
      const t0 = typeof only.ts0 === 'number' ? Math.max(0, only.ts0) : 0;
      const capEnd = Math.min(localDurSec, t0 + estimateNaturalMaxDur(only.clean));
      const t1 =
        typeof only.ts1 === 'number' && only.ts1 > t0
          ? Math.min(capEnd, only.ts1)
          : capEnd;
      outSegs.push({
        text: only.clean,
        startTime: Number((startTimeOffset + sliceOffsetSec + t0).toFixed(2)),
        duration: Number(Math.max(0.4, t1 - t0).toFixed(2)),
      });
    } else {
      let prevEndInSlice = 0;
      for (const item of validRaw) {
        const rawStart =
          typeof item.ts0 === 'number' ? Math.max(0, item.ts0) : prevEndInSlice;
        const tsStart = Math.max(0, Math.min(Math.max(0, localDurSec - 0.15), rawStart));
        const maxNatural = estimateNaturalMaxDur(item.clean);
        const tsEnd =
          typeof item.ts1 === 'number' && item.ts1 > tsStart
            ? Math.min(localDurSec, tsStart + maxNatural, item.ts1)
            : Math.min(localDurSec, tsStart + maxNatural * 0.8);
        const dur = Math.max(0.35, tsEnd - tsStart);
        prevEndInSlice = Math.min(localDurSec, tsStart + dur);

        outSegs.push({
          text: item.clean,
          startTime: Number((startTimeOffset + sliceOffsetSec + tsStart).toFixed(2)),
          duration: Number(dur.toFixed(2)),
        });
      }
    }
    return { segs: outSegs, failed: sliceFailed };
  };

  for (let cIdx = 0; cIdx < speechSlices.length; cIdx++) {
    if (signal?.aborted) {
      throw new Error('CANCELLED_BY_USER');
    }
    const spSlice = speechSlices[cIdx];
    const slice = audio16k.subarray(spSlice.startSample, spSlice.endSample);
    const chunkOffsetSec = spSlice.startSample / 16000;

    const pct = Math.min(95, 75 + Math.round((cIdx / totalChunks) * 20));
    emitProgress(
      pct,
      `Đang nhận diện giọng nói (${cIdx + 1}/${totalChunks})...`
    );
    await new Promise((r) => setTimeout(r, 0));

    const sliceRun = await runSliceInference(slice, chunkOffsetSec, `Chunk ${cIdx + 1}`);
    let sliceSegs = sliceRun.segs;
    // If a full 25s slice failed/timed out and left a silent hole, split into 2 halves and retry once!
    if (sliceSegs.length === 0 && sliceRun.failed && slice.length > 16000 * 6) {
      const mid = Math.floor(slice.length / 2);
      const firstHalf = await runSliceInference(slice.subarray(0, mid), chunkOffsetSec, `Chunk ${cIdx + 1}a`);
      const secondHalf = await runSliceInference(slice.subarray(mid), chunkOffsetSec + mid / 16000, `Chunk ${cIdx + 1}b`);
      sliceSegs = [...firstHalf.segs, ...secondHalf.segs];
    }
    segments.push(...sliceSegs);
  }

  if (segments.length === 0 && lastSliceError) {
    throw lastSliceError;
  }

  if (signal?.aborted) {
    throw new Error('CANCELLED_BY_USER');
  }
  emitProgress(97, 'Đang tách câu & khớp nhịp giọng nói...');
  const balanced = await balanceAndTranslateCaptionSegments(segments, {
    bilingual,
    translateToLang,
    sourceLang: language,
    maxWordsPerCue: bilingual ? 10 : 8,
    maxCjkChars: bilingual ? 18 : 14,
    bridgeGapSec: 0,
    preserveCueBoundaries: true,
    signal,
    onProgress: emitProgress,
  });
  const baseSegs = balanced.length > 0 ? balanced : segments;
  const alignedSegs = alignSubtitleSegmentsToAudioEnergy(baseSegs, audio16k, startTimeOffset, 16000);
  const maxAudioEndSec = Number((startTimeOffset + audio16k.length / 16000).toFixed(3));
  const clampedSegs = clampSubtitleSegmentsToTimelineEnd(alignedSegs, maxAudioEndSec);
  emitProgress(99, 'Đang đồng bộ phụ đề lên Timeline...');
  return clampedSegs;
}

export function toGoogleTranslateCode(code?: string): string {
  if (!code || code === 'auto') return 'auto';
  const low = code.toLowerCase().trim();
  if (low === 'zh' || low === 'zh-cn') return 'zh-CN';
  if (low === 'zh-tw' || low === 'zh-hk') return 'zh-TW';
  if (low === 'pt-br') return 'pt';
  return low.split('-')[0];
}

function inferTranslateSourceLang(text: string, sl: string): string {
  if (sl && sl !== 'auto') return sl;
  if (/[\u3040-\u309f\u30a0-\u30ff]/.test(text)) return 'ja';
  if (/[\uac00-\ud7af]/.test(text)) return 'ko';
  if (/[\u4e00-\u9fff]/.test(text)) return 'zh-CN';
  if (/[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/i.test(text)) {
    return 'vi';
  }
  return 'auto';
}

export async function translateSubtitleLine(
  text: string,
  targetLangCode: string = 'vi',
  sourceLangCode: string = 'auto'
): Promise<string> {
  if (!text.trim()) return text;
  const tl = targetLangCode === 'auto' ? 'vi' : toGoogleTranslateCode(targetLangCode);
  const sl = inferTranslateSourceLang(text, toGoogleTranslateCode(sourceLangCode));
  if (sl === tl) return text;
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
      sl
    )}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(text)}`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (resp.ok) {
      const data = await resp.json();
      if (Array.isArray(data?.[0])) {
        const joined = data[0].map((part: any) => (Array.isArray(part) ? part[0] || '' : '')).join('').trim();
        if (joined) return joined;
      }
    }
  } catch {
    // Fall through to secondary translation endpoint
  }
  const isLatinOnly =
    /\p{Script=Latin}/u.test(text) && !/(?!\p{Script=Latin})\p{L}/u.test(text);
  const mmSl = sl === 'auto' ? (isLatinOnly ? 'en' : null) : sl;
  if (mmSl && mmSl !== tl) {
    try {
      const mmResp = await fetch(
        `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=${encodeURIComponent(
          `${mmSl}|${tl}`
        )}`,
        { signal: AbortSignal.timeout(5000) }
      );
      const mmData: any = await mmResp.json().catch(() => null);
      const translated = String(mmData?.responseData?.translatedText || '').trim();
      if (translated && !translated.toUpperCase().includes('INVALID LANGUAGE') && !translated.toUpperCase().includes('MYMEMORY WARNING')) {
        return translated;
      }
    } catch {
      // Offline fallback
    }
  }
  return text;
}

async function translateGtxContextBatch(
  lines: string[],
  sl: string,
  tl: string,
  signal?: AbortSignal
): Promise<string[] | null> {
  if (lines.length < 2) return null;
  const effSl = inferTranslateSourceLang(lines.join(' '), sl);
  const allMatchTarget = sl === 'auto' && lines.every((l) => inferTranslateSourceLang(l, sl) === tl);
  if (allMatchTarget) return lines;
  if (effSl === tl) return null;
  const nonce = Math.random().toString(36).slice(2, 8).toUpperCase();
  const markerPrefix = `[[TDO_${nonce}_`;
  if (lines.some((l) => l.includes('[[TDO_SEP_') || l.includes(markerPrefix))) return null;
  const markers = lines.slice(0, -1).map((_, idx) => `${markerPrefix}${idx}]]`);
  let payload = lines[0];
  for (let i = 0; i < markers.length; i++) {
    payload += `\n${markers[i]}\n${lines[i + 1]}`;
  }
  if (encodeURIComponent(payload).length > 6000) return null;
  const sig = createCombinedAbortSignal(8500, signal);
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
      effSl
    )}&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(payload)}`;
    const resp = await fetch(url, { signal: sig.signal });
    if (!resp.ok) return null;
    const data = await resp.json();
    if (!Array.isArray(data?.[0])) return null;
    const joined = data[0].map((part: any) => (Array.isArray(part) ? part[0] || '' : '')).join('');
    if (!joined) return null;
    const out: string[] = [];
    let rest = joined;
    for (let i = 0; i < markers.length; i++) {
      const mRe = new RegExp(`\\[\\[\\s*TDO_${nonce}_${i}\\s*\\]\\]`, 'i');
      const match = mRe.exec(rest);
      if (!match || match.index === undefined) return null;
      out.push(normalizeCjkSpacing(rest.slice(0, match.index).replace(/\s+/g, ' ').trim()));
      rest = rest.slice(match.index + match[0].length);
    }
    out.push(normalizeCjkSpacing(rest.replace(/\s+/g, ' ').trim()));
    return out.length === lines.length ? out.map((s, i) => s || lines[i]) : null;
  } catch {
    return null;
  } finally {
    sig.cleanup();
  }
}

const subtitleTranslationCache = new Map<string, string>();

export function clearTranslationCache(): void {
  subtitleTranslationCache.clear();
}

export interface TranslateBatchOptions {
  preserveDialogueSequence?: boolean;
  llmOnly?: boolean;
}

export async function translateSubtitlesBatch(
  lines: string[],
  targetLangCode: string = 'vi',
  sourceLangCode: string = 'auto',
  onProgress?: (done: number, total: number) => void,
  signal?: AbortSignal,
  options: TranslateBatchOptions = {}
): Promise<string[]> {
  if (signal?.aborted) {
    throw new Error('CANCELLED_BY_USER');
  }
  if (lines.length === 0) return [];
  const tl = targetLangCode === 'auto' ? 'vi' : toGoogleTranslateCode(targetLangCode);
  const sl = toGoogleTranslateCode(sourceLangCode);
  const preserveSeq = Boolean(options.preserveDialogueSequence);

  // Normalize inter-CJK spacing & (unless harmonizing full sequence) deduplicate cached lines
  const normalizedLines = lines.map((l) =>
    normalizeCjkSpacing(String(l || '')).replace(/\s+/g, ' ').trim()
  );
  const uniqueLines: string[] = [];
  const uniqueIdxByNorm = new Map<string, number>();
  const lineToUniqueIdx: number[] = new Array(lines.length).fill(-1);

  for (let i = 0; i < normalizedLines.length; i++) {
    const norm = normalizedLines[i];
    if (!norm) continue;
    if (preserveSeq) {
      lineToUniqueIdx[i] = uniqueLines.length;
      uniqueLines.push(norm);
      continue;
    }
    const cacheKey = `${sl}->${tl}::${norm}`;
    if (subtitleTranslationCache.has(cacheKey)) continue;
    let uIdx = uniqueIdxByNorm.get(norm);
    if (uIdx === undefined) {
      uIdx = uniqueLines.length;
      uniqueIdxByNorm.set(norm, uIdx);
      uniqueLines.push(norm);
    }
    lineToUniqueIdx[i] = uIdx;
  }

  const buildOutput = (): string[] =>
    normalizedLines.map((norm, i) => {
      if (!norm) return lines[i] || '';
      const cacheKey = `${sl}->${tl}::${norm}`;
      return subtitleTranslationCache.get(cacheKey) || norm;
    });

  const storeCache = (srcNorm: string, translated: string) => {
    const val = String(translated || '').trim();
    if (!val) return;
    if (subtitleTranslationCache.size >= 2000) {
      const oldestKey = subtitleTranslationCache.keys().next().value;
      if (oldestKey !== undefined) subtitleTranslationCache.delete(oldestKey);
    }
    subtitleTranslationCache.set(`${sl}->${tl}::${srcNorm}`, val);
  };

  if (uniqueLines.length === 0) {
    onProgress?.(lines.length, lines.length);
    return buildOutput();
  }

  // 1. Prefer context-aware LLM batch translation when user configured an AI API key (cascade across vault providers)
  const vault = loadAiVaultConfig();
  const active = vault.activeProvider;
  const providerOrder: AiProviderId[] = [];
  if (active && (vault.keys[active] || '').trim()) {
    providerOrder.push(active);
  }
  for (const p of ['gemini', 'groq', 'openai', 'openrouter', 'anthropic'] as AiProviderId[]) {
    if (!providerOrder.includes(p) && (vault.keys[p] || '').trim()) {
      providerOrder.push(p);
    }
  }

  for (const llmProvider of providerOrder) {
    const effectiveKey = (vault.keys[llmProvider] || '').trim();
    if (!effectiveKey) continue;
    const providerMeta = AI_PROVIDER_CATALOG.find((p) => p.id === llmProvider);
    const effectiveModel =
      llmProvider === 'gemini'
        ? normalizeGeminiCaptionModelId(vault.models?.gemini) || DEFAULT_GEMINI_CAPTION_MODEL
        : (vault.models?.[llmProvider] || '').trim() || providerMeta?.defaultModel || 'gpt-4o-mini';

    const LLM_BATCH = preserveSeq ? 80 : 36;
    let llmSucceeded = true;
    const uniqueTranslated = new Array<string>(uniqueLines.length).fill('');
    let activeGeminiModel = effectiveModel;
    let continuityPairs: string[] = [];

    for (let start = 0; start < uniqueLines.length; start += LLM_BATCH) {
      if (signal?.aborted) {
        throw new Error('CANCELLED_BY_USER');
      }
      const slice = uniqueLines.slice(start, start + LLM_BATCH);
      onProgress?.(Math.min(lines.length, start), lines.length);
      try {
        const numbered = slice.map((t, i) => `${i}: ${t}`).join('\n');
        const continuityNote =
          continuityPairs.length > 0
            ? `\nPrevious translated dialogue continuity (MUST preserve the exact same speaker pronouns/relationships):\n${continuityPairs.join('\n')}`
            : '';
        const systemPrompt = [
          `You are a professional video subtitle & dubbing translator translating sequential dialogue from ${sl === 'auto' ? 'the spoken language' : sl} into natural everyday spoken ${tl}.`,
          'Rules:',
          '1. Read ALL lines first to infer exact speaker roles and relationships (e.g. parent-child -> con/mẹ/bố, siblings/couples -> anh/em, friends -> cậu/tớ or mày/tao or mình/bạn depending on tone). Keep pronouns 100% consistent across every single line — NEVER switch abruptly to robotic tôi/bạn.',
          '2. Translate colloquial idioms, humor, and implicit subjects naturally in spoken tone rather than stiff word-by-word literal translation.',
          '3. Return ONLY a JSON array of exact length ' + slice.length + ' containing the translated strings in exact order.' + continuityNote,
        ].join('\n');
        let translatedArr: string[] | null = null;

        if (llmProvider === 'gemini') {
          if (isGeminiLiveModel(activeGeminiModel)) {
            const liveTx = await runGeminiLiveWithCascade({
              apiKey: effectiveKey,
              primaryModel: activeGeminiModel,
              systemInstruction: systemPrompt,
              userPrompt: numbered,
              timeoutMs: 18000,
              signal,
            });
            if (signal?.aborted) {
              throw new Error('CANCELLED_BY_USER');
            }
            if (liveTx.ok && liveTx.text) {
              const jsonMatch = liveTx.text.match(/\[[\s\S]*\]/);
              if (jsonMatch) {
                try {
                  const parsed = JSON.parse(jsonMatch[0]);
                  if (Array.isArray(parsed) && parsed.length === slice.length) {
                    translatedArr = parsed.map((x: any) => String(x || '').trim());
                    activeGeminiModel = liveTx.model;
                  }
                } catch {
                  // Fall through cleanly if Live response was conversational rather than JSON
                }
              }
            }
          }
          if (!translatedArr) {
            const restTranslatePrimary = isGeminiLiveModel(activeGeminiModel)
              ? vault.workingModels?.gemini && !isGeminiLiveModel(vault.workingModels.gemini)
                ? normalizeGeminiCaptionModelId(vault.workingModels.gemini)
                : 'gemini-3.1-flash-lite'
              : activeGeminiModel;
            const { model: gm, json: gj } = await fetchGeminiGenerateContentWithCascade({
              apiKey: effectiveKey,
              primaryModel: restTranslatePrimary,
              timeoutMs: 20000,
              probeTimeoutMs: 6000,
              signal,
              body: {
                contents: [{ role: 'user', parts: [{ text: `${systemPrompt}\n\n${numbered}` }] }],
                generationConfig: { temperature: 0.15, responseMimeType: 'application/json' },
              },
            });
            const raw = (extractGeminiResponseText(gj) || '[]')
              .replace(/```json|```/gi, '')
              .trim();
            const arrMatch = raw.match(/\[[\s\S]*\]/);
            const parsed = JSON.parse(arrMatch ? arrMatch[0] : raw);
            if (Array.isArray(parsed) && parsed.length === slice.length) {
              translatedArr = parsed.map((x: any) => String(x || '').trim());
              activeGeminiModel = gm;
            }
          }
        } else {
          const proxySig = createCombinedAbortSignal(20000, signal);
          try {
            const pResp = await fetchCloudApi('/api/ai-proxy', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                provider: llmProvider,
                apiKey: effectiveKey,
                model: effectiveModel,
                ...(llmProvider === 'custom' && vault.customBaseUrl
                  ? { baseUrl: vault.customBaseUrl }
                  : {}),
                systemPrompt,
                userPrompt: numbered,
              }),
              signal: proxySig.signal,
            });
            const pj: any = await pResp.json().catch(() => null);
            if (pResp.ok && pj?.ok !== false) {
              const raw = String(pj?.text || '[]').replace(/```json|```/gi, '').trim();
              const arrMatch = raw.match(/\[[\s\S]*\]/);
              const parsed = JSON.parse(arrMatch ? arrMatch[0] : raw);
              if (Array.isArray(parsed) && parsed.length === slice.length) {
                translatedArr = parsed.map((x: any) => String(x || '').trim());
              }
            }
          } finally {
            proxySig.cleanup();
          }
        }

        if (signal?.aborted) {
          throw new Error('CANCELLED_BY_USER');
        }
        if (!translatedArr) {
          llmSucceeded = false;
          break;
        }
        translatedArr.forEach((tr, idx) => {
          uniqueTranslated[start + idx] = tr || slice[idx];
        });
        continuityPairs = slice
          .slice(-6)
          .map((src, idx) => {
            const trVal = uniqueTranslated[start + Math.max(0, slice.length - 6) + idx] || src;
            return `- ${src} => ${trVal}`;
          });
      } catch (err) {
        if (signal?.aborted || (err instanceof Error && err.message === 'CANCELLED_BY_USER')) {
          throw err;
        }
        llmSucceeded = false;
        break;
      }
    }
    if (llmSucceeded) {
      if (preserveSeq) {
        onProgress?.(lines.length, lines.length);
        return normalizedLines.map((norm, i) => {
          if (!norm) return lines[i] || '';
          const uIdx = lineToUniqueIdx[i];
          return uIdx >= 0 ? uniqueTranslated[uIdx] || norm : norm;
        });
      }
      uniqueLines.forEach((srcNorm, idx) => storeCache(srcNorm, uniqueTranslated[idx]));
      onProgress?.(lines.length, lines.length);
      return buildOutput();
    }
  }

  if (options.llmOnly) {
    return lines;
  }

  // 2. Try server-side Vercel/Express /api/translate proxy (only unique lines sent)
  const srvSig = createCombinedAbortSignal(18000, signal);
  try {
    const srvResp = await fetchCloudApi('/api/translate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lines: uniqueLines,
        sourceLang: sl,
        targetLang: tl,
      }),
      signal: srvSig.signal,
    });
    const srvJson: any = await srvResp.json().catch(() => null);
    if (
      srvResp.ok &&
      srvJson?.ok &&
      Array.isArray(srvJson.translated) &&
      srvJson.translated.length === uniqueLines.length
    ) {
      uniqueLines.forEach((srcNorm, idx) =>
        storeCache(srcNorm, String(srvJson.translated[idx] || '').trim() || srcNorm)
      );
      onProgress?.(lines.length, lines.length);
      return buildOutput();
    }
  } catch (err) {
    if (signal?.aborted || (err instanceof Error && err.message === 'CANCELLED_BY_USER')) {
      throw err;
    }
    // Fall back to direct browser GTX/MyMemory below
  } finally {
    srvSig.cleanup();
  }

  // 3. Context-aware batched GTX translation (groups consecutive lines so pronouns/context survive)
  //    Falls back cleanly to per-sentence concurrent translation if delimiter matching fails.
  const CTX_BATCH = 8;
  for (let start = 0; start < uniqueLines.length; start += CTX_BATCH) {
    if (signal?.aborted) {
      throw new Error('CANCELLED_BY_USER');
    }
    const slice = uniqueLines.slice(start, start + CTX_BATCH);
    onProgress?.(Math.min(lines.length, Math.round((start / uniqueLines.length) * lines.length)), lines.length);
    const ctxTranslated = await translateGtxContextBatch(slice, sl, tl, signal);
    if (ctxTranslated && ctxTranslated.length === slice.length) {
      for (let i = 0; i < slice.length; i++) {
        storeCache(slice[i], ctxTranslated[i] || slice[i]);
      }
      continue;
    }
    const chunkTranslated = await Promise.all(
      slice.map((line) => translateSubtitleLine(line, tl, inferTranslateSourceLang(line, sl)))
    );
    for (let i = 0; i < slice.length; i++) {
      storeCache(slice[i], chunkTranslated[i] || slice[i]);
    }
  }
  onProgress?.(lines.length, lines.length);
  return buildOutput();
}

export interface TtsVoicePreset {
  id: string;
  label: string;
  gender: 'male' | 'female';
  pitch: number;
  rate: number;
  style?: 'warm' | 'energetic' | 'news' | 'story' | 'dramatic' | 'calm';
  ssmlRate?: string;
  ssmlPitch?: string;
}

export const TTS_VOICE_PRESETS: TtsVoicePreset[] = [
  { id: 'female_soft', label: 'Nữ - Dịu dàng truyền cảm (Soft)', gender: 'female', pitch: 1.04, rate: 0.96, style: 'calm', ssmlRate: '-4%', ssmlPitch: '+2Hz' },
  { id: 'female_bright', label: 'Nữ - Sôi nổi Shorts/Reels (Vibrant)', gender: 'female', pitch: 1.12, rate: 1.08, style: 'energetic', ssmlRate: '+9%', ssmlPitch: '+6Hz' },
  { id: 'female_news', label: 'Nữ - Tin tức & Phóng sự (News)', gender: 'female', pitch: 1.02, rate: 1.02, style: 'news', ssmlRate: '+2%', ssmlPitch: '+1Hz' },
  { id: 'female_warm', label: 'Nữ - Kể chuyện sâu lắng (Storytelling)', gender: 'female', pitch: 0.98, rate: 0.93, style: 'story', ssmlRate: '-7%', ssmlPitch: '-3Hz' },
  { id: 'male_deep', label: 'Nam - Trầm ấm điện ảnh (Cinema)', gender: 'male', pitch: 0.86, rate: 0.94, style: 'dramatic', ssmlRate: '-6%', ssmlPitch: '-8Hz' },
  { id: 'male_young', label: 'Nam - Trẻ trung Review (Creator)', gender: 'male', pitch: 1.0, rate: 1.06, style: 'energetic', ssmlRate: '+7%', ssmlPitch: '+2Hz' },
  { id: 'male_narrator', label: 'Nam - Thuyết minh tài liệu (Narrator)', gender: 'male', pitch: 0.92, rate: 0.98, style: 'story', ssmlRate: '-2%', ssmlPitch: '-4Hz' },
  { id: 'male_energetic', label: 'Nam - Viral Hook nhiệt huyết (Hype)', gender: 'male', pitch: 1.05, rate: 1.12, style: 'energetic', ssmlRate: '+12%', ssmlPitch: '+5Hz' },
];

function encodePcmToWavBlob(samples: Float32Array, sampleRate: number): Blob {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buf);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  return new Blob([buf], { type: 'audio/wav' });
}

export interface TtsActiveSpeechBounds {
  sourceIn: number;
  speechEnd: number;
  speechDuration: number;
  totalDuration: number;
}

/**
 * Trims leading and trailing MP3 silence padding from decoded TTS audio so voice begins right at the subtitle timestamp.
 */
export function detectTtsActiveSpeechBounds(
  pcm: Float32Array,
  sampleRate: number,
  totalDuration: number
): TtsActiveSpeechBounds {
  const safeDur = Math.max(0.25, Number.isFinite(totalDuration) ? totalDuration : 1.5);
  if (!pcm || pcm.length === 0 || !Number.isFinite(sampleRate) || sampleRate <= 0) {
    return {
      sourceIn: 0,
      speechEnd: safeDur,
      speechDuration: safeDur,
      totalDuration: safeDur,
    };
  }

  let peak = 0;
  const scanStep = Math.max(1, Math.floor(pcm.length / 8000));
  for (let i = 0; i < pcm.length; i += scanStep) {
    const a = Math.abs(pcm[i]);
    if (a > peak) peak = a;
  }
  if (peak < 0.005) {
    return {
      sourceIn: 0,
      speechEnd: safeDur,
      speechDuration: safeDur,
      totalDuration: safeDur,
    };
  }

  const threshold = Math.max(0.012, peak * 0.04);
  const winSamples = Math.max(1, Math.floor(sampleRate * 0.01));
  let firstActiveIdx = -1;
  let lastActiveIdx = -1;

  for (let start = 0; start < pcm.length; start += winSamples) {
    const end = Math.min(pcm.length, start + winSamples);
    let winMax = 0;
    for (let s = start; s < end; s += 2) {
      const a = Math.abs(pcm[s]);
      if (a > winMax) winMax = a;
    }
    if (winMax >= threshold) {
      if (firstActiveIdx < 0) firstActiveIdx = start;
      lastActiveIdx = end;
    }
  }

  if (firstActiveIdx < 0 || lastActiveIdx <= firstActiveIdx) {
    return {
      sourceIn: 0,
      speechEnd: safeDur,
      speechDuration: safeDur,
      totalDuration: safeDur,
    };
  }

  const sourceIn = Math.max(0, Number(((firstActiveIdx / sampleRate) - 0.02).toFixed(3)));
  const speechEnd = Math.min(
    safeDur,
    Math.max(sourceIn + 0.25, Number(((lastActiveIdx / sampleRate) + 0.035).toFixed(3)))
  );
  const speechDuration = Math.max(0.25, Number((speechEnd - sourceIn).toFixed(2)));
  return {
    sourceIn,
    speechEnd,
    speechDuration,
    totalDuration: Number(safeDur.toFixed(2)),
  };
}

export type DubbingSyncMode = 'fit' | 'natural';

export interface DubbingSyncTiming {
  duration: number;
  speed: number;
}

/**
 * Aligns TTS clip speed & duration to the subtitle window so dubbed speech matches character cadence without overlapping adjacent lines.
 */
export function computeDubbingClipTiming(
  subStartTime: number,
  subDuration: number,
  nextSubStartTime: number | null,
  speechDuration: number,
  syncMode: DubbingSyncMode = 'fit'
): DubbingSyncTiming {
  const safeSpeech = Math.max(0.25, Number.isFinite(speechDuration) ? speechDuration : 1.5);
  const safeSubDur = Math.max(0.25, Number.isFinite(subDuration) ? subDuration : 1.0);
  if (syncMode === 'natural') {
    return {
      duration: Number(safeSpeech.toFixed(2)),
      speed: 1.0,
    };
  }

  const breathGapSec = 0.035;
  const maxFitDuration =
    nextSubStartTime !== null && Number.isFinite(nextSubStartTime)
      ? nextSubStartTime <= subStartTime + 0.08
        ? Math.max(0.35, safeSubDur)
        : Math.max(0.26, nextSubStartTime - subStartTime - breathGapSec)
      : Infinity;

  let targetSpeed = 1.0;
  if (safeSpeech > maxFitDuration) {
    // Speed up to fit cleanly before the next subtitle starts so lines never talk over each other
    targetSpeed = Math.min(2.45, safeSpeech / maxFitDuration);
  } else if (safeSpeech > safeSubDur * 1.06) {
    // Gently tighten speech that runs slightly past the caption end while respecting maxFitDuration
    const targetDur = Math.min(maxFitDuration, Math.max(safeSubDur, safeSpeech * 0.85));
    targetSpeed = Math.min(1.38, Math.max(1.0, safeSpeech / targetDur));
  } else if (safeSpeech < safeSubDur * 0.78 && safeSubDur >= 1.15) {
    // Slightly slow down fast TTS when the character takes longer on screen (keeping pitch natural)
    const targetDur = Math.min(maxFitDuration, safeSubDur * 0.9);
    targetSpeed = Math.max(0.84, Math.min(1.0, safeSpeech / targetDur));
  }

  const speed = Number(targetSpeed.toFixed(2));
  let duration = Number(Math.max(0.25, safeSpeech / speed).toFixed(2));
  if (maxFitDuration < Infinity && safeSpeech / 2.45 <= maxFitDuration) {
    duration = Math.min(duration, Number(maxFitDuration.toFixed(2)));
    duration = Math.max(0.25, duration);
  }
  return { duration, speed };
}

interface TtsSynthCacheEntry {
  buffer: ArrayBuffer;
  mimeType: string;
  duration: number;
  sourceDuration: number;
  sourceIn: number;
  waveformPeaks: number[];
}

const MAX_TTS_SYNTH_CACHE_ENTRIES = 200;
const ttsSynthCache = new Map<string, TtsSynthCacheEntry>();
let sharedTtsDecodeCtx: OfflineAudioContext | null = null;

function getSharedTtsDecodeContext(): OfflineAudioContext | null {
  if (typeof window === 'undefined') return null;
  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  if (!OfflineCtx) return null;
  if (!sharedTtsDecodeCtx) {
    try {
      sharedTtsDecodeCtx = new OfflineCtx(1, 1, 22050);
    } catch {
      return null;
    }
  }
  return sharedTtsDecodeCtx;
}

export async function synthesizeCaptionToAudioClip(
  text: string,
  langCode: string,
  presetId: string,
  signal?: AbortSignal
): Promise<{
  mediaUrl: string;
  duration: number;
  sourceDuration: number;
  sourceIn: number;
  waveformPeaks: number[];
  speed: number;
}> {
  if (signal?.aborted) {
    throw new DOMException('TTS generation cancelled', 'AbortError');
  }
  const preset = TTS_VOICE_PRESETS.find((p) => p.id === presetId) || TTS_VOICE_PRESETS[0];
  const clean = text.replace(/\*([^\s*][^*]*?)\*/g, '$1').trim();
  const tl = langCode === 'auto' ? 'vi' : langCode.split('-')[0].toLowerCase();
  const cacheKey = `${tl}|${preset.id}|${clean}`;

  const cached = ttsSynthCache.get(cacheKey);
  if (cached && cached.buffer.byteLength > 200) {
    const freshBlob = new Blob([cached.buffer], { type: cached.mimeType });
    return {
      mediaUrl: URL.createObjectURL(freshBlob),
      duration: cached.duration,
      sourceDuration: cached.sourceDuration,
      sourceIn: cached.sourceIn,
      waveformPeaks: [...cached.waveformPeaks],
      speed: 1.0,
    };
  }

  let audioBlob: Blob | null = null;

  // 1. Try serverless /api/tts endpoint via POST JSON (supports user cancellation + 9s timeout)
  const reqCtrl = new AbortController();
  const timeoutTimer = setTimeout(() => reqCtrl.abort(), 9000);
  const onParentAbort = () => reqCtrl.abort();
  signal?.addEventListener('abort', onParentAbort, { once: true });
  try {
    const resp = await fetchCloudApi('/api/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: clean,
        lang: tl,
        gender: preset.gender,
        rate: preset.ssmlRate || '+0%',
        pitch: preset.ssmlPitch || '+0Hz',
        style: preset.style || 'warm',
      }),
      signal: reqCtrl.signal,
    });
    if (resp.ok && (resp.headers.get('content-type') || '').includes('audio')) {
      const b = await resp.blob();
      if (b.size > 200) audioBlob = b;
    }
  } catch (err) {
    if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError' && signal?.aborted)) {
      throw err;
    }
    // Offline or local dev without /api/tts
  } finally {
    clearTimeout(timeoutTimer);
    signal?.removeEventListener('abort', onParentAbort);
  }
  if (signal?.aborted) {
    throw new DOMException('TTS generation cancelled', 'AbortError');
  }

  // 2. Fail explicitly instead of inserting synthetic sine-wave audio when /api/tts is unavailable
  if (!audioBlob) {
    throw new Error('Máy chủ giọng đọc (/api/tts) không khả dụng hoặc quá hạn — không thể tạo file TTS thật.');
  }

  let duration = 1.5;
  let totalSourceDuration = 1.5;
  let speechStartIn = 0;
  const waveformPeaks: number[] = [];
  const rawBuffer = await audioBlob.arrayBuffer();
  const decodeCtx = getSharedTtsDecodeContext();
  if (decodeCtx) {
    try {
      // Slice before decodeAudioData so the cached ArrayBuffer cannot be detached by WebAudio
      const decoded = await decodeCtx.decodeAudioData(rawBuffer.slice(0));
      const ch = decoded.getChannelData(0);
      const bounds = detectTtsActiveSpeechBounds(ch, decoded.sampleRate, decoded.duration);
      speechStartIn = bounds.sourceIn;
      duration = bounds.speechDuration;
      totalSourceDuration = bounds.totalDuration;

      const startIdx = Math.max(0, Math.min(ch.length - 1, Math.floor(bounds.sourceIn * decoded.sampleRate)));
      const endIdx = Math.max(startIdx + 1, Math.min(ch.length, Math.ceil(bounds.speechEnd * decoded.sampleRate)));
      const activeLen = Math.max(1, endIdx - startIdx);
      const buckets = 60;
      const step = Math.max(1, Math.floor(activeLen / buckets));
      let maxP = 0.01;
      const raw: number[] = [];
      for (let b = 0; b < buckets; b++) {
        let localMax = 0;
        const start = startIdx + b * step;
        const end = Math.min(endIdx, start + step);
        for (let s = start; s < end; s += Math.max(1, Math.floor((end - start) / 16))) {
          const v = Math.abs(ch[s]);
          if (v > localMax) localMax = v;
        }
        if (localMax > maxP) maxP = localMax;
        raw.push(localMax);
      }
      raw.forEach((p) => waveformPeaks.push(Number(Math.max(0.1, Math.min(0.95, p / maxP)).toFixed(2))));
    } catch {
      // Keep estimated duration
    }
  }

  const finalDuration = Number(duration.toFixed(2));
  const finalSourceDur = Number(Math.max(finalDuration, totalSourceDuration).toFixed(2));
  const finalPeaks = waveformPeaks.length > 0 ? waveformPeaks : [0.3, 0.7, 0.5, 0.8, 0.4, 0.6];
  if (rawBuffer.byteLength > 200) {
    if (ttsSynthCache.size >= MAX_TTS_SYNTH_CACHE_ENTRIES) {
      const oldestKey = ttsSynthCache.keys().next().value;
      if (oldestKey !== undefined) ttsSynthCache.delete(oldestKey);
    }
    ttsSynthCache.set(cacheKey, {
      buffer: rawBuffer,
      mimeType: audioBlob.type || 'audio/mpeg',
      duration: finalDuration,
      sourceDuration: finalSourceDur,
      sourceIn: speechStartIn,
      waveformPeaks: finalPeaks,
    });
  }

  const mediaUrl = URL.createObjectURL(audioBlob);
  return {
    mediaUrl,
    duration: finalDuration,
    sourceDuration: finalSourceDur,
    sourceIn: speechStartIn,
    waveformPeaks: [...finalPeaks],
    // Base synthesized audio speed; auto-fit dubbing computes timeline speed against subtitle gaps
    speed: 1.0,
  };
}

/**
 * Wraps long subtitle lines cleanly at word boundaries to fit vertical/horizontal safe areas.
 */
export function wrapSubtitleLinesByMaxChars(text: string, maxCharsPerLine: number = 32): string {
  const limit = Math.max(8, Math.min(80, Math.round(maxCharsPerLine)));
  const clean = text.replace(/\r?\n/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean || clean.length <= limit) return clean;

  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const w of words) {
    if (!current) {
      current = w;
    } else if (current.length + 1 + w.length <= limit) {
      current += ` ${w}`;
    } else {
      lines.push(current);
      current = w;
    }
  }
  if (current) lines.push(current);
  return lines.join('\n');
}

/**
 * Batch search-and-replace across all subtitle clips on the timeline cleanly.
 */
export function searchAndReplaceSubtitles(
  clips: TimelineClip[],
  searchText: string,
  replaceText: string,
  caseSensitive: boolean = false
): { clips: TimelineClip[]; replacedCount: number } {
  const needle = searchText.trim();
  if (!needle) return { clips, replacedCount: 0 };

  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(escaped, caseSensitive ? 'g' : 'gi');
  let replacedCount = 0;

  const updated = clips.map((clip) => {
    if (!clip.subtitleText) return clip;
    const nextText = clip.subtitleText.replace(regex, () => {
      replacedCount++;
      return replaceText;
    });
    if (nextText === clip.subtitleText) return clip;
    return {
      ...clip,
      subtitleText: nextText,
      name: nextText.slice(0, 32) || clip.name,
    };
  });

  return { clips: updated, replacedCount };
}

/**
 * Removes redundant spaces before punctuation and capitalizes the first character cleanly.
 */
export function cleanupSubtitlePunctuation(text: string): string {
  const pre = isCjkDominant(text) ? normalizeCjkSpacing(text) : text;
  const cleaned = pre
    .replace(/\s+([,.!?;:])/g, '$1')
    .replace(/([,.!?;:])([^\s\n\d\u3040-\u30ff\u3400-\u9fff])/g, '$1 $2')
    .replace(/[ \t]+/g, ' ')
    .trim();
  if (!cleaned) return '';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function parseVttTimestampSec(ts: string): number {
  const clean = ts.trim().split(/\s+/)[0].replace(',', '.');
  const parts = clean.split(':').map(Number);
  if (parts.some((n) => !Number.isFinite(n))) return 0;
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return parts[0] || 0;
}

/**
 * Parses either SubRip (.srt) or WebVTT (.vtt) caption text into Track 2 timeline clips.
 */
export function parseSrtOrVttToTextClips(rawText: string): TimelineClip[] {
  const normalized = rawText.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  if (!normalized.toUpperCase().startsWith('WEBVTT') && normalized.includes(',')) {
    const srtResult = parseSrtToTextClips(normalized);
    if (srtResult.length > 0) return srtResult;
  }

  const blocks = normalized
    .replace(/^WEBVTT[^\n]*\n?/i, '')
    .split(/\n\s*\n/);
  const out: TimelineClip[] = [];

  blocks.forEach((blk, idx) => {
    const lines = blk.split('\n').map((l) => l.trim()).filter(Boolean);
    const arrowIdx = lines.findIndex((l) => l.includes('-->'));
    if (arrowIdx === -1) return;

    const [startRaw, endRaw] = lines[arrowIdx].split('-->');
    if (!startRaw?.trim() || !endRaw?.trim()) return;
    const startSec = parseVttTimestampSec(startRaw);
    const endSec = parseVttTimestampSec(endRaw);
    const duration = Math.max(0.25, Number((endSec - startSec).toFixed(3)));
    let rawBody = lines.slice(arrowIdx + 1).join('\n');
    let prevBody: string;
    do {
      prevBody = rawBody;
      rawBody = rawBody.replace(/<\/?[^>]+>/g, '');
    } while (rawBody !== prevBody);
    const body = rawBody.trim();
    if (!body) return;

    out.push(
      createDefaultClip({
        id: `cap_vtt_${Date.now()}_${idx}`,
        name: body.slice(0, 28),
        trackIndex: 2,
        startTime: Number(startSec.toFixed(3)),
        duration,
        subtitleText: body,
        colorHex: '#B97818',
      })
    );
  });

  return out;
}
