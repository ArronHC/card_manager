import type { BankKey } from './banks'

/**
 * 本地 BIN 前缀表（覆盖国内主流银行主力 6-9 位卡段及常见港卡/境外/数字银行）。
 *
 * 匹配采用「最长前缀优先」：
 * - 移除了过短易误杀前缀（如 3~4 位的 103 / 9111）
 * - 解决了同 6 位跨行冲突（如 622760 / 622188 拆分细粒度前缀）
 * - 未命中时可由混合联网查询兜底并自动映射回内置银行主题
 */

export type CardKind = 'debit' | 'credit'

export interface BinEntry {
  prefix: string
  bank: BankKey
  kind: CardKind
}

export const BIN_TABLE: BinEntry[] = [
  // ── 工商银行 (ICBC) ──────────────────────────────────
  { prefix: '620302', bank: 'icbc', kind: 'debit' },
  { prefix: '620402', bank: 'icbc', kind: 'debit' },
  { prefix: '620403', bank: 'icbc', kind: 'debit' },
  { prefix: '620404', bank: 'icbc', kind: 'debit' },
  { prefix: '620406', bank: 'icbc', kind: 'debit' },
  { prefix: '621225', bank: 'icbc', kind: 'debit' },
  { prefix: '621226', bank: 'icbc', kind: 'debit' },
  { prefix: '621288', bank: 'icbc', kind: 'debit' },
  { prefix: '621558', bank: 'icbc', kind: 'debit' },
  { prefix: '621559', bank: 'icbc', kind: 'debit' },
  { prefix: '621721', bank: 'icbc', kind: 'debit' },
  { prefix: '621722', bank: 'icbc', kind: 'debit' },
  { prefix: '621723', bank: 'icbc', kind: 'debit' },
  { prefix: '622200', bank: 'icbc', kind: 'debit' },
  { prefix: '622202', bank: 'icbc', kind: 'debit' },
  { prefix: '622203', bank: 'icbc', kind: 'debit' },
  { prefix: '622208', bank: 'icbc', kind: 'debit' },
  { prefix: '955880', bank: 'icbc', kind: 'debit' },
  { prefix: '955881', bank: 'icbc', kind: 'debit' },
  { prefix: '955882', bank: 'icbc', kind: 'debit' },
  { prefix: '955888', bank: 'icbc', kind: 'debit' },
  { prefix: '402791', bank: 'icbc', kind: 'credit' },
  { prefix: '427010', bank: 'icbc', kind: 'credit' },
  { prefix: '427020', bank: 'icbc', kind: 'credit' },
  { prefix: '427030', bank: 'icbc', kind: 'credit' },
  { prefix: '427062', bank: 'icbc', kind: 'credit' },
  { prefix: '438125', bank: 'icbc', kind: 'credit' },
  { prefix: '438126', bank: 'icbc', kind: 'credit' },
  { prefix: '451804', bank: 'icbc', kind: 'credit' },
  { prefix: '524091', bank: 'icbc', kind: 'credit' },
  { prefix: '530970', bank: 'icbc', kind: 'credit' },
  { prefix: '622230', bank: 'icbc', kind: 'credit' },
  { prefix: '622235', bank: 'icbc', kind: 'credit' },
  { prefix: '622237', bank: 'icbc', kind: 'credit' },
  { prefix: '622240', bank: 'icbc', kind: 'credit' },
  { prefix: '622245', bank: 'icbc', kind: 'credit' },
  { prefix: '625247', bank: 'icbc', kind: 'credit' },
  { prefix: '625330', bank: 'icbc', kind: 'credit' },
  { prefix: '625331', bank: 'icbc', kind: 'credit' },
  { prefix: '625332', bank: 'icbc', kind: 'credit' },
  { prefix: '625918', bank: 'icbc', kind: 'credit' },
  { prefix: '628286', bank: 'icbc', kind: 'credit' },

  // ── 农业银行 (ABC) ───────────────────────────────────
  { prefix: '622821', bank: 'abc', kind: 'debit' },
  { prefix: '622822', bank: 'abc', kind: 'debit' },
  { prefix: '622823', bank: 'abc', kind: 'debit' },
  { prefix: '622824', bank: 'abc', kind: 'debit' },
  { prefix: '622825', bank: 'abc', kind: 'debit' },
  { prefix: '622826', bank: 'abc', kind: 'debit' },
  { prefix: '622845', bank: 'abc', kind: 'debit' },
  { prefix: '622846', bank: 'abc', kind: 'debit' },
  { prefix: '622848', bank: 'abc', kind: 'debit' },
  { prefix: '622849', bank: 'abc', kind: 'debit' },
  { prefix: '621281', bank: 'abc', kind: 'debit' },
  { prefix: '621282', bank: 'abc', kind: 'debit' },
  { prefix: '621336', bank: 'abc', kind: 'debit' },
  { prefix: '621690', bank: 'abc', kind: 'debit' },
  { prefix: '623052', bank: 'abc', kind: 'debit' },
  { prefix: '955998', bank: 'abc', kind: 'debit' },
  { prefix: '103000', bank: 'abc', kind: 'debit' },
  { prefix: '404117', bank: 'abc', kind: 'credit' },
  { prefix: '404118', bank: 'abc', kind: 'credit' },
  { prefix: '404119', bank: 'abc', kind: 'credit' },
  { prefix: '519412', bank: 'abc', kind: 'credit' },
  { prefix: '520082', bank: 'abc', kind: 'credit' },
  { prefix: '558730', bank: 'abc', kind: 'credit' },
  { prefix: '622836', bank: 'abc', kind: 'credit' },
  { prefix: '622837', bank: 'abc', kind: 'credit' },
  { prefix: '622840', bank: 'abc', kind: 'credit' },
  { prefix: '625996', bank: 'abc', kind: 'credit' },
  { prefix: '625998', bank: 'abc', kind: 'credit' },
  { prefix: '628268', bank: 'abc', kind: 'credit' },

  // ── 中国银行 (BOC) ───────────────────────────────────
  { prefix: '621660', bank: 'boc', kind: 'debit' },
  { prefix: '621661', bank: 'boc', kind: 'debit' },
  { prefix: '621662', bank: 'boc', kind: 'debit' },
  { prefix: '621663', bank: 'boc', kind: 'debit' },
  { prefix: '621666', bank: 'boc', kind: 'debit' },
  { prefix: '621667', bank: 'boc', kind: 'debit' },
  { prefix: '621668', bank: 'boc', kind: 'debit' },
  { prefix: '621669', bank: 'boc', kind: 'debit' },
  { prefix: '621756', bank: 'boc', kind: 'debit' },
  { prefix: '621757', bank: 'boc', kind: 'debit' },
  { prefix: '621758', bank: 'boc', kind: 'debit' },
  { prefix: '621759', bank: 'boc', kind: 'debit' },
  { prefix: '456351', bank: 'boc', kind: 'debit' },
  { prefix: '601382', bank: 'boc', kind: 'debit' },
  { prefix: '621256', bank: 'boc', kind: 'debit' },
  { prefix: '622752', bank: 'boc', kind: 'debit' },
  { prefix: '622753', bank: 'boc', kind: 'debit' },
  { prefix: '622755', bank: 'boc', kind: 'debit' },
  { prefix: '622760', bank: 'boc', kind: 'debit' },
  { prefix: '409665', bank: 'boc', kind: 'credit' },
  { prefix: '409666', bank: 'boc', kind: 'credit' },
  { prefix: '409668', bank: 'boc', kind: 'credit' },
  { prefix: '438088', bank: 'boc', kind: 'credit' },
  { prefix: '514957', bank: 'boc', kind: 'credit' },
  { prefix: '514958', bank: 'boc', kind: 'credit' },
  { prefix: '524865', bank: 'boc', kind: 'credit' },
  { prefix: '622750', bank: 'boc', kind: 'credit' },
  { prefix: '622788', bank: 'boc', kind: 'credit' },
  { prefix: '625908', bank: 'boc', kind: 'credit' },
  { prefix: '625910', bank: 'boc', kind: 'credit' },
  { prefix: '628388', bank: 'boc', kind: 'credit' },

  // ── 建设银行 (CCB) ───────────────────────────────────
  { prefix: '436742', bank: 'ccb', kind: 'debit' },
  { prefix: '434061', bank: 'ccb', kind: 'debit' },
  { prefix: '434062', bank: 'ccb', kind: 'debit' },
  { prefix: '621081', bank: 'ccb', kind: 'debit' },
  { prefix: '621284', bank: 'ccb', kind: 'debit' },
  { prefix: '621700', bank: 'ccb', kind: 'debit' },
  { prefix: '622280', bank: 'ccb', kind: 'debit' },
  { prefix: '622700', bank: 'ccb', kind: 'debit' },
  { prefix: '622707', bank: 'ccb', kind: 'debit' },
  { prefix: '622725', bank: 'ccb', kind: 'debit' },
  { prefix: '623668', bank: 'ccb', kind: 'debit' },
  { prefix: '589970', bank: 'ccb', kind: 'debit' },
  { prefix: '436718', bank: 'ccb', kind: 'credit' },
  { prefix: '436728', bank: 'ccb', kind: 'credit' },
  { prefix: '436738', bank: 'ccb', kind: 'credit' },
  { prefix: '489592', bank: 'ccb', kind: 'credit' },
  { prefix: '532450', bank: 'ccb', kind: 'credit' },
  { prefix: '544887', bank: 'ccb', kind: 'credit' },
  { prefix: '552245', bank: 'ccb', kind: 'credit' },
  { prefix: '553242', bank: 'ccb', kind: 'credit' },
  { prefix: '622166', bank: 'ccb', kind: 'credit' },
  { prefix: '624458', bank: 'ccb', kind: 'credit' },
  { prefix: '625362', bank: 'ccb', kind: 'credit' },
  { prefix: '625964', bank: 'ccb', kind: 'credit' },
  { prefix: '625965', bank: 'ccb', kind: 'credit' },
  { prefix: '628288', bank: 'ccb', kind: 'credit' },
  { prefix: '628366', bank: 'ccb', kind: 'credit' },

  // ── 交通银行 (BOCOM) ─────────────────────────────────
  { prefix: '622260', bank: 'bocom', kind: 'debit' },
  { prefix: '622261', bank: 'bocom', kind: 'debit' },
  { prefix: '622262', bank: 'bocom', kind: 'debit' },
  { prefix: '621002', bank: 'bocom', kind: 'debit' },
  { prefix: '621335', bank: 'bocom', kind: 'debit' },
  { prefix: '621436', bank: 'bocom', kind: 'debit' },
  { prefix: '622284', bank: 'bocom', kind: 'debit' },
  { prefix: '405512', bank: 'bocom', kind: 'credit' },
  { prefix: '458123', bank: 'bocom', kind: 'credit' },
  { prefix: '521899', bank: 'bocom', kind: 'credit' },
  { prefix: '522964', bank: 'bocom', kind: 'credit' },
  { prefix: '622250', bank: 'bocom', kind: 'credit' },
  { prefix: '622251', bank: 'bocom', kind: 'credit' },
  { prefix: '622252', bank: 'bocom', kind: 'credit' },
  { prefix: '622253', bank: 'bocom', kind: 'credit' },
  { prefix: '625028', bank: 'bocom', kind: 'credit' },
  { prefix: '628216', bank: 'bocom', kind: 'credit' },
  { prefix: '628218', bank: 'bocom', kind: 'credit' },

  // ── 邮储银行 (PSBC) ──────────────────────────────────
  { prefix: '622188', bank: 'psbc', kind: 'debit' },
  { prefix: '621095', bank: 'psbc', kind: 'debit' },
  { prefix: '621096', bank: 'psbc', kind: 'debit' },
  { prefix: '621098', bank: 'psbc', kind: 'debit' },
  { prefix: '621599', bank: 'psbc', kind: 'debit' },
  { prefix: '621797', bank: 'psbc', kind: 'debit' },
  { prefix: '621798', bank: 'psbc', kind: 'debit' },
  { prefix: '621799', bank: 'psbc', kind: 'debit' },
  { prefix: '955100', bank: 'psbc', kind: 'debit' },
  { prefix: '622150', bank: 'psbc', kind: 'credit' },
  { prefix: '622151', bank: 'psbc', kind: 'credit' },
  { prefix: '622810', bank: 'psbc', kind: 'credit' },
  { prefix: '625919', bank: 'psbc', kind: 'credit' },
  { prefix: '628310', bank: 'psbc', kind: 'credit' },

  // ── 招商银行 (CMB) ───────────────────────────────────
  { prefix: '622588', bank: 'cmb', kind: 'debit' },
  { prefix: '622580', bank: 'cmb', kind: 'debit' },
  { prefix: '622609', bank: 'cmb', kind: 'debit' },
  { prefix: '621286', bank: 'cmb', kind: 'debit' },
  { prefix: '621483', bank: 'cmb', kind: 'debit' },
  { prefix: '621485', bank: 'cmb', kind: 'debit' },
  { prefix: '621486', bank: 'cmb', kind: 'debit' },
  { prefix: '955550', bank: 'cmb', kind: 'debit' },
  { prefix: '955558', bank: 'cmb', kind: 'debit' },
  { prefix: '439188', bank: 'cmb', kind: 'credit' },
  { prefix: '439225', bank: 'cmb', kind: 'credit' },
  { prefix: '439226', bank: 'cmb', kind: 'credit' },
  { prefix: '439227', bank: 'cmb', kind: 'credit' },
  { prefix: '518710', bank: 'cmb', kind: 'credit' },
  { prefix: '524011', bank: 'cmb', kind: 'credit' },
  { prefix: '545619', bank: 'cmb', kind: 'credit' },
  { prefix: '552534', bank: 'cmb', kind: 'credit' },
  { prefix: '622575', bank: 'cmb', kind: 'credit' },
  { prefix: '622576', bank: 'cmb', kind: 'credit' },
  { prefix: '622577', bank: 'cmb', kind: 'credit' },
  { prefix: '622578', bank: 'cmb', kind: 'credit' },
  { prefix: '622579', bank: 'cmb', kind: 'credit' },
  { prefix: '625802', bank: 'cmb', kind: 'credit' },
  { prefix: '625803', bank: 'cmb', kind: 'credit' },
  { prefix: '628262', bank: 'cmb', kind: 'credit' },
  { prefix: '628362', bank: 'cmb', kind: 'credit' },

  // ── 中信银行 (CITIC) ─────────────────────────────────
  { prefix: '622690', bank: 'citic', kind: 'debit' },
  { prefix: '622691', bank: 'citic', kind: 'debit' },
  { prefix: '622692', bank: 'citic', kind: 'debit' },
  { prefix: '622696', bank: 'citic', kind: 'debit' },
  { prefix: '621768', bank: 'citic', kind: 'debit' },
  { prefix: '621771', bank: 'citic', kind: 'debit' },
  { prefix: '433666', bank: 'citic', kind: 'credit' },
  { prefix: '433670', bank: 'citic', kind: 'credit' },
  { prefix: '442729', bank: 'citic', kind: 'credit' },
  { prefix: '518212', bank: 'citic', kind: 'credit' },
  { prefix: '520108', bank: 'citic', kind: 'credit' },
  { prefix: '556617', bank: 'citic', kind: 'credit' },
  { prefix: '622678', bank: 'citic', kind: 'credit' },
  { prefix: '622679', bank: 'citic', kind: 'credit' },
  { prefix: '622680', bank: 'citic', kind: 'credit' },
  { prefix: '622681', bank: 'citic', kind: 'credit' },
  { prefix: '622682', bank: 'citic', kind: 'credit' },
  { prefix: '625808', bank: 'citic', kind: 'credit' },
  { prefix: '628206', bank: 'citic', kind: 'credit' },

  // ── 光大银行 (CEB) ───────────────────────────────────
  { prefix: '622650', bank: 'ceb', kind: 'debit' },
  { prefix: '622655', bank: 'ceb', kind: 'debit' },
  { prefix: '622658', bank: 'ceb', kind: 'debit' },
  { prefix: '621489', bank: 'ceb', kind: 'debit' },
  { prefix: '621492', bank: 'ceb', kind: 'debit' },
  { prefix: '356837', bank: 'ceb', kind: 'credit' },
  { prefix: '406254', bank: 'ceb', kind: 'credit' },
  { prefix: '486497', bank: 'ceb', kind: 'credit' },
  { prefix: '622660', bank: 'ceb', kind: 'credit' },
  { prefix: '622662', bank: 'ceb', kind: 'credit' },
  { prefix: '622663', bank: 'ceb', kind: 'credit' },
  { prefix: '625975', bank: 'ceb', kind: 'credit' },
  { prefix: '628201', bank: 'ceb', kind: 'credit' },

  // ── 浦发银行 (SPDB) ──────────────────────────────────
  { prefix: '622521', bank: 'spdb', kind: 'debit' },
  { prefix: '622522', bank: 'spdb', kind: 'debit' },
  { prefix: '622523', bank: 'spdb', kind: 'debit' },
  { prefix: '621351', bank: 'spdb', kind: 'debit' },
  { prefix: '621792', bank: 'spdb', kind: 'debit' },
  { prefix: '621793', bank: 'spdb', kind: 'debit' },
  { prefix: '498451', bank: 'spdb', kind: 'credit' },
  { prefix: '515672', bank: 'spdb', kind: 'credit' },
  { prefix: '622516', bank: 'spdb', kind: 'credit' },
  { prefix: '622517', bank: 'spdb', kind: 'credit' },
  { prefix: '622518', bank: 'spdb', kind: 'credit' },
  { prefix: '625958', bank: 'spdb', kind: 'credit' },
  { prefix: '628221', bank: 'spdb', kind: 'credit' },
  { prefix: '628222', bank: 'spdb', kind: 'credit' },

  // ── 民生银行 (CMBC) ──────────────────────────────────
  { prefix: '622615', bank: 'cmbc', kind: 'debit' },
  { prefix: '622616', bank: 'cmbc', kind: 'debit' },
  { prefix: '622617', bank: 'cmbc', kind: 'debit' },
  { prefix: '622622', bank: 'cmbc', kind: 'debit' },
  { prefix: '621691', bank: 'cmbc', kind: 'debit' },
  { prefix: '621692', bank: 'cmbc', kind: 'debit' },
  { prefix: '415599', bank: 'cmbc', kind: 'credit' },
  { prefix: '421869', bank: 'cmbc', kind: 'credit' },
  { prefix: '512466', bank: 'cmbc', kind: 'credit' },
  { prefix: '622600', bank: 'cmbc', kind: 'credit' },
  { prefix: '622601', bank: 'cmbc', kind: 'credit' },
  { prefix: '622602', bank: 'cmbc', kind: 'credit' },
  { prefix: '625912', bank: 'cmbc', kind: 'credit' },
  { prefix: '628258', bank: 'cmbc', kind: 'credit' },

  // ── 兴业银行 (CIB) ───────────────────────────────────
  { prefix: '622908', bank: 'cib', kind: 'debit' },
  { prefix: '622909', bank: 'cib', kind: 'debit' },
  { prefix: '621352', bank: 'cib', kind: 'debit' },
  { prefix: '621749', bank: 'cib', kind: 'debit' },
  { prefix: '438588', bank: 'cib', kind: 'credit' },
  { prefix: '451289', bank: 'cib', kind: 'credit' },
  { prefix: '523036', bank: 'cib', kind: 'credit' },
  { prefix: '622901', bank: 'cib', kind: 'credit' },
  { prefix: '622902', bank: 'cib', kind: 'credit' },
  { prefix: '625967', bank: 'cib', kind: 'credit' },
  { prefix: '628212', bank: 'cib', kind: 'credit' },

  // ── 平安银行 (PINGAN) ────────────────────────────────
  { prefix: '622155', bank: 'pingan', kind: 'debit' },
  { prefix: '622156', bank: 'pingan', kind: 'debit' },
  { prefix: '621626', bank: 'pingan', kind: 'debit' },
  { prefix: '623058', bank: 'pingan', kind: 'debit' },
  { prefix: '412963', bank: 'pingan', kind: 'credit' },
  { prefix: '456418', bank: 'pingan', kind: 'credit' },
  { prefix: '528020', bank: 'pingan', kind: 'credit' },
  { prefix: '622525', bank: 'pingan', kind: 'credit' },
  { prefix: '622526', bank: 'pingan', kind: 'credit' },
  { prefix: '622538', bank: 'pingan', kind: 'credit' },
  { prefix: '625036', bank: 'pingan', kind: 'credit' },
  { prefix: '628296', bank: 'pingan', kind: 'credit' },

  // ── 广发银行 (GDB) ───────────────────────────────────
  { prefix: '622568', bank: 'gdb', kind: 'debit' },
  { prefix: '621462', bank: 'gdb', kind: 'debit' },
  { prefix: '623506', bank: 'gdb', kind: 'debit' },
  { prefix: '911100', bank: 'gdb', kind: 'debit' },
  { prefix: '436768', bank: 'gdb', kind: 'credit' },
  { prefix: '487013', bank: 'gdb', kind: 'credit' },
  { prefix: '491032', bank: 'gdb', kind: 'credit' },
  { prefix: '520152', bank: 'gdb', kind: 'credit' },
  { prefix: '622555', bank: 'gdb', kind: 'credit' },
  { prefix: '622556', bank: 'gdb', kind: 'credit' },
  { prefix: '625072', bank: 'gdb', kind: 'credit' },
  { prefix: '628260', bank: 'gdb', kind: 'credit' },

  // ── 华夏银行 (HXB) ───────────────────────────────────
  { prefix: '622630', bank: 'hxb', kind: 'debit' },
  { prefix: '622631', bank: 'hxb', kind: 'debit' },
  { prefix: '622632', bank: 'hxb', kind: 'debit' },
  { prefix: '621222', bank: 'hxb', kind: 'debit' },
  { prefix: '523959', bank: 'hxb', kind: 'credit' },
  { prefix: '528709', bank: 'hxb', kind: 'credit' },
  { prefix: '622636', bank: 'hxb', kind: 'credit' },
  { prefix: '622637', bank: 'hxb', kind: 'credit' },
  { prefix: '625969', bank: 'hxb', kind: 'credit' },
  { prefix: '628318', bank: 'hxb', kind: 'credit' },

  // ── 城商行与民营银行 ─────────────────────────────────
  { prefix: '621418', bank: 'bob', kind: 'debit' },
  { prefix: '602969', bank: 'bob', kind: 'debit' },
  { prefix: '621030', bank: 'bob', kind: 'debit' },
  { prefix: '623111', bank: 'bob', kind: 'debit' },
  { prefix: '622163', bank: 'bob', kind: 'credit' },
  { prefix: '621456', bank: 'bosc', kind: 'debit' },
  { prefix: '622892', bank: 'bosc', kind: 'debit' },
  { prefix: '622346', bank: 'bosc', kind: 'debit' },
  { prefix: '622268', bank: 'bosc', kind: 'credit' },
  { prefix: '622323', bank: 'njcb', kind: 'debit' },
  { prefix: '622885', bank: 'njcb', kind: 'debit' },
  { prefix: '621259', bank: 'njcb', kind: 'debit' },
  { prefix: '622778', bank: 'nbcb', kind: 'debit' },
  { prefix: '621279', bank: 'nbcb', kind: 'debit' },
  { prefix: '621419', bank: 'nbcb', kind: 'debit' },
  { prefix: '622316', bank: 'nbcb', kind: 'credit' },
  { prefix: '622878', bank: 'hzcb', kind: 'debit' },
  { prefix: '621463', bank: 'hzcb', kind: 'debit' },
  { prefix: '622970', bank: 'hzcb', kind: 'credit' },
  { prefix: '622990', bank: 'jsbank', kind: 'debit' },
  { prefix: '621775', bank: 'jsbank', kind: 'debit' },
  { prefix: '623575', bank: 'webank', kind: 'debit' },

  // ── 港卡、境外与数字/加密银行 ────────────────────────
  // Bybit Card
  { prefix: '539587', bank: 'bybit', kind: 'debit' },
  { prefix: '539588', bank: 'bybit', kind: 'debit' },
  { prefix: '540507', bank: 'bybit', kind: 'debit' },
  { prefix: '516488', bank: 'bybit', kind: 'debit' },
  { prefix: '526889', bank: 'bybit', kind: 'credit' },
  { prefix: '540098', bank: 'bybit', kind: 'debit' },

  // Wise
  { prefix: '439654', bank: 'wise', kind: 'debit' },
  { prefix: '549627', bank: 'wise', kind: 'debit' },
  { prefix: '531993', bank: 'wise', kind: 'debit' },
  { prefix: '516289', bank: 'wise', kind: 'debit' },
  { prefix: '478490', bank: 'wise', kind: 'debit' },

  // Revolut
  { prefix: '539123', bank: 'revolut', kind: 'debit' },
  { prefix: '516839', bank: 'revolut', kind: 'debit' },
  { prefix: '459654', bank: 'revolut', kind: 'debit' },
  { prefix: '435044', bank: 'revolut', kind: 'debit' },

  // 汇丰银行 (HSBC)
  { prefix: '541289', bank: 'hsbc', kind: 'credit' },
  { prefix: '401318', bank: 'hsbc', kind: 'credit' },
  { prefix: '622985', bank: 'hsbc', kind: 'debit' },
  { prefix: '524317', bank: 'hsbc', kind: 'debit' },
  { prefix: '456896', bank: 'hsbc', kind: 'debit' },

  // 中银香港 (BOCHK)
  { prefix: '621290', bank: 'bochk', kind: 'debit' },
  { prefix: '622761', bank: 'bochk', kind: 'debit' },
  { prefix: '456756', bank: 'bochk', kind: 'credit' },

  // 恒生银行 (Hang Seng)
  { prefix: '438983', bank: 'hangseng', kind: 'credit' },
  { prefix: '542516', bank: 'hangseng', kind: 'credit' },

  // 渣打银行 (SCB)
  { prefix: '622994', bank: 'scb', kind: 'debit' },
  { prefix: '518673', bank: 'scb', kind: 'credit' },

  // 星展银行 (DBS)
  { prefix: '426588', bank: 'dbs', kind: 'debit' },
  { prefix: '524089', bank: 'dbs', kind: 'credit' },

  // 花旗银行 (Citi)
  { prefix: '412800', bank: 'citi', kind: 'credit' },
  { prefix: '542418', bank: 'citi', kind: 'credit' },
  { prefix: '622998', bank: 'citi', kind: 'debit' },

  // ZA Bank 众安银行
  { prefix: '414394', bank: 'za', kind: 'debit' },

  // Chase
  { prefix: '414720', bank: 'chase', kind: 'credit' },
  { prefix: '426684', bank: 'chase', kind: 'credit' },
  { prefix: '438857', bank: 'chase', kind: 'debit' },

  // 8 位高优先级特例（用于演示与区分同 6 位不同子行）
  { prefix: '62276001', bank: 'bob', kind: 'debit' },
  { prefix: '62218801', bank: 'bob', kind: 'credit' },
]

/**
 * 预编译成前缀 → 条目的 Map，并记录出现过的前缀长度（降序）。
 * 查询时按长度从长到短试一次即可，无需遍历整表。
 */
const BY_PREFIX = new Map<string, BinEntry>()
for (const entry of BIN_TABLE) {
  if (!BY_PREFIX.has(entry.prefix)) BY_PREFIX.set(entry.prefix, entry)
}

const PREFIX_LENGTHS = [...new Set(BIN_TABLE.map((e) => e.prefix.length))].sort(
  (a, b) => b - a,
)

/** 最长前缀匹配。无命中返回 undefined。 */
export function lookupBin(digits: string): BinEntry | undefined {
  for (const len of PREFIX_LENGTHS) {
    if (digits.length < len) continue
    const hit = BY_PREFIX.get(digits.slice(0, len))
    if (hit) return hit
  }
  return undefined
}
