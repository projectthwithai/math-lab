import { SYMMETRIC_RATIONALIZATION_CALC } from './lib/engine/calcLogicFragments.ts';

const run = (a: number, b: number) => {
  const fn = new Function('vars', SYMMETRIC_RATIONALIZATION_CALC) as (v: { a: number; b: number }) => {
    correctAnswer: string;
  };
  return fn({ a, b });
};
console.log('8,2', run(8, 2));
console.log('3,2', run(3, 2));