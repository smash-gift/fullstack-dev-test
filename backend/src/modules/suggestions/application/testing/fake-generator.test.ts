import { FakeGenerator } from './fakes.js';
import { runMessageGeneratorContract } from '../../adapters/out/llm/message-generator.contract.js';

// The use-case tests trust FakeGenerator to behave like a real adapter; running it through the
// same contract keeps that trust honest.
runMessageGeneratorContract('FakeGenerator', () => {
  const generator = new FakeGenerator();
  return {
    generator,
    arrangeSuccess: () => undefined,
    arrangeFailure: () => {
      generator.failWith('unavailable');
    },
  };
});
