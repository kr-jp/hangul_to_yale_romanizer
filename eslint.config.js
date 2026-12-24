// 린트 설정 — 오류를 잡는 규칙만 쓴다 (포매팅 규칙·포매터 없음)
import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig([
  // public/ = 빌드 시 생성물, .claude/ = 로컬 작업 도구(워크트리 사본 포함)
  globalIgnores(['dist/', 'public/', '.claude/']),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ['src/**'],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    // 훅 규칙은 고전적인 두 가지만 — recommended 프리셋의 React Compiler 계열 규칙은 쓰지 않는다
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'warn',
    },
  },
  {
    // any가 섞이면 그 값이 지나는 곳은 타입 검사를 받지 않는다. types.ts의 이름을 바꾸고 엔진의 타입 선언
    // (src/converter/*.d.ts)을 고치지 않았을 때도 tsc는 알리지 않고 any로 보므로(skipLibCheck) 여기서 찾는다
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: { parserOptions: { projectService: true } },
    rules: {
      '@typescript-eslint/no-unsafe-argument': 'error',
      '@typescript-eslint/no-unsafe-assignment': 'error',
      '@typescript-eslint/no-unsafe-call': 'error',
      '@typescript-eslint/no-unsafe-member-access': 'error',
      '@typescript-eslint/no-unsafe-return': 'error',
    },
  },
  {
    files: ['tests/**', 'scripts/**', '*.config.{js,ts}'],
    languageOptions: { globals: globals.node },
  },
  {
    // 변환 엔진은 단위 테스트로 고정한 코드 — 동작이 같은 표현 차이([.\-]의 \- 등) 때문에 고치지 않는다
    files: ['src/converter/**'],
    rules: { 'no-useless-escape': 'off', 'no-useless-assignment': 'off' },
  },
  {
    // 기존 테스트는 고치지 않는다 (s = rec(…, s)처럼 마지막 대입을 쓰지 않는 서술이 있다)
    files: ['tests/**'],
    rules: { 'no-useless-assignment': 'off', '@typescript-eslint/no-unused-vars': 'off' },
  },
  {
    // 브라우저 테스트에서 await을 빠뜨리면 아무것도 확인하지 않은 채 통과한다 (타입 정보가 있어야 찾을 수 있다)
    files: ['tests/browser/**'],
    languageOptions: { parserOptions: { projectService: true } },
    rules: { '@typescript-eslint/no-floating-promises': 'error' },
  },
]);
