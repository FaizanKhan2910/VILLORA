import { describe, expect, it } from 'vitest';
import { canon, commitHash } from './canon';

describe('canonical bid hashing', () => {
  it('matches the shared backend SHA-256 test vector', async () => {
    const bid = {
      tiers: [
        { from_qty: 0, to_qty: 49, price: 145 },
        { from_qty: 50, to_qty: 149, price: 129 },
        { from_qty: 150, to_qty: 299, price: 123 },
        { from_qty: 300, to_qty: null, price: 120 },
      ],
      delivery_fee: 200,
    };
    const nonce = 'n2';

    const expectedCanonical =
      '{"delivery_fee":200,"tiers":[{"from_qty":0,"price":145,"to_qty":49},{"from_qty":50,"price":129,"to_qty":149},{"from_qty":150,"price":123,"to_qty":299},{"from_qty":300,"price":120,"to_qty":null}]}';

    expect(canon(bid)).toBe(expectedCanonical);

    const hash = await commitHash(bid, nonce);
    expect(hash).toBe(
      '519e981264591cf74dd7d89b8e8c6b2653f329bb87a953d126d0f3b0cf89be17'
    );
  });
});
