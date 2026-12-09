import { expect, test } from 'vitest';
import { applyParamDefaults } from './param-defaults.js';

const params = [
  { name: 'LLM_PROVIDER', options: { default: 'openai' } },
  { name: 'LLM_MAX_ATTEMPTS', options: { default: 2 } },
  { name: 'OPENAI_MODEL', options: {} },
];

test('an unset or empty variable takes the param default', () => {
  const env: NodeJS.ProcessEnv = { LLM_PROVIDER: '' };

  applyParamDefaults(env, params);

  expect(env).toEqual({
    LLM_PROVIDER: 'openai',
    LLM_MAX_ATTEMPTS: '2',
    OPENAI_MODEL: '',
  });
});

test('a variable already set keeps its value', () => {
  const env: NodeJS.ProcessEnv = { LLM_PROVIDER: 'fake', OPENAI_MODEL: 'm' };

  applyParamDefaults(env, params);

  expect(env).toMatchObject({ LLM_PROVIDER: 'fake', OPENAI_MODEL: 'm' });
});
