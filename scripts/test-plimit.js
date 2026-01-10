const pLimitModule = require('p-limit');
const pLimit = pLimitModule.default || pLimitModule;

console.log('Type of pLimit:', typeof pLimit);

if (typeof pLimit === 'function') {
    const limit = pLimit(2);
    console.log('✅ p-limit works correctly!');
} else {
    console.log('❌ p-limit is not a function');
}