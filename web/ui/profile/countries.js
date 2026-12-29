// The countries somebody can choose for his card: the 193 members of the United Nations and its two observer states,
// the Vatican and Palestine. The page decides nothing here itself. The names come from the browser, in the language of the page.
export const COUNTRIES = `
  AD AE AF AG AL AM AO AR AT AU AZ BA BB BD BE BF BG BH BI BJ BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ
  DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FM FR GA GB GD GE GH GM GN GQ GR GT GW GY HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP
  KE KG KH KI KM KN KP KR KW KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MR MT MU MV MW MX MY MZ NA NE NG NI
  NL NO NP NR NZ OM PA PE PG PH PK PL PS PT PW PY QA RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TL
  TM TN TO TR TT TV TZ UA UG US UY UZ VA VC VE VN VU WS YE ZA ZM ZW
`.trim().split(/\s+/);

export const nameOfCountry = (code, locale) => (code ? new Intl.DisplayNames(locale, { type: "region" }).of(code) : "");

/** Letters without their marks, so "Osterreich" finds "Österreich". */
const plain = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

const LANGUAGES = ["en", "de", "es", "fr", "pl", "pt"]; // of the page
let codes = null; // plain name in any of them: code

/** The code of a country of the list, or nothing. Before 0.0.6 people wrote the name by hand, so a whole name does too. */
export function cleanCountry(value) {
  if (typeof value !== "string" || !value.trim()) return "";
  if (COUNTRIES.includes(value)) return value;
  codes ??= new Map(LANGUAGES.flatMap((locale) => COUNTRIES.map((code) => [plain(nameOfCountry(code, locale)), code])));
  return codes.get(plain(value.trim())) ?? "";
}

/** [{ code, name }] in the order of the language; words: only those that fit, the ones that begin with it first. */
export function findCountries(words, locale) {
  const wanted = plain(words.trim());
  const collator = new Intl.Collator(locale);
  const place = ({ code, name }) => {
    const names = [name, nameOfCountry(code, "en")].map(plain);
    if (names.some((one) => one.startsWith(wanted)) || code.toLowerCase() === wanted) return 0;
    return names.some((one) => one.includes(wanted)) ? 1 : 2;
  };
  return COUNTRIES.map((code) => ({ code, name: nameOfCountry(code, locale) }))
    .map((country) => ({ country, at: wanted ? place(country) : 0 }))
    .filter(({ at }) => at < 2)
    .sort((a, b) => a.at - b.at || collator.compare(a.country.name, b.country.name))
    .map(({ country }) => country);
}
