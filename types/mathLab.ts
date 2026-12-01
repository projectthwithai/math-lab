// ==========================================
// Apex Suite: Math Lab - Core Type Definitions
// ==========================================
// アプリ全体で共有するドメイン型を1箇所に集約する。
// .cursorrules の「拡張TypeScriptデータモデル」に準拠。

export type Subject = 'math' | 'physics' | 'chemistry';
export type ProblemFormat = 'choice' | 'input' | 'descriptive';

export interface SubtopicItem {
  id: string;
  unitId: string;
  title: string;
  description: string;
  difficulty: number; // 1 - 5
  order: number;
}

export interface GoalBackwardTreeModel {
  goal: { label: string; detail: string };
  weapons: Array<{ name: string; formula: string; why: string }>;
  missingConditions: string[];
  approach: string[];
}

// ------------------------------------------
// GeneratedProblem（AI生成問題 / モック問題 共通フォーマット）
// ------------------------------------------

export interface GeneratedProblem {
  id: string;
  patternId?: string;
  subject: Subject;
  unit: string;
  title: string;
  difficulty: number; // 1-5
  format: ProblemFormat;
  questionText: string;

  visualType: 'none' | 'math_graph' | 'physics_simulation' | 'chemistry_animation' | 'geometry_svg';
  visualConfig: {
    type: string;
    params: Record<string, unknown>;
  };

  correctAnswer: string | number;
  choices?: string[];
  unitSymbol?: string;

  /** 「数字を変えて再生成（APIコスト0）」を実現するためのローカル再生成テンプレート */
  templateConfig?: {
    variables: Record<string, { min: number; max: number; step: number }>;
    templateText: string;
    /** サンドボックス化された`new Function`で評価される計算ロジック文字列 */
    calcLogicJS: string;
  };

  hints: [string, string, string];
  explanation: {
    stepByStep: string[];
    keyFormula: string;
    commonMistakes: string;
  };

  /** 図鑑でユーザーが新パターン解析したパターンから出題されたとき true */
  fromDiscoveredPattern?: boolean;
}

// ------------------------------------------
// CustomDailyQuest（カスタムデイリークエスト。演習特化）
// ------------------------------------------

export interface CustomProblemFile {
  id: string;
  /** 例: "ファイル1", "週末用・ベクトル特訓" */
  title: string;
  description?: string;
  createdAt: string;
  updatedAt: string;
  problemIds: string[];
  /** オフライン・即時演習用のスナップショット */
  problems: GeneratedProblem[];
}

export interface CustomDailyQuest {
  id: string;
  questNumber: number; // 1 ~ 10
  title: string;
  subjects: Subject[]; // 複数選択可
  unitIds: string[]; // 複数選択可（選択した中からランダム出題）
  difficulty: number; // 1 ~ 5
  isCompleted: boolean;
  isRewardClaimed: boolean;
  /** 自動おまかせモードで出題するパターン（指定時はそのパターンを直接演習） */
  patternId?: string;
  subtopicId?: string;
  /** 自動おまかせモードの出題理由 */
  autoReason?: DailyQuestAutoReason;
}

/** 自動おまかせ出題の理由: 未着手 / 弱点（未攻略のまま） / 忘却防止の最古復習 */
export type DailyQuestAutoReason = 'new' | 'weak' | 'review';

/** デイリークエストの出題モード */
export type DailyQuestMode = 'auto' | 'custom';

/** パターンごとの演習履歴（パターン図鑑の既習印・自動おまかせ出題が参照する） */
export interface PatternHistoryEntry {
  /** 最終演習日時（ISO 8601） */
  lastPracticedAt: string;
  practiceCount: number;
  isMastered: boolean;
  /** 不正解の回数（弱点判定用。旧データでは未設定） */
  incorrectCount?: number;
}

// ------------------------------------------
// SolutionPattern（本物の解法パターン図鑑）
// ------------------------------------------
// 単元ごとの「入試お決まりパターン」を、解答方針（strategyText）と
// セットで管理する。パターンの攻略状態（isMastered）自体はこのファイルでは
// 静的な初期値のみ持ち、実際のユーザーごとの攻略状況は
// `lib/store/userStore.ts` の `clearedPatternIds` / `masteredPatterns` で管理する
// （静的データとユーザー状態を分離する設計）。

export type PatternLevel = 'basic' | 'standard' | 'advanced';

export interface SolutionPattern {
  id: string;
  subject: Subject;
  /** 単元の表示名（例: "2次関数"） */
  unit: string;
  /** `data/unitsData.ts` の UnitInfo.id（Workspaceへの「この問題を解く」遷移に使用） */
  unitId?: string;
  /** 単元 ➔ サブトピック ➔ パターンの3層ツリー用 */
  subtopicId?: string;
  level: PatternLevel;
  /** 既定の解法パターン名（例: "パターン2: 軸が動く2次関数の最大・最小"） */
  patternName: string;
  /** ユーザーが自由に付けた表示名。未設定なら patternName を使う */
  customName?: string;
  /** 具体的な例題文（LaTeX数式は `$...$` で囲む。KaTeXBlock/KaTeXTextで描画） */
  exampleQuestion: string;
  /** Apexガイドが書いた、このパターンを見抜くコツ・解答方針 */
  strategyText: string;
  /** ★1〜★5。図鑑の標準4型は ★1〜★4 */
  difficulty?: number;
  /** 見た目・形式違いの類題数（同一解法のバリエーション） */
  variantsCount?: number;
  /** 蓄積した変装バリエーション（ストア側 patternVariants が正本） */
  variants?: PatternVariant[];
  /** 図鑑の「新パターン解析」で後から追加されたパターン */
  discovered?: boolean;
  /** 反例克服ストーリーで登録した「罠パターン」 */
  trapPattern?: boolean;
}

// ------------------------------------------
// PatternItem（6層カタログの第5層。Subject→課程→単元→サブトピック→パターン→類題）
// ------------------------------------------

export type PatternMasteryLevel = 'locked' | 'seen' | 'practicing' | 'mastered';

export interface PatternItem {
  id: string;
  subtopicId: string;
  unitId: string;
  subject: Subject;
  /** 例: "パターン1: 軸が動く最大・最小" */
  defaultName: string;
  /** ユーザーが自由にリネームした名前 */
  customName?: string;
  difficulty: number;
  strategyText: string;
  exampleQuestion: string;
  variantsCount?: number;
  variants?: PatternVariant[];
  isMastered?: boolean;
}

export interface PatternVariant {
  id: string;
  patternId: string;
  /** 表示用。例: バリエーション 2 (階乗不等式) */
  label: string;
  /** 入試テーマ名。例: 階乗不等式 / 整数の倍数 / 漸化式の一般項 */
  styleLabel: string;
  problem: GeneratedProblem;
  createdAt: string;
}

// ------------------------------------------
// WeaponItem（武器庫 - 定理・公式図鑑）
// ------------------------------------------

export interface WeaponMasteryChallenge {
  /** 公式の導出ステップや成り立ちの核心を問う問題文（LaTeX数式付き） */
  questionText: string;
  /** 4択の選択肢 */
  choices: string[];
  /** 正解のインデックス (0~3) */
  correctAnswerIndex: number;
  /** なぜその式変形・条件になるのかの分かりやすい解説 */
  explanation: string;
}

export interface WeaponItem {
  id: string;
  subject: Subject;
  category: string;
  name: string;
  formulaLaTeX: string;
  /** ① 使いどころ・効果 */
  usageScenario: string;
  /** ② 発動条件リスト */
  triggerConditions: string[];
  /** ③ 成り立ちアニメーション種別 */
  derivationVisualType: string;
  derivationSteps: string[];
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  /** 武器マスター試練（静的プリセット。APIコスト0） */
  masteryChallenge?: WeaponMasteryChallenge;
}

// ------------------------------------------
// CustomSolutionNote（解説の自分流書き換えノート）
// ------------------------------------------

export interface CustomSolutionNote {
  problemId: string;
  /** 同じパターンの問題画面で自動紐付けするために保存する */
  patternId?: string;
  content: string;
  updatedAt: string;
}

/** パターンIDをキーとする自分流解法メモ（図鑑・ワークスペース・ライブラリで共有） */
export interface PatternNote {
  customText: string;
  updatedAt: string;
  aiFeedback?: string;
}

export type PatternNotesMap = Record<string, PatternNote>;

// ------------------------------------------
// MistakeTag（失点原因・なぜ間違えたか）
// ------------------------------------------

export type MistakeTag = 'calc_error' | 'condition_overlook' | 'formula_unknown' | 'approach_unknown';

/** 紙ノート写真の文字起こし + 論理デバッグ */
export interface HandwrittenNoteAnalysis {
  isRelevant?: boolean;
  error?: string;
  summaryNote: string;
  logicAudit: string;
  isSound: boolean;
}

/** 不正解時の失点原因診断 */
export interface MistakeDiagnosis {
  primaryTag: MistakeTag;
  mistakeAnalysisText: string;
}

// ------------------------------------------
// PatternLinkedMemo（単元演習時にポップアップ表示する自分流メモ）
// ------------------------------------------

export type PatternMemoSource = 'strategy' | 'note';

export interface PatternLinkedMemo {
  patternId: string;
  content: string;
  updatedAt: string;
  source: PatternMemoSource;
  label: string;
}

// ------------------------------------------
// ScratchpadCorrection（手書き途中式のAI赤ペン添削）
// ------------------------------------------

export type ScratchpadCorrectionOverall = 'good' | 'needs_fix' | 'empty';
export type ScratchpadCommentSeverity = 'error' | 'warning' | 'ok';

export interface ScratchpadCorrectionComment {
  /** 1始まり。特定できない場合は省略 */
  line?: number;
  severity: ScratchpadCommentSeverity;
  text: string;
}

export interface ScratchpadCorrectionResult {
  isRelevant?: boolean;
  error?: string;
  overall: ScratchpadCorrectionOverall;
  summary: string;
  comments: ScratchpadCorrectionComment[];
  source: 'llm' | 'local';
}

// ------------------------------------------
// GeometryScene（コスト0円SVG図形描画用データ）
// ------------------------------------------

export interface GeometryPoint {
  id: string;
  x: number;
  y: number;
  label?: string;
}

export interface GeometryCircle {
  id?: string;
  cx: number;
  cy: number;
  r: number;
  dashed?: boolean;
  label?: string;
}

export interface GeometrySegment {
  from: string;
  to: string;
  dashed?: boolean;
  label?: string;
}

export interface GeometryAngle {
  vertex: string;
  from: string;
  to: string;
  label: string;
}

export interface GeometryVector {
  from: string;
  to: string;
  label?: string;
}

export interface GeometryPolygon {
  pointIds: string[];
}

export interface GeometryScene {
  points: GeometryPoint[];
  circles?: GeometryCircle[];
  segments?: GeometrySegment[];
  polygons?: GeometryPolygon[];
  angles?: GeometryAngle[];
  vectors?: GeometryVector[];
  tangents?: GeometrySegment[];
  caption?: string;
}

// ------------------------------------------
// SolvedProblemRecord（マイライブラリ・復習用の解答履歴）
// ------------------------------------------

export interface SolvedProblemRecord {
  id: string;
  problem: GeneratedProblem;
  isCorrect: boolean;
  solvedAt: string;
  /** エビングハウス忘却曲線に基づく復習ステージ（0=直後 → 数値が大きいほど間隔が長い） */
  reviewStage: number;
  nextReviewAt: string;
  /** 失点原因タグ（不正解時）。復習後も履歴として残す */
  mistakeTag?: MistakeTag;
  /** なぜ間違えたかの自由記述 */
  mistakeNote?: string;
}

// ------------------------------------------
// CustomSolutionVerification（自分流解法メモのロジック検証）
// ------------------------------------------

export type CustomSolutionVerifyStatus = 'perfect' | 'warning' | 'invalid';

export interface CustomSolutionVerifyContext {
  mode?: 'problem' | 'pattern';
  questionText?: string;
  title?: string;
  unit?: string;
  patternName?: string;
  patternId?: string;
  strategyText?: string;
  keyFormula?: string;
  correctAnswer?: string | number;
  explanationSteps?: string[];
  exampleQuestion?: string;
  commonMistakes?: string;
}

export interface CustomSolutionVerifyResult {
  status: CustomSolutionVerifyStatus;
  feedback: string;
  edgeCaseNote?: string;
}

// ------------------------------------------
// ImageAnalysisResult（画像からの構造抽出。原問テキストは返さない）
// ------------------------------------------

export interface ImageLogicSummary {
  subject: Subject;
  unit: string;
  techniques: string[];
}

export interface ImageAnalysisResult {
  isValid?: boolean;
  error?: string;
  /** 抽象化した解法構造のみ。原問の文章・数値・設定は含めない */
  logic: ImageLogicSummary;
  /** 100%オリジナルの新規創作問題（類題）。複数検出時は先頭 */
  variantProblem: GeneratedProblem;
  /** 写真内の大問・小問から作った類題。1〜5問。単一なら長さ1 */
  detectedProblems: GeneratedProblem[];
  pattern: SolutionPattern;
  source: 'llm' | 'local';
  /** 解き方が既存パターンと同一で、バリエーションとして分類したとき true */
  matchedExisting?: boolean;
}
