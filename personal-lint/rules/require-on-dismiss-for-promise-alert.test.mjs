import { RuleTester } from 'eslint'
import rule from './require-on-dismiss-for-promise-alert.mjs'

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
})

tester.run('require-on-dismiss-for-promise-alert', rule, {
  valid: [
    "import { Alert } from 'react-native'; Alert.alert('x')",
    "import { Alert } from 'react-native'; new Promise(resolve => Alert.alert('x', 'y', [], { onDismiss: resolve }))",
    "import { Alert } from 'react-native'; const options = getOptions(); new Promise(resolve => Alert.alert('x', 'y', [], options))",
  ],
  invalid: [
    {
      code: "import { Alert } from 'react-native'; new Promise(resolve => Alert.alert('x', 'y', []))",
      errors: [{ messageId: 'missingOnDismiss' }],
    },
    {
      code: "import { Alert as RNAlert } from 'react-native'; new Promise(resolve => RNAlert.alert('x', 'y', [], {}))",
      errors: [{ messageId: 'missingOnDismiss' }],
    },
  ],
})

console.log('require-on-dismiss-for-promise-alert: alle RuleTester-Fälle grün')
