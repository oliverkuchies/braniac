import { defineConfig } from 'eslint/config';
import prettierRecommended from 'eslint-plugin-prettier/recommended';
import simpleImportSort from 'eslint-plugin-simple-import-sort';
import sonarjs from 'eslint-plugin-sonarjs';
import unusedImports from 'eslint-plugin-unused-imports';
import tseslint from 'typescript-eslint';

const TYPESCRIPT_FILES = ['**/*.{ts,tsx,mts,cts}'];
const TEST_FILES = ['**/*.{spec,test}.{ts,tsx}', '**/test/**/*.{ts,tsx}'];

const TEMPLATE_LOGIC_RESTRICTION = {
    selector: 'TemplateLiteral > LogicalExpression',
    message:
        'Logical expressions in template literals are not allowed. Extract the value to a named variable.',
};

const AWAIT_ARGUMENT_RESTRICTION = {
    selector: ':matches(CallExpression, NewExpression) > AwaitExpression.arguments',
    message:
        'Awaited values passed straight into a call are not allowed. Assign the value to a named variable first.',
};

const MAX_PARAMS_RESTRICTION = {
    selector:
        ":function[params.length>3]:not(MethodDefinition[kind='constructor'] > FunctionExpression):has(> :matches(Identifier, ObjectPattern, ArrayPattern, AssignmentPattern, RestElement)[decorators.length=0])",
    message:
        'Functions and methods take at most 3 parameters. Group related values into a named object type.',
};

const DEMETER_RESTRICTION = {
    selector:
        "MemberExpression[object.type='MemberExpression'][object.object.type='MemberExpression']:not(MemberExpression > MemberExpression.object)",
    message:
        'Reaching more than two properties into an object breaks the Law of Demeter. Ask the nearest object for what you need instead.',
};

const SPREAD_EXPRESSION_RESTRICTION = {
    selector:
        "SpreadElement > :matches(LogicalExpression[operator!='&&'], CallExpression, AwaitExpression).argument",
    message:
        'Spreading a computed value is not allowed. Assign it to a named const and spread that.',
};

const NESTED_CALL_RESTRICTION = {
    selector:
        ":matches(CallExpression, NewExpression) > .arguments:matches(CallExpression, NewExpression, TSNonNullExpression[expression.type='CallExpression'], TSAsExpression[expression.type='CallExpression'], ChainExpression[expression.type='CallExpression'])",
    message:
        'Calls passed straight into another call are not allowed. Assign the result to a named variable first.',
};

const INLINE_RETURN_TYPE_RESTRICTION = {
    selector: ':function > TSTypeAnnotation TSTypeLiteral',
    message: 'Inline object types in return types are not allowed. Extract to a named type.',
};

const INLINE_PARAMETER_TYPE_RESTRICTION = {
    selector: ':function > Identifier > TSTypeAnnotation TSTypeLiteral',
    message: 'Inline object types in parameter types are not allowed. Extract to a named type.',
};

export default defineConfig(
    {
        ignores: [
            '**/dist/**',
            '**/coverage/**',
            '**/node_modules/**',
            'out/**',
            'storybook-static/**',
            'site/**',
            'fixtures/**',
        ],
    },
    {
        files: TYPESCRIPT_FILES,
        extends: [tseslint.configs.recommended],
        plugins: {
            'simple-import-sort': simpleImportSort,
            sonarjs,
            'unused-imports': unusedImports,
        },
        rules: {
            curly: ['error', 'all'],
            'no-ternary': 'error',
            'no-restricted-syntax': [
                'error',
                TEMPLATE_LOGIC_RESTRICTION,
                AWAIT_ARGUMENT_RESTRICTION,
                MAX_PARAMS_RESTRICTION,
                DEMETER_RESTRICTION,
                SPREAD_EXPRESSION_RESTRICTION,
                NESTED_CALL_RESTRICTION,
                INLINE_RETURN_TYPE_RESTRICTION,
                INLINE_PARAMETER_TYPE_RESTRICTION,
            ],
            complexity: ['error', { max: 5, variant: 'modified' }],
            'sonarjs/no-duplicate-string': ['error', { threshold: 2 }],
            'simple-import-sort/imports': 'error',
            'simple-import-sort/exports': 'error',
            '@typescript-eslint/no-unused-vars': 'off',
            'unused-imports/no-unused-imports': 'error',
            'unused-imports/no-unused-vars': [
                'error',
                {
                    vars: 'all',
                    varsIgnorePattern: '^_',
                    args: 'after-used',
                    argsIgnorePattern: '^_',
                    ignoreRestSiblings: true,
                },
            ],
            '@typescript-eslint/consistent-type-definitions': ['error', 'type'],
            'no-duplicate-imports': ['error', { allowSeparateTypeImports: true }],
        },
    },
    {
        files: TEST_FILES,
        rules: {
            '@typescript-eslint/no-explicit-any': 'off',
            'no-restricted-syntax': ['error', TEMPLATE_LOGIC_RESTRICTION],
        },
    },
    {
        ...prettierRecommended,
        files: TYPESCRIPT_FILES,
        rules: {
            ...prettierRecommended.rules,
            'prettier/prettier': ['error', { singleQuote: true, printWidth: 120 }],
            curly: ['error', 'all'],
        },
    },
);
