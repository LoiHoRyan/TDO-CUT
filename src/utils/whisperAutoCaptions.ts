import {
  TimelineClip,
  createDefaultClip,
  parseSrtToTextClips,
} from './timelineEngine';

export interface TranscribedSubtitleSegment {
  text: string;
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
  onProgress?: (pct: number, message: string) => void;
}

let cachedPipelinePromise: Promise<any> | null = null;
let cachedModelId: string | null = null;

export async function extractTimelineAudio16kHzMono(
  clips: TimelineClip[],
  onProgress?: (pct: number, message: string) => void
): Promise<{ audio: Float32Array; startTimeOffset: number; durationSec: number }> {
  const activeAudioClips = clips.filter(
    (c) =>
      !c.disabled &&
      !c.muted &&
      (c.volume ?? 100) > 0 &&
      Boolean(c.mediaUrl) &&
      (c.trackIndex === 0 || c.trackIndex === 1 || c.trackIndex === 3 || c.trackIndex >= 4) &&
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
    const clip = activeAudioClips[i];
    if (!clip.mediaUrl) continue;

    let decoded = decodedCache.get(clip.mediaUrl);
    if (decoded === undefined) {
      try {
        const resp = await fetch(clip.mediaUrl);
        const ab = await resp.arrayBuffer();
        decoded = await offlineCtx.decodeAudioData(ab);
      } catch {
        decoded = null;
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
    const sourceIn = Math.max(0, clip.sourceIn || 0);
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
  const channelData = rendered.getChannelData(0);

  let peak = 0;
  for (let i = 0; i < channelData.length; i += 64) {
    const v = Math.abs(channelData[i]);
    if (v > peak) peak = v;
  }
  if (peak < 0.0005) {
    throw new Error('Âm thanh quá nhỏ hoặc bị tắt tiếng, không thể nhận diện giọng nói.');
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
  totalDurationSec: number;
}): {
  modelId: string;
  device: 'webgpu' | 'wasm';
  chunkSec: number;
  chunkTimeoutMs: number;
} {
  // whisper-base runs fast on WebGPU, while CPU/WASM uses whisper-tiny + 15s chunks to avoid timeouts
  if (
    opts.hasWebGpu &&
    !opts.isMobileDevice &&
    opts.accuracyMode !== 'fast' &&
    opts.totalDurationSec <= 240
  ) {
    return {
      modelId: 'onnx-community/whisper-base',
      device: 'webgpu',
      chunkSec: 25,
      chunkTimeoutMs: 45000,
    };
  }
  return {
    modelId: 'Xenova/whisper-tiny',
    device: 'wasm',
    chunkSec: 15,
    chunkTimeoutMs: 120000,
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

export function balanceCaptionSegments(
  rawSegments: TranscribedSubtitleSegment[],
  options: { maxWordsPerCue?: number; minWordsPerCue?: number; bridgeGapSec?: number } = {}
): TranscribedSubtitleSegment[] {
  const maxWords = Math.max(4, options.maxWordsPerCue ?? 7);
  const minWords = Math.max(2, options.minWordsPerCue ?? 3);
  const bridgeGap = Math.max(0, options.bridgeGapSec ?? 0.2);

  const clauseConjunctions = new Set([
    'và', 'nhưng', 'vì', 'nên', 'mà', 'thì', 'khi', 'nếu', 'hoặc', 'rồi', 'sau', 'để',
    'and', 'but', 'so', 'because', 'when', 'if', 'or', 'then', 'that', 'while', 'which',
  ]);

  const expanded: TranscribedSubtitleSegment[] = [];

  for (const seg of rawSegments) {
    const cleanText = cleanupSubtitlePunctuation(seg.text || '');
    if (!cleanText) continue;
    const words = cleanText.split(/\s+/).filter(Boolean);
    if (words.length <= maxWords) {
      expanded.push({
        text: cleanText,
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
        startTime: Number(cursor.toFixed(2)),
        duration: Number(sliceDur.toFixed(2)),
      });
      cursor += sliceDur;
    }
  }

  // Sort chronologically and bridge tiny micro-gaps (< 0.20s) to prevent flicker
  expanded.sort((a, b) => a.startTime - b.startTime);
  for (let i = 0; i < expanded.length - 1; i++) {
    const cur = expanded[i];
    const nxt = expanded[i + 1];
    const endCur = cur.startTime + cur.duration;
    const gap = nxt.startTime - endCur;
    if (gap > 0 && gap <= bridgeGap) {
      cur.duration = Number((nxt.startTime - cur.startTime).toFixed(2));
    } else if (gap < 0) {
      cur.duration = Math.max(0.35, Number((nxt.startTime - cur.startTime).toFixed(2)));
    }
  }

  return expanded;
}

export async function transcribeAudioWithWhisper(
  audio16k: Float32Array,
  startTimeOffset: number,
  options: WhisperTranscribeOptions = {}
): Promise<TranscribedSubtitleSegment[]> {
  const { language = 'auto', isMobile = false, accuracyMode = 'accurate', onProgress } = options;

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

  const CHUNK_SEC = execProfile.chunkSec;
  const CHUNK_SAMPLES = CHUNK_SEC * 16000;
  const totalChunks = Math.max(1, Math.ceil(audio16k.length / CHUNK_SAMPLES));
  const segments: TranscribedSubtitleSegment[] = [];

  for (let cIdx = 0; cIdx < totalChunks; cIdx++) {
    const startSample = cIdx * CHUNK_SAMPLES;
    const endSample = Math.min(audio16k.length, startSample + CHUNK_SAMPLES);
    const slice = audio16k.subarray(startSample, endSample);
    const chunkOffsetSec = startSample / 16000;

    const pct = Math.min(95, 75 + Math.round((cIdx / totalChunks) * 20));
    emitProgress(
      pct,
      `Đang nhận diện giọng nói (${cIdx + 1}/${totalChunks})...`
    );
    await new Promise((r) => setTimeout(r, 0));

    const runWithTimeout = async (
      fn: any,
      timeoutMs: number,
      timeoutLabel: string
    ) => {
      let timerId: ReturnType<typeof setTimeout> | undefined;
      try {
        return await Promise.race([
          fn(slice, {
            return_timestamps: true,
            chunk_length_s: 30,
            stride_length_s: 5,
            task: 'transcribe',
            ...(whisperLang ? { language: whisperLang } : {}),
          }),
          new Promise((_, reject) => {
            timerId = setTimeout(() => reject(new Error(timeoutLabel)), timeoutMs);
          }),
        ]);
      } finally {
        if (timerId !== undefined) clearTimeout(timerId);
      }
    };

    let result: any;
    try {
      result = await runWithTimeout(transcriber, execProfile.chunkTimeoutMs, 'Chunk timeout');
    } catch {
      // Downgrade from WebGPU/base to fast whisper-tiny WASM pipeline on timeout or driver error
      const fallbackModelId = 'Xenova/whisper-tiny';
      targetModelId = fallbackModelId;
      cachedModelId = fallbackModelId;
      cachedPipelinePromise = createWhisperPipeline(fallbackModelId, true, emitProgress).catch(
        (err) => {
          cachedPipelinePromise = null;
          cachedModelId = null;
          throw err;
        }
      );
      transcriber = await cachedPipelinePromise;
      result = await runWithTimeout(transcriber, 120000, 'WASM chunk timeout');
    }

    const rawChunks: Array<{ text?: string; timestamp?: [number | null, number | null] }> =
      Array.isArray(result?.chunks)
        ? result.chunks
        : result?.text
        ? [{ text: String(result.text), timestamp: [0, slice.length / 16000] }]
        : [];

    for (const ch of rawChunks) {
      const clean = (ch.text || '')
        .replace(/\[BLANK_AUDIO\]/gi, '')
        .replace(/\[Music\]/gi, '')
        .replace(/\(âm thanh trống\)/gi, '')
        .trim();
      if (!clean) continue;

      const sliceDurSec = slice.length / 16000;
      const rawStart = typeof ch.timestamp?.[0] === 'number' ? Math.max(0, ch.timestamp[0]) : 0;
      const tsStart = Math.min(sliceDurSec - 0.2, rawStart);
      const tsEnd =
        typeof ch.timestamp?.[1] === 'number' && ch.timestamp[1] > tsStart
          ? Math.min(sliceDurSec, ch.timestamp[1])
          : Math.min(sliceDurSec, tsStart + Math.max(1.0, clean.split(/\s+/).length * 0.38));

      const dur = Math.max(0.4, tsEnd - tsStart);
      segments.push({
        text: clean,
        startTime: Number((startTimeOffset + chunkOffsetSec + tsStart).toFixed(2)),
        duration: Number(dur.toFixed(2)),
      });
    }
  }

  emitProgress(97, 'Đang tối ưu ngắt câu & ngữ nghĩa...');
  const balanced = balanceCaptionSegments(segments);
  emitProgress(99, 'Đang đồng bộ phụ đề lên Timeline...');
  return balanced;
}

export async function translateSubtitleLine(
  text: string,
  targetLangCode: string = 'vi'
): Promise<string> {
  if (!text.trim()) return text;
  const tl = targetLangCode === 'auto' ? 'vi' : targetLangCode.split('-')[0];
  try {
    const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(
      tl
    )}&dt=t&q=${encodeURIComponent(text)}`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (!resp.ok) return text;
    const data = await resp.json();
    if (Array.isArray(data?.[0])) {
      const joined = data[0].map((part: any) => (Array.isArray(part) ? part[0] || '' : '')).join('').trim();
      if (joined) return joined;
    }
  } catch {
    // Offline or blocked fallback
  }
  return text;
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

export function speakCaptionsSequentially(
  texts: string[],
  langCode: string,
  presetId: string,
  onDone?: () => void
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onDone?.();
    return;
  }
  window.speechSynthesis.cancel();
  const cleanTexts = texts.map((t) => t.trim()).filter(Boolean);
  if (cleanTexts.length === 0) {
    onDone?.();
    return;
  }

  const preset = TTS_VOICE_PRESETS.find((p) => p.id === presetId) || TTS_VOICE_PRESETS[0];
  const baseLang = langCode.split('-')[0].toLowerCase();
  const voices = window.speechSynthesis.getVoices();
  const langVoices = voices.filter((v) => v.lang.toLowerCase().startsWith(baseLang));
  const genderMatch = langVoices.find((v) => {
    const n = v.name.toLowerCase();
    return preset.gender === 'female'
      ? n.includes('female') || n.includes('nu') || n.includes('linh') || n.includes('mai') || n.includes('zira') || n.includes('samantha') || n.includes('aria')
      : n.includes('male') || n.includes('nam') || n.includes('minh') || n.includes('david') || n.includes('alex') || n.includes('guy');
  });
  const chosenVoice = genderMatch || langVoices[0] || null;

  let idx = 0;
  const speakNext = () => {
    if (idx >= cleanTexts.length) {
      onDone?.();
      return;
    }
    const utter = new SpeechSynthesisUtterance(cleanTexts[idx++]);
    utter.lang = langCode.includes('-') ? langCode : baseLang === 'vi' ? 'vi-VN' : baseLang === 'en' ? 'en-US' : langCode;
    if (chosenVoice) utter.voice = chosenVoice;
    utter.pitch = preset.pitch;
    utter.rate = preset.rate;
    utter.onend = speakNext;
    utter.onerror = speakNext;
    window.speechSynthesis.speak(utter);
  };
  speakNext();
}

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

function buildFallbackSpeechWavBlob(text: string, preset: TtsVoicePreset): { blob: Blob; duration: number } {
  const sampleRate = 22050;
  const wordCount = Math.max(1, text.trim().split(/\s+/).length);
  const duration = Math.max(1.0, Math.min(12.0, (wordCount * 0.42) / preset.rate));
  const totalSamples = Math.floor(duration * sampleRate);
  const out = new Float32Array(totalSamples);
  const baseF0 = preset.gender === 'female' ? 215 * preset.pitch : 125 * preset.pitch;

  for (let i = 0; i < totalSamples; i++) {
    const t = i / sampleRate;
    const syllableEnv = Math.max(0, Math.sin((t * 3.8 * preset.rate) * Math.PI));
    const fadeEdge = Math.min(1, t / 0.05) * Math.min(1, (duration - t) / 0.08);
    const f0 = baseF0 + Math.sin(t * 6.0) * 14;
    const wave =
      0.5 * Math.sin(2 * Math.PI * f0 * t) +
      0.28 * Math.sin(2 * Math.PI * f0 * 2 * t) +
      0.14 * Math.sin(2 * Math.PI * f0 * 3 * t);
    out[i] = wave * syllableEnv * fadeEdge * 0.35;
  }
  return { blob: encodePcmToWavBlob(out, sampleRate), duration };
}

export async function synthesizeCaptionToAudioClip(
  text: string,
  langCode: string,
  presetId: string,
  signal?: AbortSignal
): Promise<{ mediaUrl: string; duration: number; waveformPeaks: number[]; speed: number }> {
  if (signal?.aborted) {
    throw new DOMException('TTS generation cancelled', 'AbortError');
  }
  const preset = TTS_VOICE_PRESETS.find((p) => p.id === presetId) || TTS_VOICE_PRESETS[0];
  const clean = text.trim();
  const tl = langCode === 'auto' ? 'vi' : langCode.split('-')[0].toLowerCase();

  let audioBlob: Blob | null = null;

  // 1. Try serverless /api/tts endpoint via POST JSON (supports user cancellation + 9s timeout)
  const reqCtrl = new AbortController();
  const timeoutTimer = setTimeout(() => reqCtrl.abort(), 9000);
  const onParentAbort = () => reqCtrl.abort();
  signal?.addEventListener('abort', onParentAbort, { once: true });
  try {
    const resp = await fetch('/api/tts', {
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

  // 2. Fallback to synthesized WAV Blob if /api/tts unavailable
  let duration = 1.5;
  if (!audioBlob) {
    const fb = buildFallbackSpeechWavBlob(clean, preset);
    audioBlob = fb.blob;
    duration = fb.duration;
  }

  const waveformPeaks: number[] = [];
  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  if (OfflineCtx) {
    try {
      const ab = await audioBlob.arrayBuffer();
      // Lightweight OfflineAudioContext avoids exhausting Chrome's hardware AudioContext pool
      const decodeCtx = new OfflineCtx(1, 1, 22050);
      const decoded = await decodeCtx.decodeAudioData(ab);
      duration = Math.max(0.4, decoded.duration / preset.rate);
      const ch = decoded.getChannelData(0);
      const buckets = 60;
      const step = Math.max(1, Math.floor(ch.length / buckets));
      let maxP = 0.01;
      const raw: number[] = [];
      for (let b = 0; b < buckets; b++) {
        let localMax = 0;
        const start = b * step;
        const end = Math.min(ch.length, start + step);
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

  const mediaUrl = URL.createObjectURL(audioBlob);
  return {
    mediaUrl,
    duration: Number(duration.toFixed(2)),
    waveformPeaks: waveformPeaks.length > 0 ? waveformPeaks : [0.3, 0.7, 0.5, 0.8, 0.4, 0.6],
    speed: preset.rate,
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
  const cleaned = text
    .replace(/\s+([,.!?;:])/g, '$1')
    .replace(/([,.!?;:])([^\s\n\d])/g, '$1 $2')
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
    const startSec = parseVttTimestampSec(startRaw);
    const endSec = parseVttTimestampSec(endRaw);
    const duration = Math.max(0.25, Number((endSec - startSec).toFixed(3)));
    const body = lines
      .slice(arrowIdx + 1)
      .join('\n')
      .replace(/<\/?[^>]+>/g, '')
      .trim();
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
