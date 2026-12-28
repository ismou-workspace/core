import { describe, expect, it } from 'vitest';
import { inertResponse } from '../../../src/modules/entities/provider.gateway';

const PASSED = ['content-type', 'content-length'];

describe('inertResponse', () => {
  it('passes the answer on, inert', () => {
    const answer = new Response('<script>alert(1)</script>', {
      headers: { 'content-type': 'text/html', 'content-length': '25' },
    });

    const passed = inertResponse(answer, PASSED);

    expect(passed.headers.get('content-length')).toBe('25');
    expect(passed.headers.get('x-content-type-options')).toBe('nosniff');
    expect(passed.headers.get('content-security-policy')).toContain('sandbox');
  });

  it('drops the length of an answer compressed on the way: `fetch` hands it decompressed', () => {
    const answer = new Response('{}', {
      headers: {
        'content-type': 'application/json',
        'content-length': '2',
        'content-encoding': 'gzip',
      },
    });

    expect(inertResponse(answer, PASSED).headers.get('content-length')).toBeNull();
  });
});
