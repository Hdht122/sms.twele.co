import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ESIM_BEGINNER_TIPS,
  TRAVEL_ESIM_DESTINATIONS,
  buildTravelEsimActivation,
  computeTravelEsimCostKobo,
  filterTravelEsimDestinations,
} from './travelEsim';

test('TRAVEL_ESIM_DESTINATIONS provides full sorted country list with data plans', () => {
  assert.ok(TRAVEL_ESIM_DESTINATIONS.length > 150);
  assert.ok(TRAVEL_ESIM_DESTINATIONS.some((d) => d.name === 'United States'));
  assert.ok(TRAVEL_ESIM_DESTINATIONS.some((d) => d.name === 'Nigeria'));
  assert.ok(TRAVEL_ESIM_DESTINATIONS.some((d) => d.name === 'Albania'));
  for (let i = 1; i < TRAVEL_ESIM_DESTINATIONS.length; i += 1) {
    assert.ok(
      TRAVEL_ESIM_DESTINATIONS[i - 1].name.localeCompare(TRAVEL_ESIM_DESTINATIONS[i].name) <= 0
    );
  }
});

test('filterTravelEsimDestinations searches by country name or ISO code', () => {
  assert.equal(
    filterTravelEsimDestinations(TRAVEL_ESIM_DESTINATIONS, '').length,
    TRAVEL_ESIM_DESTINATIONS.length
  );
  const ng = filterTravelEsimDestinations(TRAVEL_ESIM_DESTINATIONS, 'nigeria');
  assert.ok(ng.some((d) => d.code === 'NG'));
  const us = filterTravelEsimDestinations(TRAVEL_ESIM_DESTINATIONS, 'united states');
  assert.ok(us.some((d) => d.code === 'US'));
});

test('ESIM_BEGINNER_TIPS includes clear onboarding steps for new users', () => {
  assert.ok(ESIM_BEGINNER_TIPS.length >= 4);
  assert.ok(ESIM_BEGINNER_TIPS.some((tip) => tip.body.includes('*#06#')));
});

test('computeTravelEsimCostKobo converts USD plan + optional markup to kobo', () => {
  assert.equal(computeTravelEsimCostKobo(10, 1650, 350), 16850 * 100);
  assert.equal(computeTravelEsimCostKobo(0.35, 1650, 0), 578 * 100);
});

test('buildTravelEsimActivation formats valid LPA string, SM-DP+ address, and ICCID', () => {
  const esim = buildTravelEsimActivation('us', 'ab12cd', '12345678901');
  assert.equal(esim.smdpAddress, 'rsp.twele-esim.com');
  assert.equal(esim.activationCode, 'TWL-US-AB12CD');
  assert.equal(esim.iccid, '8901260012345678901');
  assert.equal(esim.lpaString, 'LPA:1$rsp.twele-esim.com$TWL-US-AB12CD');
});
