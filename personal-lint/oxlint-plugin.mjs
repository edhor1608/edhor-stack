// Bundles custom rules from ./rules/ as an oxlint JS plugin.
// Each rule stays ESLint RuleTester compatible (rules/*.test.mjs).
import noOneOffHelper from './rules/no-one-off-helper.mjs'
import noOneOffType from './rules/no-one-off-type.mjs'
import preferSatisfies from './rules/prefer-satisfies.mjs'
import preferAsConstObject from './rules/prefer-as-const-object.mjs'
import noAiSdkCallOptionInProviderOptions from './rules/no-ai-sdk-call-option-in-provider-options.mjs'
import noAiSdkSystemRoleInMessages from './rules/no-ai-sdk-system-role-in-messages.mjs'
import noCoerceDateAtRequestBoundary from './rules/no-coerce-date-at-request-boundary.mjs'
import noErrorOnlyVitestEvalCheck from './rules/no-error-only-vitest-eval-check.mjs'
import noRawLzStringPersistence from './rules/no-raw-lz-string-persistence.mjs'
import noUnlimitedLintDisable from './rules/no-unlimited-lint-disable.mjs'
import requireLintDisableReason from './rules/require-lint-disable-reason.mjs'
import noCommentedOutCode from './rules/no-commented-out-code.mjs'
import requireIssueReferenceForTodo from './rules/require-issue-reference-for-todo.mjs'
import noSilentCatchFallback from './rules/no-silent-catch-fallback.mjs'
import noPassThroughWrapper from './rules/no-pass-through-wrapper.mjs'
import noEmptyCatchWithoutReason from './rules/no-empty-catch-without-reason.mjs'
import requireOnDismissForPromiseAlert from './rules/require-on-dismiss-for-promise-alert.mjs'
import requireValidationSourceAssertion from './rules/require-validation-source-assertion.mjs'
import requireExplicitZodObjectModeAtBoundary from './rules/require-explicit-zod-object-mode-at-boundary.mjs'
import noFreshFallbackInHookDeps from './rules/no-fresh-fallback-in-hook-deps.mjs'
import noZodUnionAllOptionalBranch from './rules/no-zod-union-all-optional-branch.mjs'
import requireOffsetDatetimeInToolSchema from './rules/require-offset-datetime-in-tool-schema.mjs'
import mswListenAtModuleScopeWithError from './rules/msw-listen-at-module-scope-with-error.mjs'
import noCodeComment from './rules/no-code-comment.mjs'
import noFloatingModelAlias from './rules/no-floating-model-alias.mjs'
import noZodDefaultInUpdateSchema from './rules/no-zod-default-in-update-schema.mjs'
import noZodCustomWithoutCheck from './rules/no-zod-custom-without-check.mjs'
import noOptionalDescribeOverride from './rules/no-optional-describe-override.mjs'
import noWriteInPromiseAllWithRead from './rules/no-write-in-promise-all-with-read.mjs'
import noLoggingWholeObjects from './rules/no-logging-whole-objects.mjs'
import requireEncodedPathParam from './rules/require-encoded-path-param.mjs'

export default {
  // meta.name ist das Rule-Präfix: personal/no-one-off-helper
  meta: { name: 'personal' },
  rules: {
    'no-one-off-helper': noOneOffHelper,
    'no-one-off-type': noOneOffType,
    'prefer-satisfies': preferSatisfies,
    'prefer-as-const-object': preferAsConstObject,
    'no-ai-sdk-call-option-in-provider-options': noAiSdkCallOptionInProviderOptions,
    'no-ai-sdk-system-role-in-messages': noAiSdkSystemRoleInMessages,
    'no-coerce-date-at-request-boundary': noCoerceDateAtRequestBoundary,
    'no-error-only-vitest-eval-check': noErrorOnlyVitestEvalCheck,
    'no-raw-lz-string-persistence': noRawLzStringPersistence,
    'no-unlimited-lint-disable': noUnlimitedLintDisable,
    'require-lint-disable-reason': requireLintDisableReason,
    'no-commented-out-code': noCommentedOutCode,
    'require-issue-reference-for-todo': requireIssueReferenceForTodo,
    'no-silent-catch-fallback': noSilentCatchFallback,
    'no-pass-through-wrapper': noPassThroughWrapper,
    'no-empty-catch-without-reason': noEmptyCatchWithoutReason,
    'require-on-dismiss-for-promise-alert': requireOnDismissForPromiseAlert,
    'require-validation-source-assertion': requireValidationSourceAssertion,
    'require-explicit-zod-object-mode-at-boundary': requireExplicitZodObjectModeAtBoundary,
    'no-fresh-fallback-in-hook-deps': noFreshFallbackInHookDeps,
    'no-zod-union-all-optional-branch': noZodUnionAllOptionalBranch,
    'require-offset-datetime-in-tool-schema': requireOffsetDatetimeInToolSchema,
    'msw-listen-at-module-scope-with-error': mswListenAtModuleScopeWithError,
    'no-code-comment': noCodeComment,
    'no-floating-model-alias': noFloatingModelAlias,
    'no-zod-default-in-update-schema': noZodDefaultInUpdateSchema,
    'no-zod-custom-without-check': noZodCustomWithoutCheck,
    'no-optional-describe-override': noOptionalDescribeOverride,
    'no-write-in-promise-all-with-read': noWriteInPromiseAllWithRead,
    'no-logging-whole-objects': noLoggingWholeObjects,
    'require-encoded-path-param': requireEncodedPathParam,
  },
}
