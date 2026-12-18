/** ISO 3166-1 alpha-2 codes. Names come from the browser (Intl.DisplayNames) in the user's language. */
export const COUNTRY_CODES = (
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ ' +
  'DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP ' +
  'KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ ' +
  'OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ ' +
  'UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS XK YE YT ZA ZM ZW'
).split(' ');

export function countryOptions(locale: string) {
  let dn: Intl.DisplayNames | null = null;
  try { dn = new Intl.DisplayNames([locale], { type: 'region' }); } catch { /* old browser */ }
  return COUNTRY_CODES.map((cc) => ({ cc, name: (dn?.of(cc) as string) || cc })).sort((a, b) => a.name.localeCompare(b.name, locale));
}

/** FIS / IOC three-letter nation codes for ski nations, to read FIS data. */
export const IOC_TO_ISO: Record<string, string> = {
  AND: 'AD', ARG: 'AR', ARM: 'AM', AUS: 'AU', AUT: 'AT', AZE: 'AZ', BEL: 'BE', BIH: 'BA', BLR: 'BY', BOL: 'BO', BRA: 'BR', BUL: 'BG', CAN: 'CA', CHI: 'CL', CHN: 'CN', COL: 'CO',
  CRO: 'HR', CYP: 'CY', CZE: 'CZ', DEN: 'DK', ESP: 'ES', EST: 'EE', FIN: 'FI', FRA: 'FR', GBR: 'GB', GEO: 'GE', GER: 'DE', GRE: 'GR', HKG: 'HK', HUN: 'HU', IND: 'IN', IRI: 'IR',
  IRL: 'IE', ISL: 'IS', ISR: 'IL', ITA: 'IT', JPN: 'JP', KAZ: 'KZ', KGZ: 'KG', KOR: 'KR', KOS: 'XK', LAT: 'LV', LBN: 'LB', LIE: 'LI', LTU: 'LT', LUX: 'LU', MAR: 'MA', MDA: 'MD',
  MEX: 'MX', MGL: 'MN', MKD: 'MK', MLT: 'MT', MNE: 'ME', MON: 'MC', NED: 'NL', NOR: 'NO', NZL: 'NZ', PAK: 'PK', PER: 'PE', PHI: 'PH', POL: 'PL', POR: 'PT', PUR: 'PR', ROU: 'RO',
  RSA: 'ZA', RUS: 'RU', SLO: 'SI', SMR: 'SM', SRB: 'RS', SUI: 'CH', SVK: 'SK', SWE: 'SE', THA: 'TH', TPE: 'TW', TUR: 'TR', UKR: 'UA', URU: 'UY', USA: 'US', UZB: 'UZ', VEN: 'VE',
};
