import { regenerateProblemLocally } from '@/lib/engine/localRegenerator';
import type { GeneratedProblem } from '@/types/mathLab';

const base: GeneratedProblem = {
  id: 't1',
  subject: 'math',
  unit: 'u',
  title: 't',
  difficulty: 2,
  format: 'input',
  questionText: '',
  visualType: 'none',
  visualConfig: { type: 'none', params: {} },
  correctAnswer: '',
  hints: ['h1', 'h2', 'h3'],
  explanation: { stepByStep: [], keyFormula: '', commonMistakes: '' },
  templateConfig: {
    variables: { a: { min: 2, max: 5, step: 1 }, b: { min: 2, max: 5, step: 1 } },
    templateText: '$x^2 + {sum}x + {prod}$ と {{a}}{{b}} と x^{n} と \\frac{{{a}}}{2}',
    calcLogicJS:
      'const a=vars.a,b=vars.b; return { vars:{ a, b, sum:a+b, prod:a*b, junk:{min:1,max:2}, n: 3 }, correctAnswer: a*b, choices:[{text:"A"}, "B"], explanationSteps:["1. 展開する {{sum}}","2.5倍する","3. {{prod}}"] };',
  },
};

for (let i = 0; i < 3; i += 1) {
  const p = regenerateProblemLocally(base);
  console.log(p.questionText, '|', p.correctAnswer, '|', JSON.stringify(p.choices), '|', JSON.stringify(p.explanation.stepByStep));
}

const noDerive: GeneratedProblem = {
  ...base,
  templateConfig: {
    ...base.templateConfig!,
    templateText: 'x^2 + {{sum}}x + {{prod}}',
    calcLogicJS: 'return { vars:{}, correctAnswer: vars.a*vars.b };',
  },
};
console.log(regenerateProblemLocally(noDerive).questionText);
