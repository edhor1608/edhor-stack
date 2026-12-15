import { RuleTester } from 'eslint'
import rule from './require-encoded-path-param.mjs'

const tester = new RuleTester({
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
})

const filename = '/repo/src/client/orders.ts'

tester.run('require-encoded-path-param', rule, {
  valid: [
    { code: `sql\`/api/orders/\${orderId}\``, filename },
    { code: `fetch(\`/api/orders/\${'fixed'}\`)`, filename },
    { code: `const shopUrl = \`https://\${customDomain}\``, filename },
    { code: `const url = \`https://host/v1/projects/\${PROJECT}/locations\``, filename },
    { code: `fetch(\`/api/orders/\${orderId}\`)`, filename: '/repo/src/client/orders.spec.ts' },
    { code: `fetch(\`/api/orders/\${encodeResourceId(orderId)}/items\`)`, filename },
    { code: `fetch(\`/api/orders/\${encodeURIComponent(orderId)}\`)`, filename },
    { code: `fetch(\`\${baseUrl}/api/orders\`)`, filename },
    { code: `const label = \`Order \${orderId}\``, filename },
    { code: `fetch(\`/api/orders?id=\${orderId}\`)`, filename },
    { code: `fetch(\`/api/orders/v\${version}/list\`)`, filename },
  ],
  invalid: [
    { code: `fetch(\`/api/orders/\${encodeURI(orderId)}\`)`, filename, errors: [{ messageId: 'unencoded' }] },
    { code: `fetch(\`\${getSearchBaseUrl()}/api/search/\${resourceId}\`)`, filename, errors: [{ messageId: 'unencoded' }] },
    { code: `fetch(\`/api/orders/\${orderId}.json\`)`, filename, errors: [{ messageId: 'unencoded' }] },
    { code: `fetch(\`/api/orders/\${orderId}\`)`, filename, errors: [{ messageId: 'unencoded' }] },
    { code: `fetch(\`/api/orders/\${orderId}/items?top=10\`)`, filename, errors: [{ messageId: 'unencoded' }] },
    { code: `fetch(\`https://api.example.com/api/accounts/\${id}\`)`, filename, errors: [{ messageId: 'unencoded' }] },
  ],
})

console.log('require-encoded-path-param: all RuleTester cases passed')
