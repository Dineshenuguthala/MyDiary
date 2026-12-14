/**
 * Tenglish -> Telugu Unicode Transliterator
 * Supports casual Tenglish dictionary words plus full phonetic syllable rules.
 */

const COMMON_TENGLISH_WORDS: Record<string, string> = {
  namaskaram: 'నమస్కారం',
  namaste: 'నమస్తే',
  telugu: 'తెలుగు',
  ela: 'ఎలా',
  unnaru: 'ఉన్నారు',
  unnav: 'ఉన్నావ్',
  unna: 'ఉన్నా',
  unnanu: 'ఉన్నాను',
  nenu: 'నేను',
  nuvvu: 'నువ్వు',
  meeru: 'మీరు',
  memu: 'మేము',
  manam: 'మనం',
  tanu: 'తను',
  vaaru: 'వారు',
  bagunnara: 'బాగున్నారా',
  bagunnanu: 'బాగున్నాను',
  bagundi: 'బాగుంది',
  manchidi: 'మంచిది',
  chala: 'చాలా',
  prema: 'ప్రేమ',
  sneham: 'స్నేహం',
  santosham: 'సంతోషం',
  anandam: 'ఆనందం',
  manasu: 'మనసు',
  hrudayam: 'హృదయం',
  jeevitham: 'జీవితం',
  kalalu: 'కలలు',
  kala: 'కల',
  roju: 'రోజు',
  eroju: 'ఈరోజు',
  ee: 'ఈ',
  repu: 'రేపు',
  ninna: 'నిన్న',
  katha: 'కథ',
  pustakam: 'పుస్తకం',
  amma: 'అమ్మ',
  nanna: 'నాన్న',
  akka: 'అక్క',
  anna: 'అన్న',
  chelli: 'చెల్లి',
  tammudu: 'తమ్ముడు',
  mitrama: 'మిత్రమా',
  nestham: 'నేస్తం',
  subhodayam: 'శుభోదయం',
  shubhodayam: 'శుభోదయం',
  subharatri: 'శుభరాత్రి',
  shubharatri: 'శుభరాత్రి',
  dhanyavadalu: 'ధన్యవాదాలు',
  thanks: 'ధన్యవాదాలు',
  avunu: 'అవును',
  kaadu: 'కాదు',
  kadu: 'కాదు',
  ledu: 'లేదు',
  undi: 'ఉంది',
  unnayi: 'ఉన్నాయి',
  emiti: 'ఏమిటి',
  enti: 'ఏంటి',
  emi: 'ఏమి',
  ikkada: 'ఇక్కడ',
  akkada: 'అక్కడ',
  ekkada: 'ఎక్కడ',
  eppudu: 'ఎప్పుడు',
  ippudu: 'ఇప్పుడు',
  appudu: 'అప్పుడు',
  enduku: 'ఎందుకు',
  elaa: 'ఎలా',
  evaru: 'ఎవరు',
  oka: 'ఒక',
  rendu: 'రెండు',
  moodu: 'మూడు',
  naalugu: 'నాలుగు',
  aidu: 'ఐదు',
  andam: 'అందం',
  aksharam: 'అక్షరం',
  chandamama: 'చందమామ',
  bhasha: 'భాష',
  desam: 'దేశం',
  ooru: 'ఊరు',
  illu: 'ఇల్లు',
  neeru: 'నీరు',
  gaali: 'గాలి',
  nippu: 'నిప్పు',
  velugu: 'వెలుగు',
  cheekati: 'చీకటి',
  aakasam: 'ఆకాశం',
  bhoomi: 'భూమి',
  varsham: 'వర్షం',
  puvvu: 'పువ్వు',
  paata: 'పాట',
  maata: 'మాట',
  matladu: 'మాట్లాడు',
  raayi: 'రాయి',
  rayadam: 'రాయడం',
  chaduvu: 'చదువు',
  gnapakam: 'జ్ఞాపకం',
  gnapakalu: 'జ్ఞాపకాలు',
  marichipoku: 'మరిచిపోకు',
  gurthu: 'గుర్తు',
  nidra: 'నిద్ర',
  udayam: 'ఉదయం',
  sayantram: 'సాయంత్రం',
  ratri: 'రాత్రి',
  bhayam: 'భయం',
  dhairyam: 'ధైర్యం',
  aasha: 'ఆశ',
  nijam: 'నిజం',
  abaddam: 'అబద్ధం',
  peru: 'పేరు',
  naa: 'నా',
  nee: 'నీ',
  mee: 'మీ',
  mana: 'మన',
  maa: 'మా',
  vaari: 'వారి',
  idi: 'ఇది',
  adi: 'అది',
  avi: 'అవి',
  ivi: 'ఇవి',
  kuda: 'కూడా',
  kaani: 'కాని',
  kani: 'కాని',
  mariyu: 'మరియు',
  leka: 'లేక',
  ante: 'అంటే',
  ayithe: 'అయితే',
  inkoka: 'ఇంకొక',
  inka: 'ఇంకా',
  konchem: 'కొంచెం',
  ekkuva: 'ఎక్కువ',
  takkuva: 'తక్కువ',
  baaga: 'బాగా',
  thondaraga: 'తొందరగా',
  mellaga: 'మెల్లగా',
  vachanu: 'వచ్చాను',
  velthunna: 'వెళ్తున్నా',
  chestunna: 'చేస్తున్నా',
  chesthanu: 'చేస్తాను',
  istam: 'ఇష్టం',
  ishtam: 'ఇష్టం',
  kashtam: 'కష్టం',
  sukham: 'సుఖం',
  shanti: 'శాంతి',
  vijayam: 'విజయం',
  prayanam: 'ప్రయాణం',
  samayam: 'సమయం',
  kalam: 'కాలం',
};

const CONSONANTS: [string, string][] = [
  ['ksh', 'క్ష'],
  ['chh', 'ఛ'],
  ['shh', 'ష'],
  ['Sh', 'ష'],
  ['sh', 'శ'],
  ['ch', 'చ'],
  ['kh', 'ఖ'],
  ['gh', 'ఘ'],
  ['ng', 'ఙ'],
  ['ny', 'ఞ'],
  ['jh', 'ఝ'],
  ['Th', 'థ'],
  ['Dh', 'ధ'],
  ['th', 'త'],
  ['dh', 'ద'],
  ['ph', 'ఫ'],
  ['bh', 'భ'],
  ['gn', 'జ్ఞ'],
  ['gy', 'జ్ఞ'],
  ['k', 'క'],
  ['g', 'గ'],
  ['c', 'చ'],
  ['j', 'జ'],
  ['T', 'ట'],
  ['D', 'డ'],
  ['N', 'ణ'],
  ['t', 'త'],
  ['d', 'ద'],
  ['n', 'న'],
  ['p', 'ప'],
  ['f', 'ఫ'],
  ['b', 'బ'],
  ['m', 'మ'],
  ['y', 'య'],
  ['r', 'ర'],
  ['l', 'ల'],
  ['L', 'ళ'],
  ['v', 'వ'],
  ['w', 'వ'],
  ['S', 'శ'],
  ['s', 'స'],
  ['h', 'హ'],
  ['z', 'జ'],
  ['q', 'క'],
];

const INDEPENDENT_VOWELS: [string, string][] = [
  ['aa', 'ఆ'],
  ['ee', 'ఈ'],
  ['ii', 'ఈ'],
  ['oo', 'ఊ'],
  ['uu', 'ఊ'],
  ['ai', 'ఐ'],
  ['au', 'ఔ'],
  ['ou', 'ఔ'],
  ['ae', 'ఏ'],
  ['ea', 'ఈ'],
  ['A', 'ఆ'],
  ['I', 'ఈ'],
  ['U', 'ఊ'],
  ['E', 'ఏ'],
  ['O', 'ఓ'],
  ['a', 'అ'],
  ['i', 'ఇ'],
  ['u', 'ఉ'],
  ['e', 'ఎ'],
  ['o', 'ఒ'],
];

const VOWEL_MATRAS: [string, string][] = [
  ['aa', 'ా'],
  ['ee', 'ీ'],
  ['ii', 'ీ'],
  ['oo', 'ూ'],
  ['uu', 'ూ'],
  ['ai', 'ై'],
  ['au', 'ౌ'],
  ['ou', 'ౌ'],
  ['ae', 'ే'],
  ['ea', 'ీ'],
  ['A', 'ా'],
  ['I', 'ీ'],
  ['U', 'ూ'],
  ['E', 'ే'],
  ['O', 'ో'],
  ['a', ''],
  ['i', 'ి'],
  ['u', 'ు'],
  ['e', 'ె'],
  ['o', 'ొ'],
];

function matchPrefix(str: string, pos: number, table: [string, string][]): [string, string] | null {
  for (const [lat, tel] of table) {
    if (str.startsWith(lat, pos)) {
      return [lat, tel];
    }
  }
  return null;
}

function isVowelChar(ch: string): boolean {
  return 'aeiouAEIOU'.includes(ch);
}

/**
 * Transliterate a single Latin/Tenglish word into Telugu script.
 * Preserves leading/trailing punctuation if present.
 */
export function transliterateTenglishWord(rawWord: string): string {
  if (!rawWord) return rawWord;

  const match = rawWord.match(/^([^A-Za-z]*)([A-Za-z]+)([^A-Za-z]*)$/);
  if (!match) return rawWord;

  const [, lead, core, tail] = match;
  const lower = core.toLowerCase();

  // Direct common word match (also preserve exact case variants where helpful)
  if (COMMON_TENGLISH_WORDS[core]) {
    return `${lead}${COMMON_TENGLISH_WORDS[core]}${tail}`;
  }
  if (COMMON_TENGLISH_WORDS[lower]) {
    return `${lead}${COMMON_TENGLISH_WORDS[lower]}${tail}`;
  }

  let out = '';
  let i = 0;
  let lastWasVowel = false;

  while (i < core.length) {
    // Handle nasalization 'n' or 'm' before a consonant or 'm' at word end
    const ch = core[i];
    if ((ch === 'n' || ch === 'm') && lastWasVowel) {
      const nextCh = core[i + 1];
      if (!nextCh && ch === 'm') {
        out += 'ం';
        i += 1;
        lastWasVowel = false;
        continue;
      }
      if (nextCh && !isVowelChar(nextCh) && nextCh !== ch && nextCh !== 'y' && nextCh !== 'h') {
        out += 'ం';
        i += 1;
        lastWasVowel = false;
        continue;
      }
    }

    // Special 'M' or 'H' anusvara/visarga
    if (ch === 'M' && lastWasVowel) {
      out += 'ం';
      i += 1;
      lastWasVowel = false;
      continue;
    }
    if (ch === 'H' && lastWasVowel) {
      out += 'ః';
      i += 1;
      lastWasVowel = false;
      continue;
    }

    const consMatch = matchPrefix(core, i, CONSONANTS);
    if (consMatch) {
      const [lat, telCons] = consMatch;
      i += lat.length;

      // Check for a following vowel
      const vowelMatch = matchPrefix(core, i, VOWEL_MATRAS);
      if (vowelMatch) {
        const [vLat, matra] = vowelMatch;
        i += vLat.length;
        out += telCons + matra;
        lastWasVowel = true;
      } else {
        // Consonant followed by another consonant or end of word -> add virama
        out += telCons + '్';
        lastWasVowel = false;
      }
      continue;
    }

    const indVowel = matchPrefix(core, i, INDEPENDENT_VOWELS);
    if (indVowel) {
      const [vLat, telV] = indVowel;
      i += vLat.length;
      out += telV;
      lastWasVowel = true;
      continue;
    }

    // Fallback copy unknown character
    out += core[i];
    i += 1;
    lastWasVowel = false;
  }

  return `${lead}${out}${tail}`;
}

/**
 * Transliterate a full sentence or phrase of Tenglish words into Telugu Unicode.
 */
export function transliterateTenglishText(text: string): string {
  return text.replace(/[A-Za-z]+/g, (word) => transliterateTenglishWord(word));
}
