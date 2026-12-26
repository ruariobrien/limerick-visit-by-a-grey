let count = 0;
let failures = 0;

export function test(name, fn) {
  count++;
  try {
    fn();
    print('ok ' + count + ' - ' + name);
  } catch (error) {
    failures++;
    print('not ok ' + count + ' - ' + name);
    print(error && error.stack ? error.stack : String(error));
  }
}

export function eq(actual, expected) {
  const actualJSON = JSON.stringify(actual);
  const expectedJSON = JSON.stringify(expected);
  if (actualJSON !== expectedJSON) {
    throw new Error('expected ' + expectedJSON + ', got ' + actualJSON);
  }
}

export function ok(value, msg) {
  if (!value) throw new Error(msg || 'expected a truthy value');
}

export function near(a, b, tol = 1e-9) {
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a - b) > tol) {
    throw new Error('expected ' + a + ' to be within ' + tol + ' of ' + b);
  }
}

export function done() {
  print((count - failures) + '/' + count + ' tests passed');
  if (failures > 0) quit(1);
}
