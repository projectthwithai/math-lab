// ==========================================
// Apex Suite: Math Lab - Exam / ★1-5 generation prompts
// ==========================================

import type { Subject } from '@/types/mathLab';
import { getDifficultyMeta, getDifficultyTier } from '@/lib/engine/difficultyScale';
import { VISUAL_TYPE_PROMPT_RULES } from '@/lib/engine/visualNeed';

export const JUNIOR_HIGH_BAN =
  '【全難易度・禁止事項（絶対遵守）】中学生レベルの多項式展開（例: (x+a)(x+b) の定数項）、' +
  '1行で暗算できる四則だけのドリル、小学校の平均の足し算割り算だけの作業は出力してはならない。' +
  '高校の教科書例題であっても、思考が0のコピペ代入だけを★4以上に出してはならない。';

export const LATEX_EXPLANATION_RULES =
  '【数式表記】問題文・選択肢・hints・stepByStep・keyFormula は KaTeX で描画する。' +
  '数式は必ず $...$ で囲み、標準LaTeX（\\frac, \\sin, \\sum, \\vec, \\lim, \\int, \\mathrm{pH} 等）を使う。' +
  'stepByStep は途中式を省略せず、各行が独立して読める美しい導出にする。' +
  'keyFormula は1行の中核公式を LaTeX で書く。逆算思考（ゴール→使う公式→不足条件）が読み取れること。';

export const VERIFICATION_CALC_RULES =
  '【正答の検算（必須）】JSON に verificationCalc を必ず含める。correctAnswer を書く直前に、手計算レベルで答えを導く検算式・途中式を短い日本語と $...$ で記述する。' +
  'verificationCalc と correctAnswer / calcLogicJS の結果が一致しない出力は禁止。' +
  '「述べよ」「証明せよ」と問題文に書く場合は format を descriptive にし、数値だけの当てずっぽう4択にしてはならない。' +
  '命題・対偶は真偽判定または対偶命題の4択にする。不可能な設問・計算ミス・問題と解答の不整合は絶対に返さない。';

export const TEMPLATE_PLACEHOLDER_RULES =
  '【テンプレート置換の厳守事項】templateText のプレースホルダーは {{varName}} 形式で、' +
  '値は数値または文字列のみ。{{a}}{{b}} のように変数を並べて文字列連結（2と2が22になる等）させてはならない。' +
  '係数や定数項は必ず calcLogicJS 内で sum = a + b, prod = a * b のように計算済みの派生変数を作り、' +
  'return の vars に含めて、templateText は x^2 + {{sum}}x + {{prod}} のように参照すること。' +
  'vars に { min, max, step } などのオブジェクトを入れてはならない（純粋な数値・文字列のみ）。' +
  'explanationSteps の各要素に「1. 」などの通し番号を付けない（表示側で番号を振る）。';

export const SUBJECT_RUBRIC =
  '【科目・分野ごとの難易度ルーブリック（厳守）】' +
  '■数学（数I・A・II・B・C・III）:' +
  '★1 教科書の基本公式の適用（ただし中学の展開ドリルは禁止）。' +
  '★2〜★3 典型入試、2条件の連立、共通テスト標準レベル。' +
  '★4〜★5 東大・京大・旧帝・難関大二次。文字定数を含む場合分け、通過領域、確率漸化式、立体の積分体積、空間ベクトル、複素数平面の軌跡など複数ステップの本格問題。単なる展開や一次計算は絶対禁止。' +
  '■物理（力学・熱・波動・電磁気・原子）:' +
  '★1 速度・運動方程式・オームの法則の直接代入。' +
  '★2〜★3 標準入試、エネルギー保存、ドップラー効果、回路計算。' +
  '★4〜★5 2物体の相対運動・重心系、非定常回路（過渡現象）、磁場中を動く導体棒の終端速度、斜めドップラー、光の干渉条件、ボーアの原子模型など難関大二次の標準〜難問。' +
  '■化学（理論・無機・有機）:' +
  '★1 モル計算、状態方程式の直接計算。' +
  '★2〜★3 蒸気圧、酸塩基滴定、気体の発生と性質、アルコールの反応。' +
  '★4〜★5 緩衝液の厳密pH、溶解度積の沈殿生成判定、無機金属イオンの系統分離、オゾン開裂や多段階反応の有機構造決定、ペプチド配列特定など難関大の本格問題。';

export const STAR5_CORE_RULES =
  '難易度★5は東大・京大・難関国公立の二次試験、および共通テストの大問最終設問レベルの高度な思考力を要する問題のみを出力せよ。' +
  JUNIOR_HIGH_BAN +
  '必ず次をすべて満たすこと:' +
  '(1) 文字定数を残した議論、または複数物理・化学過程の接続。' +
  '(2) 場合分けが3パターン以上、もしくは2つ以上の定理の融合。' +
  '(3) 答えは単なる代入値ではなく、個数・範囲の長さ・終端値・判定（0/1）・pH・確率などの思考結果。' +
  '(4) 解説 stepByStep は論理の根拠を6ステップ以上、途中式を LaTeX で書く。';

export const STAR5_FIELD_EXAMPLES =
  '【★5の分野例（該当単元ではこの水準）】' +
  '数I: 対称式の高次計算、文字定数の不等式の整数解個数、軸・区間が動く最大最小、解の配置、常に成り立つ条件、内接四角形、分散の定義を使う変量変換・外れ値。' +
  '数A: 条件付き確率と余事象の融合、確率漸化式、整数の不定方程式の非負解の個数、方べきと円周角の融合。' +
  '数II: 通過領域、剰余が1次式になる割り算、三角関数の方程式の解の個数、対数不等式の真数条件。' +
  '数B: 漸化式の特性方程式と和、標本と母集団の分散の関係。' +
  '数C: 空間ベクトルの垂線の足・体積、複素数の軌跡（円・直線）と交点。' +
  '数III: 極限の不等式評価、立体の回転体・断面積の積分体積、媒介変数表示の面積。' +
  '物理: 相対速度と重心系、RC過渡、導体棒の終端速度、斜めドップラー、ヤングの干渉、ボーア模型の光子エネルギー。' +
  '化学: 緩衝液の Henderson–Hasselbalch、Ksp とイオン積の比較、系統分離で沈殿するイオン数、オゾン分解のカルボニル数、ペプチドの部分加水分解。';

export function buildDifficultyGuide(difficulty: number, subject: Subject = 'math'): string {
  const subjectHint =
    subject === 'physics' ? '科目は物理。' : subject === 'chemistry' ? '科目は化学。' : '科目は数学。';

  if (difficulty <= 1) {
    return (
      subjectHint +
      '★1: 高校教科書の基本公式の適用。数学は定義・公式の確認（中学展開は禁止）。' +
      '物理は v=v0+at, F=ma, V=IR の直接代入可。化学はモル・PV=nRT の直接計算可。' +
      JUNIOR_HIGH_BAN
    );
  }
  if (difficulty === 2) {
    return subjectHint + '★2: 定期テスト後半・共通テスト基礎〜標準。1〜2段の変形を含める。' + JUNIOR_HIGH_BAN;
  }
  if (difficulty === 3) {
    return (
      subjectHint +
      '★3: 典型入試・共通テスト標準。2条件の連立、エネルギー保存、滴定、気体発生などを含めてよい。' +
      JUNIOR_HIGH_BAN
    );
  }
  if (difficulty === 4) {
    return (
      subjectHint +
      '★4: 難関大・国公立二次の標準。場合分けと条件の言い換えが必須。公式への数値代入だけは禁止。' +
      SUBJECT_RUBRIC
    );
  }
  return `${subjectHint}${STAR5_CORE_RULES} ${STAR5_FIELD_EXAMPLES} ${SUBJECT_RUBRIC}`;
}

export const VARIANT_META_SPEECH_BAN =
  '【問題文の絶対禁止】問題文・templateText に次を一切書いてはならない：' +
  '「見た目は日常の記録だが」「使う式は同じである」「同じ手順で解け」「解法は変えずに」' +
  '「解法パターン」「カモフラージュ」「変装」「太郎」「花子」などの会話による着せ替え、' +
  '作問者のメタ指示・解説・ヒント。出力するのは受験生が試験場で読む純粋な問題文のみ。';

export function buildExamVariantSystemPrompt(patternName: string, strategyText: string): string {
  return (
    `あなたは東大・難関大入試の数学・理科のプロ作問者です。\n` +
    `指定された解法パターン『${patternName}』(解法方針: ${strategyText}) を本質的に使用する問題について、\n` +
    `単なる会話文の着せ替えではなく、出題の数学的・科学的テーマそのものを異なる角度から切り取った本物の入試良問（GeneratedProblem型）を1問生成してください。\n` +
    `【数学的帰納法の場合の例】:\n` +
    `・テーマA: 多項式や階乗の不等式の証明\n` +
    `・テーマB: n^k + an が特定の整数の倍数であることの証明\n` +
    `・テーマC: 漸化式の一般項を推測して帰納法で証明する融合題\n` +
    `・テーマD: 平面分割やゲームの勝敗に関する離散数学の帰納法\n` +
    `【出力ルール】:\n` +
    `・純粋な問題文のみを出力し、問題文の中に解説やメタ発言を含めないこと。\n` +
    `・数式は必ず $...$ または $$...$$ で厳密に囲み、生LaTeXコードが地の文に露出しないこと。\n` +
    VARIANT_META_SPEECH_BAN +
    SUBJECT_RUBRIC +
    JUNIOR_HIGH_BAN +
    LATEX_EXPLANATION_RULES +
    TEMPLATE_PLACEHOLDER_RULES +
    VERIFICATION_CALC_RULES +
    VISUAL_TYPE_PROMPT_RULES +
    '会話文・日常記録への着せ替えは禁止。テーマそのものを変えること。' +
    '出力は必ずJSON形式のみとし、余計な説明文を含めないでください。' +
    '再利用可能なテンプレート（変数の範囲・計算ロジックJS・テンプレート文）を生成してください。' +
    'calcLogicJSはJavaScriptの関数本体の文字列で、引数varsを受け取り、' +
    '{ vars: object, correctAnswer: string | number, explanationSteps?: string[] } を返す。' +
    'verificationCalc は correctAnswer の直前に必ず書く検算メモ（string）。' +
    'correctAnswer は空文字・未定義・null 禁止。' +
    'themeLabel は受験生向けの短いテーマ名（例: 階乗不等式、整数の倍数、漸化式の一般項、平面分割）。' +
    'camouflageStyle は使わない。'
  );
}

export function buildProblemSystemPrompt(options: {
  difficulty: number;
  subject?: Subject;
  unitTitle?: string;
  userRequest?: boolean;
  examPaper?: boolean;
  lockedPatternName?: string;
  lockedStrategy?: string;
  lockedExample?: string;
}): string {
  const subject = options.subject ?? 'math';
  const tierGuide = buildDifficultyGuide(options.difficulty, subject);
  const examLead = options.examPaper
    ? 'あなたは難関大学入試の作問委員である。高校数学・物理・化学の「大問」を作成する。'
    : 'あなたは高校生向けの数学・物理・化学の問題作成AIです。';
  const patternLock = options.lockedPatternName
    ? `【最優先・必須】図鑑パターン「${options.lockedPatternName}」に完全一致する問題だけを出せ。` +
      `方針: ${options.lockedStrategy ?? ''}。例題の型: ${options.lockedExample ?? ''}。` +
      'このパターン以外の公式・別単元の典型題は禁止。' +
      '「漸化式」なら必ず $a_{n+1}=p a_n+q$ 型（または題意の漸化式）を用い、等差数列の和・等比の和など別パターンを出してはならない。'
    : '';

  return (
    examLead +
    patternLock +
    SUBJECT_RUBRIC +
    JUNIOR_HIGH_BAN +
    LATEX_EXPLANATION_RULES +
    TEMPLATE_PLACEHOLDER_RULES +
    VERIFICATION_CALC_RULES +
    '出力は必ずJSON形式のみとし、余計な説明文を含めないでください。' +
    '再利用可能なテンプレート（変数の範囲・計算ロジックJS・テンプレート文）を生成してください。' +
    'calcLogicJSはJavaScriptの関数本体の文字列で、引数varsを受け取り、' +
    '{ vars: object, correctAnswer: string | number, explanationSteps?: string[] } を返してください。' +
    'verificationCalc は correctAnswer の直前に必ず書く検算メモ（string）。' +
    'correctAnswer は空文字・未定義・null 禁止。入力問題は必ず具体的な数値、または完全に求めた式（例: $x=\\pm 2$）を返す。' +
    '無理式の対称式 $(x+y)^2-2xy$ では Math.round で端数を潰さず、分数なら n/d 形式で返す。' +
    '例: $x=\\frac{\\sqrt{a}+\\sqrt{b}}{\\sqrt{a}-\\sqrt{b}}$ と逆数の y について $x^2+y^2$ を問うなら、a,b は具体整数にし、correctAnswer は (2(a+b)/(a-b))^2-2 を四捨五入した整数（a=6,b=5 なら 482、a=3,b=2 なら 98）。固定値 98 を使い回さない。' +
    'explanationSteps の各要素にも $...$ の途中式を含める。' +
    '2次関数・一次関数・三角関数のグラフ問題では、クライアント側SVG描画のため vars に係数を必ず含める。' +
    'quadratic は a,b,c または a,p,q。linear は m,b。sine は amplitude,frequency。画像生成は使わない。' +
    '三角形・円・接線・ベクトル・点と直線の問題では geometryScene を必ず付ける。' +
    'geometryScene は { points:[{id,x,y,label}], segments:[{from,to,dashed?,label?}], circles:[{cx,cy,r,dashed?,label?}], ' +
    'angles:[{vertex,from,to,label}], vectors:[{from,to,label}], tangents:[{from,to}], caption }。座標は -10〜10 程度。' +
    VISUAL_TYPE_PROMPT_RULES +
    '難易度指定に従い、問題の構造そのものを劇的に分岐させてください。' +
    '★4以上では「計算するだけ」の問題を出してはいけない。' +
    (options.unitTitle ? `今回の単元タイトルは「${options.unitTitle}」。この単元から逸脱しない。` : '') +
    (options.userRequest ? 'ユーザーの作問リクエスト（userRequest）の単元・難易度・出題形式を最優先で反映してください。' : '') +
    tierGuide
  );
}

export function buildMockExamSystemPrompt(
  difficulty: number,
  questionCount: number,
  subjects: Subject[] = ['math']
): string {
  const meta = getDifficultyMeta(difficulty);
  const tier = getDifficultyTier(difficulty);
  const primary = subjects[0] ?? 'math';
  return (
    buildProblemSystemPrompt({ difficulty, subject: primary, examPaper: true }) +
    `今回は模試として大問をちょうど ${questionCount} 問、難易度 ${meta.starLabel}${meta.label}（tier=${tier}）で作成する。` +
    `出題科目の集合: ${subjects.join(', ')}。各スロットの subject / unitTitle を守る。` +
    '各問は独立した大問とし、小問の羅列だけの中学ドリルにしてはならない。' +
    'problems 配列のみを返す。'
  );
}

export function isLowQualityDummyQuestion(text: string, difficulty = 5): boolean {
  const t = text.replace(/\s+/g, '');
  if (/中学/.test(t)) return true;
  if (/展開/.test(t) && /定数項/.test(t)) return true;
  if (/\(x[+\-±]/.test(t) && /定数項/.test(t)) return true;
  if (difficulty < 4) return false;
  if (/人の中から\d*人を選ぶ組合せ/.test(text)) return true;
  if (/最大公約数を、ユークリッド/.test(text)) return true;
  if (/を\(x-/.test(t) && /割ったときの余り/.test(t) && !/1次/.test(t)) return true;
  if (/真上に投げ上げた物体の/.test(text) && /秒後の速度/.test(text)) return true;
  if (/オームの法則に従う抵抗/.test(text) && /電流/.test(text)) return true;
  if (/半減期が/.test(text) && /残っている質量/.test(text)) return true;
  if (/分子量.*物質量/.test(text) && /g のとき/.test(text)) return true;
  return false;
}
