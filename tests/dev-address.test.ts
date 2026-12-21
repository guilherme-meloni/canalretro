import { strict as assert } from 'node:assert';
import { test } from 'node:test';
const { validBindAddress } = require('../scripts/dev-address');

test('development bind accepts one unicast address and rejects wildcard or invalid ranges', () => {
    assert.equal(validBindAddress('100.89.81.37'), true);
    assert.equal(validBindAddress('127.0.0.1'), true);
    assert.equal(validBindAddress('0.0.0.0'), false);
    assert.equal(validBindAddress('0.1.2.3'), false);
    assert.equal(validBindAddress('239.1.2.3'), false);
    assert.equal(validBindAddress('not-an-ip'), false);
});
