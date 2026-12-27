// ==========================================
// Apex Suite: Math Lab - /drill 3単元特化・ゼロプロンプト基盤
// ==========================================
// 確率・数列・指数対数のみ。図形・他単元・外部連携は含めない。

/** /drill で扱う単元 ID（3単元固定） */
export type DrillUnitId = 'probability' | 'sequence' | 'explog';

export interface DrillUnitDef {
  id: DrillUnitId;
  label: string;
}

/** 対象単元は次の3つのみ（追加・変更不可） */
export const DRILL_UNITS: readonly DrillUnitDef[] = [
  { id: 'probability', label: '確率' },
  { id: 'sequence', label: '数列' },
  { id: 'explog', label: '指数・対数' },
] as const;

export const DRILL_UNIT_IDS: readonly DrillUnitId[] = DRILL_UNITS.map((u) => u.id);

export interface DrillTag {
  id: string;
  unit: DrillUnitId;
  unitLabel: string;
  label: string;
  description: string;
  order: number;
}

export const DRILL_TAGS: readonly DrillTag[] = [
  {
    id: 'prob_counting_comp',
    unit: 'probability',
    unitLabel: '確率',
    label: '順列・組合せと余事象',
    description: '重複・隣接・円順列・余事象転換',
    order: 1,
  },
  {
    id: 'prob_repeated_trial',
    unit: 'probability',
    unitLabel: '確率',
    label: '独立試行・反復試行',
    description: '二項確率・勝敗・到達ゲーム',
    order: 2,
  },
  {
    id: 'prob_conditional',
    unit: 'probability',
    unitLabel: '確率',
    label: '条件付き確率・原因の確率',
    description: '事後確率・逆算立式',
    order: 3,
  },
  {
    id: 'prob_max_ratio',
    unit: 'probability',
    unitLabel: '確率',
    label: '最大確率の比較',
    description: 'P_{k+1}/P_k >= 1 の比による不等式判定',
    order: 4,
  },
  {
    id: 'prob_expectation',
    unit: 'probability',
    unitLabel: '確率',
    label: '期待値と試行回数',
    description: '期待値・損益・ゲーム選択',
    order: 5,
  },
  {
    id: 'prob_recurrence',
    unit: 'probability',
    unitLabel: '確率',
    label: '確率漸化式',
    description: '状態遷移立式・p_n+q_n=1の消去',
    order: 6,
  },
  {
    id: 'prob_number_condition',
    unit: 'probability',
    unitLabel: '確率',
    label: '整数条件と抽出確率',
    description: '和積の偶奇・倍数条件の場合分け',
    order: 7,
  },
  {
    id: 'seq_ap_gp_cond',
    unit: 'sequence',
    unitLabel: '数列',
    label: '等差・等比と条件連立',
    description: '一般項・和・等差/等比中項',
    order: 8,
  },
  {
    id: 'seq_sigma_sn',
    unit: 'sequence',
    unitLabel: '数列',
    label: 'Σ計算・階差・S_nとa_n',
    description: '和公式・階差のn=1確認',
    order: 9,
  },
  {
    id: 'seq_telescope_agp',
    unit: 'sequence',
    unitLabel: '数列',
    label: '部分分数分解・(等差)×(等比)',
    description: '途中消去・S-rS法',
    order: 10,
  },
  {
    id: 'seq_group',
    unit: 'sequence',
    unitLabel: '数列',
    label: '群数列',
    description: '第n群の項数・先頭番号・位置特定',
    order: 11,
  },
  {
    id: 'seq_rec_standard',
    unit: 'sequence',
    unitLabel: '数列',
    label: '基本漸化式',
    description: '特性方程式・階差・指数・逆数置換',
    order: 12,
  },
  {
    id: 'seq_rec_system',
    unit: 'sequence',
    unitLabel: '数列',
    label: '3項間・連立漸化式',
    description: '2解の因数分解形・和と差で分離',
    order: 13,
  },
  {
    id: 'seq_induction',
    unit: 'sequence',
    unitLabel: '数列',
    label: '数学的帰納法',
    description: '等式・不等式・倍数の仮定代入と論理',
    order: 14,
  },
  {
    id: 'explog_laws',
    unit: 'explog',
    unitLabel: '指数・対数',
    label: '指数・対数法則と式の値',
    description: '底の変換・対称式変形・a^{log_a b}',
    order: 15,
  },
  {
    id: 'explog_sub_eq',
    unit: 'explog',
    unitLabel: '指数・対数',
    label: '方程式・不等式',
    description: '底揃え・t=a^x>0置換・真数条件',
    order: 16,
  },
  {
    id: 'explog_base_case',
    unit: 'explog',
    unitLabel: '指数・対数',
    label: '文字底の条件と不等号',
    description: '0<a<1 と a>1 の場合分け',
    order: 17,
  },
  {
    id: 'explog_max_min',
    unit: 'explog',
    unitLabel: '指数・対数',
    label: '最大・最小',
    description: '相加相乗平均・2次関数帰着',
    order: 18,
  },
  {
    id: 'explog_common_digits',
    unit: 'explog',
    unitLabel: '指数・対数',
    label: '常用対数',
    description: '桁数・小数首位の不等式評価',
    order: 19,
  },
  {
    id: 'explog_mixed_model',
    unit: 'explog',
    unitLabel: '指数・対数',
    label: '両辺対数・文章題モデル',
    description: 'x^{log x}型・半減期/増加率',
    order: 20,
  },
] as const;

/** id からタグ定義を引く（存在しなければ undefined） */
export const DRILL_TAG_MAP: Readonly<Record<string, DrillTag>> = Object.freeze(
  Object.fromEntries(DRILL_TAGS.map((tag) => [tag.id, tag]))
);

export function getDrillTagById(tagId: string): DrillTag | undefined {
  return DRILL_TAG_MAP[tagId];
}