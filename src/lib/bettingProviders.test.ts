import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BETTING_PROVIDERS,
  computeBettingCostKobo,
  getBettingProvider,
  validateBettingOrder,
} from './bettingProviders';

test('betting providers include popular Nigerian sportsbooks', () => {
  const ids = BETTING_PROVIDERS.map((p) => p.id);
  assert.ok(ids.includes('bet9ja'));
  assert.ok(ids.includes('sportybet'));
  assert.ok(ids.includes('1xbet'));
  assert.ok(ids.includes('betking'));
  assert.equal(getBettingProvider('unknown').id, BETTING_PROVIDERS[0].id);
});

test('computeBettingCostKobo converts Naira amounts safely', () => {
  assert.equal(computeBettingCostKobo(1000), 100000);
  assert.equal(computeBettingCostKobo(0), 0);
  assert.equal(computeBettingCostKobo(-500), 0);
  assert.equal(computeBettingCostKobo(Number.NaN), 0);
});

test('validateBettingOrder validates customer ID and Naira bounds', () => {
  assert.match(
    validateBettingOrder({ providerId: 'bet9ja', customerId: '12', amountNgn: 1000 }) || '',
    /Bet9ja User ID/
  );
  assert.match(
    validateBettingOrder({ providerId: 'sportybet', customerId: '08031234567', amountNgn: 50 }) || '',
    /between ₦100 and ₦200,000/
  );
  assert.match(
    validateBettingOrder({ providerId: 'sportybet', customerId: '08031234567', amountNgn: 250000 }) || '',
    /between ₦100 and ₦200,000/
  );
  assert.equal(
    validateBettingOrder({ providerId: 'bet9ja', customerId: '5512349', amountNgn: 2000 }),
    null
  );
});
