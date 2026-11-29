/**
 * 发卡行定义、品牌视觉、分组与别名映射。
 *
 * 供卡面渲染、自定义银行选择器搜索以及联网 BIN 识别反查统一复用。
 */

export type BankKey =
  | 'icbc'
  | 'abc'
  | 'boc'
  | 'ccb'
  | 'bocom'
  | 'psbc'
  | 'cmb'
  | 'citic'
  | 'ceb'
  | 'spdb'
  | 'cmbc'
  | 'cib'
  | 'pingan'
  | 'gdb'
  | 'hxb'
  | 'bob'
  | 'bosc'
  | 'njcb'
  | 'nbcb'
  | 'hzcb'
  | 'jsbank'
  | 'webank'
  | 'bochk'
  | 'hsbc'
  | 'hangseng'
  | 'scb'
  | 'dbs'
  | 'citi'
  | 'za'
  | 'wise'
  | 'revolut'
  | 'bybit'
  | 'chase'
  | 'amex'
  | 'boa'
  | 'unknown'

export type BankGroup = 'domestic' | 'international' | 'other'

/** 卡面几何标识的形状族。未匹配官方 SVG 徽标时的兜底图形。 */
export type Glyph =
  | 'concentric'
  | 'chevron'
  | 'diamond'
  | 'arc'
  | 'grid'
  | 'wave'
  | 'bars'
  | 'orbit'
  | 'hex'
  | 'blade'

export interface BankTheme {
  key: BankKey
  name: string
  short: string
  group: BankGroup
  /** 搜索关键词与外部接口银行代码/英文全称别名 */
  aliases: string[]
  /** 卡面渐变的两到三个停靠色 */
  gradient: [string, string] | [string, string, string]
  /** 卡面上文字/标识的前景色 */
  foreground: string
  glyph: Glyph
}

/**
 * 品牌色取自各行主视觉并压暗到适合深色卡面的明度区间，
 * 保证白色前景在其上的对比度清晰易读。
 */
export const BANKS: Record<BankKey, BankTheme> = {
  icbc: {
    key: 'icbc',
    name: '中国工商银行',
    short: '工商银行',
    group: 'domestic',
    aliases: ['icbc', '工行', '工商', 'gonghang', 'industrial and commercial bank'],
    gradient: ['#8e1220', '#c22032', '#5c0a15'],
    foreground: '#fff6f2',
    glyph: 'concentric',
  },
  abc: {
    key: 'abc',
    name: '中国农业银行',
    short: '农业银行',
    group: 'domestic',
    aliases: ['abc', '农行', '农业', 'nonghang', 'agricultural bank of china'],
    gradient: ['#0d5c3a', '#18926a', '#063523'],
    foreground: '#f0fff8',
    glyph: 'wave',
  },
  boc: {
    key: 'boc',
    name: '中国银行',
    short: '中国银行',
    group: 'domestic',
    aliases: ['boc', '中行', 'zhonghang', 'bank of china'],
    gradient: ['#8c1226', '#b8283c', '#4d0a14'],
    foreground: '#fff4f4',
    glyph: 'orbit',
  },
  ccb: {
    key: 'ccb',
    name: '中国建设银行',
    short: '建设银行',
    group: 'domestic',
    aliases: ['ccb', '建行', '建设', 'jianhang', 'china construction bank'],
    gradient: ['#12386e', '#1f5ba8', '#0a2145'],
    foreground: '#f2f8ff',
    glyph: 'chevron',
  },
  bocom: {
    key: 'bocom',
    name: '交通银行',
    short: '交通银行',
    group: 'domestic',
    aliases: ['bocom', 'comm', 'bcm', '交行', '交通', 'jiaohang', 'bank of communications'],
    gradient: ['#0f4c73', '#1b7fa8', '#082c44'],
    foreground: '#f0fbff',
    glyph: 'arc',
  },
  psbc: {
    key: 'psbc',
    name: '中国邮政储蓄银行',
    short: '邮储银行',
    group: 'domestic',
    aliases: ['psbc', '邮储', '邮政', 'youchu', 'postal savings bank'],
    gradient: ['#0b5c33', '#13894c', '#053420'],
    foreground: '#f2fff6',
    glyph: 'diamond',
  },
  cmb: {
    key: 'cmb',
    name: '招商银行',
    short: '招商银行',
    group: 'domestic',
    aliases: ['cmb', '招行', '招商', 'zhaohang', 'china merchants bank'],
    gradient: ['#9c1220', '#d0303a', '#5e0a12'],
    foreground: '#fff5f4',
    glyph: 'blade',
  },
  citic: {
    key: 'citic',
    name: '中信银行',
    short: '中信银行',
    group: 'domestic',
    aliases: ['citic', '中信', 'zhongxin', 'china citic bank'],
    gradient: ['#8f1a24', '#c33741', '#4f0e14'],
    foreground: '#fff5f5',
    glyph: 'bars',
  },
  ceb: {
    key: 'ceb',
    name: '中国光大银行',
    short: '光大银行',
    group: 'domestic',
    aliases: ['ceb', '光大', 'guangda', 'china everbright bank'],
    gradient: ['#6f1d8c', '#a038bf', '#3d0f4f'],
    foreground: '#fbf3ff',
    glyph: 'concentric',
  },
  spdb: {
    key: 'spdb',
    name: '上海浦东发展银行',
    short: '浦发银行',
    group: 'domestic',
    aliases: ['spdb', '浦发', 'pufa', 'shanghai pudong development'],
    gradient: ['#0d4f5c', '#158193', '#062e36'],
    foreground: '#effcff',
    glyph: 'grid',
  },
  cmbc: {
    key: 'cmbc',
    name: '中国民生银行',
    short: '民生银行',
    group: 'domestic',
    aliases: ['cmbc', '民生', 'minsheng', 'china minsheng'],
    gradient: ['#1c5a4a', '#2e9179', '#0e3128'],
    foreground: '#f0fffa',
    glyph: 'hex',
  },
  cib: {
    key: 'cib',
    name: '兴业银行',
    short: '兴业银行',
    group: 'domestic',
    aliases: ['cib', '兴业', 'xingye', 'industrial bank'],
    gradient: ['#1b3f79', '#2a68b5', '#0d2246'],
    foreground: '#f2f7ff',
    glyph: 'diamond',
  },
  pingan: {
    key: 'pingan',
    name: '平安银行',
    short: '平安银行',
    group: 'domestic',
    aliases: ['pingan', 'spabank', 'pab', '平安', 'ping an bank'],
    gradient: ['#b8540f', '#e08128', '#6b300a'],
    foreground: '#fffaf2',
    glyph: 'arc',
  },
  gdb: {
    key: 'gdb',
    name: '广发银行',
    short: '广发银行',
    group: 'domestic',
    aliases: ['gdb', 'cgb', '广发', 'guangfa', 'china guangfa bank', 'guangdong development'],
    gradient: ['#8a1520', '#bf2c38', '#4c0b11'],
    foreground: '#fff5f5',
    glyph: 'chevron',
  },
  hxb: {
    key: 'hxb',
    name: '华夏银行',
    short: '华夏银行',
    group: 'domestic',
    aliases: ['hxb', 'hxbank', '华夏', 'huaxia', 'hua xia bank'],
    gradient: ['#a02a1c', '#cf4a33', '#571610'],
    foreground: '#fff6f3',
    glyph: 'blade',
  },
  bob: {
    key: 'bob',
    name: '北京银行',
    short: '北京银行',
    group: 'domestic',
    aliases: ['bob', 'bjbank', '北京', 'beijing', 'bank of beijing'],
    gradient: ['#1d4a80', '#2d76bd', '#0e2848'],
    foreground: '#f2f8ff',
    glyph: 'orbit',
  },
  bosc: {
    key: 'bosc',
    name: '上海银行',
    short: '上海银行',
    group: 'domestic',
    aliases: ['bosc', 'shbank', 'bos', '上海', 'shanghai', 'bank of shanghai'],
    gradient: ['#123f63', '#1e6b9c', '#08243a'],
    foreground: '#f0f9ff',
    glyph: 'wave',
  },
  njcb: {
    key: 'njcb',
    name: '南京银行',
    short: '南京银行',
    group: 'domestic',
    aliases: ['njcb', '南京', 'nanjing', 'bank of nanjing'],
    gradient: ['#134a4e', '#1f7d84', '#082a2c'],
    foreground: '#f0fdff',
    glyph: 'grid',
  },
  nbcb: {
    key: 'nbcb',
    name: '宁波银行',
    short: '宁波银行',
    group: 'domestic',
    aliases: ['nbcb', 'nbbank', '宁波', 'ningbo', 'bank of ningbo'],
    gradient: ['#a65010', '#d9761c', '#5e2906'],
    foreground: '#fff9f2',
    glyph: 'arc',
  },
  hzcb: {
    key: 'hzcb',
    name: '杭州银行',
    short: '杭州银行',
    group: 'domestic',
    aliases: ['hzcb', 'hzbank', '杭州', 'hangzhou', 'bank of hangzhou'],
    gradient: ['#105b78', '#1b8bb5', '#083244'],
    foreground: '#f0fbff',
    glyph: 'wave',
  },
  jsbank: {
    key: 'jsbank',
    name: '江苏银行',
    short: '江苏银行',
    group: 'domestic',
    aliases: ['jsbank', 'jscb', '江苏', 'jiangsu', 'bank of jiangsu'],
    gradient: ['#154a7e', '#2673bf', '#0a2947'],
    foreground: '#f2f8ff',
    glyph: 'hex',
  },
  webank: {
    key: 'webank',
    name: '微众银行',
    short: '微众银行',
    group: 'domestic',
    aliases: ['webank', '微众', 'weizhong'],
    gradient: ['#164488', '#256bd1', '#0b244d'],
    foreground: '#f2f8ff',
    glyph: 'diamond',
  },
  bochk: {
    key: 'bochk',
    name: '中国银行（香港）',
    short: '中银香港',
    group: 'international',
    aliases: ['bochk', '中银香港', 'bank of china hong kong', 'bank of china (hong kong)'],
    gradient: ['#7f1022', '#ad2036', '#420812'],
    foreground: '#fff5f6',
    glyph: 'orbit',
  },
  hsbc: {
    key: 'hsbc',
    name: '汇丰银行',
    short: '汇丰银行',
    group: 'international',
    aliases: ['hsbc', '汇丰', 'hongkong and shanghai banking'],
    gradient: ['#7c121b', '#aa1f2b', '#48090e'],
    foreground: '#ffffff',
    glyph: 'diamond',
  },
  hangseng: {
    key: 'hangseng',
    name: '恒生银行',
    short: '恒生银行',
    group: 'international',
    aliases: ['hangseng', 'hang seng', 'hase', '恒生'],
    gradient: ['#0d5238', '#19805a', '#062c1e'],
    foreground: '#f0fff8',
    glyph: 'hex',
  },
  scb: {
    key: 'scb',
    name: '渣打银行',
    short: '渣打银行',
    group: 'international',
    aliases: ['scb', 'standard chartered', '渣打'],
    gradient: ['#0b4b66', '#15769c', '#072a3a'],
    foreground: '#f0fbff',
    glyph: 'wave',
  },
  dbs: {
    key: 'dbs',
    name: '星展银行',
    short: '星展银行',
    group: 'international',
    aliases: ['dbs', '星展', 'development bank of singapore'],
    gradient: ['#8a1218', '#c41d25', '#4a080c'],
    foreground: '#fff5f5',
    glyph: 'blade',
  },
  citi: {
    key: 'citi',
    name: '花旗银行',
    short: '花旗银行',
    group: 'international',
    aliases: ['citi', 'citibank', '花旗'],
    gradient: ['#0b2958', '#14468f', '#061733'],
    foreground: '#f0f6ff',
    glyph: 'arc',
  },
  za: {
    key: 'za',
    name: 'ZA Bank 众安银行',
    short: '众安银行',
    group: 'international',
    aliases: ['za', 'za bank', 'zhong an', '众安'],
    gradient: ['#0f5e42', '#1ea374', '#083324'],
    foreground: '#f2fff9',
    glyph: 'bars',
  },
  wise: {
    key: 'wise',
    name: 'Wise',
    short: 'Wise',
    group: 'international',
    aliases: ['wise', 'transferwise'],
    gradient: ['#0d2105', '#1e470c', '#081703'],
    foreground: '#9fe870',
    glyph: 'blade',
  },
  revolut: {
    key: 'revolut',
    name: 'Revolut',
    short: 'Revolut',
    group: 'international',
    aliases: ['revolut'],
    gradient: ['#181a20', '#2a2e39', '#101116'],
    foreground: '#f7f9fa',
    glyph: 'chevron',
  },
  bybit: {
    key: 'bybit',
    name: 'Bybit Card',
    short: 'Bybit',
    group: 'international',
    aliases: ['bybit'],
    gradient: ['#121316', '#22252c', '#0e0f12'],
    foreground: '#ffffff',
    glyph: 'diamond',
  },
  chase: {
    key: 'chase',
    name: '摩根大通 Chase',
    short: 'Chase',
    group: 'international',
    aliases: ['chase', 'jpmorgan', 'jp morgan', '摩根大通'],
    gradient: ['#0d3770', '#1658b0', '#071d3d'],
    foreground: '#f2f7ff',
    glyph: 'hex',
  },
  amex: {
    key: 'amex',
    name: '美国运通 Amex',
    short: 'Amex',
    group: 'international',
    aliases: ['amex', 'american express', '运通', '美国运通'],
    gradient: ['#144c6e', '#2276a8', '#0a2a3e'],
    foreground: '#f2faff',
    glyph: 'grid',
  },
  boa: {
    key: 'boa',
    name: '美国银行 BoA',
    short: 'Bank of America',
    group: 'international',
    aliases: ['boa', 'bofa', 'bank of america', '美国银行'],
    gradient: ['#7a1524', '#b02135', '#3e0911'],
    foreground: '#fff5f6',
    glyph: 'bars',
  },
  unknown: {
    key: 'unknown',
    name: '其他或自定义发卡行',
    short: '其他 / 自定义银行',
    group: 'other',
    aliases: ['other', 'custom', '其他', '自定义'],
    gradient: ['#2a2a33', '#43434f', '#17171d'],
    foreground: '#f5f5f7',
    glyph: 'grid',
  },
}

/** 供表单「手动选择发卡行」使用，unknown 排在最后。 */
export const BANK_OPTIONS: BankTheme[] = [
  ...Object.values(BANKS).filter((b) => b.key !== 'unknown'),
  BANKS.unknown,
]

export function bankTheme(key: string | undefined): BankTheme {
  if (key && key in BANKS) return BANKS[key as BankKey]
  return BANKS.unknown
}

/** 提取卡片主色调，供详情页氛围光晕复用。 */
export function cardAccentColor(bankKey: string, override?: string): string {
  if (override) return override
  const stops = bankTheme(bankKey).gradient
  return stops[1] ?? stops[0]
}

/** 外部接口银行代码（如支付宝 ccdcapi 返回码）直接映射表。 */
const EXTERNAL_CODE_MAP: Record<string, BankKey> = {
  ICBC: 'icbc',
  ABC: 'abc',
  BOC: 'boc',
  CCB: 'ccb',
  COMM: 'bocom',
  BOCOM: 'bocom',
  PSBC: 'psbc',
  CMB: 'cmb',
  CITIC: 'citic',
  CEB: 'ceb',
  SPDB: 'spdb',
  CMBC: 'cmbc',
  CIB: 'cib',
  SPABANK: 'pingan',
  PINGAN: 'pingan',
  GDB: 'gdb',
  CGB: 'gdb',
  HXBANK: 'hxb',
  HXB: 'hxb',
  BJBANK: 'bob',
  BOB: 'bob',
  SHBANK: 'bosc',
  BOS: 'bosc',
  BOSC: 'bosc',
  NJCB: 'njcb',
  NBBANK: 'nbcb',
  NBCB: 'nbcb',
  HZCB: 'hzcb',
  HZBANK: 'hzcb',
  JSBANK: 'jsbank',
  WEBANK: 'webank',
  BOCHK: 'bochk',
  HSBC: 'hsbc',
  HASE: 'hangseng',
  SCB: 'scb',
  DBS: 'dbs',
  CITI: 'citi',
}

/**
 * 将外部 API 返回的银行代码或中英文行名匹配到内置 BankKey。
 * 注意先后顺序：如先匹配中银香港（bochk）再匹配中国银行（boc），避免被父名吞掉。
 */
export function matchBankByNameOrCode(raw: string | undefined): BankKey | undefined {
  if (!raw) return undefined
  const trimmed = raw.trim()
  if (!trimmed) return undefined

  const upper = trimmed.toUpperCase()
  if (upper in EXTERNAL_CODE_MAP) return EXTERNAL_CODE_MAP[upper]

  const lower = trimmed.toLowerCase()
  if (lower in BANKS && lower !== 'unknown') return lower as BankKey

  // 优先精确/特例匹配，避免 "Bank of China (Hong Kong)" 被判成 "boc"
  if (/hong\s*kong.*bank of china|bank of china.*hong\s*kong|bochk|中银香港/i.test(trimmed)) {
    return 'bochk'
  }
  if (/hang\s*seng|恒生/i.test(trimmed)) return 'hangseng'
  if (/standard\s*chartered|渣打/i.test(trimmed)) return 'scb'
  if (/bank\s*of\s*america|bofa|美国银行/i.test(trimmed)) return 'boa'
  if (/jpmorgan|jp\s*morgan|chase|摩根大通/i.test(trimmed)) return 'chase'
  if (/american\s*express|amex|运通/i.test(trimmed)) return 'amex'
  if (/\bza\s*bank\b|众安/i.test(trimmed)) return 'za'
  if (/\bdbs\b|development bank of singapore|星展/i.test(trimmed)) return 'dbs'
  if (/citibank|\bciti\b|花旗/i.test(trimmed)) return 'citi'
  if (/hsbc|hongkong and shanghai|汇丰/i.test(trimmed)) return 'hsbc'
  if (/wise|transferwise/i.test(trimmed)) return 'wise'
  if (/revolut/i.test(trimmed)) return 'revolut'
  if (/bybit/i.test(trimmed)) return 'bybit'

  for (const bank of BANK_OPTIONS) {
    if (bank.key === 'unknown') continue
    if (lower.includes(bank.name.toLowerCase()) || lower.includes(bank.short.toLowerCase())) {
      return bank.key
    }
    for (const alias of bank.aliases) {
      const a = alias.toLowerCase()
      // 短英文缩写需要词边界匹配，避免 "abc" 误中普通英文单词
      if (/^[a-z]+$/.test(a) && a.length <= 4) {
        const re = new RegExp(`(^|[^a-z])${a}([^a-z]|$)`, 'i')
        if (re.test(lower)) return bank.key
      } else if (lower.includes(a)) {
        return bank.key
      }
    }
  }
  return undefined
}
