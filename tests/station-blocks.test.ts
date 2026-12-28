import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { blockMatchesAt, getLocalParts } from '../src/services/station-blocks';

const mondayNight = {
    id: 'night', station_id: 'station-a', name: 'Madrugada', start_time: '22:00', end_time: '02:00',
    weekdays_json: '[1]', special_dates_json: '[]', active: 1, priority: 0,
    interval_min_seconds: 0, interval_max_seconds: 0,
};
const timestamp = (iso: string) => Date.parse(iso);

test('matches a weekly overnight block on its starting day', () => {
    assert.equal(blockMatchesAt(mondayNight, timestamp('2026-12-21T23:15:00Z'), 'UTC'), true);
});

test('carries an overnight block into the following day', () => {
    assert.equal(blockMatchesAt(mondayNight, timestamp('2026-12-22T01:15:00Z'), 'UTC'), true);
});

test('does not carry the block into a day whose previous weekday was not selected', () => {
    assert.equal(blockMatchesAt(mondayNight, timestamp('2026-12-23T01:15:00Z'), 'UTC'), false);
});

test('excludes the exact end boundary', () => {
    assert.equal(blockMatchesAt(mondayNight, timestamp('2026-12-22T02:00:00Z'), 'UTC'), false);
});

test('uses station timezone to determine date and weekday', () => {
    const local = getLocalParts(timestamp('2026-12-22T02:30:00Z'), 'America/Sao_Paulo');
    assert.equal(local.date, '2026-12-21');
    assert.equal(local.weekday, 1);
});

test('special date activates a block even when its weekday is not configured', () => {
    const block = { ...mondayNight, start_time: '08:00', end_time: '09:00', weekdays_json: '[]', special_dates_json: '["2026-12-22"]' };
    assert.equal(blockMatchesAt(block, timestamp('2026-12-22T08:30:00Z'), 'UTC'), true);
});
