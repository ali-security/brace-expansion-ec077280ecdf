var test = require('tape');
var expand = require('..');
var performance = require('perf_hooks').performance;

function totalLength(list) {
  return list.reduce(function (sum, s) { return sum + s.length; }, 0);
}

// CVE-2026-14257: `max` caps the number of results but not their length, so
// chaining many brace groups keeps the count under `max` while each result
// grows with the number of groups. Building 100k long results (and the
// intermediate arrays combined along the way) exhausted memory and crashed
// the process with an uncatchable out-of-memory error.
test('total expansion length is bounded', function(t) {
  var str = '{a,b}'.repeat(1500)
  var startTime = performance.now()
  var expanded = expand(str)
  var endTime = performance.now()

  var total = totalLength(expanded)
  t.ok(
    total <= 4000000,
    `Expected total length (${total}) to be bounded`
  )
  t.ok(expanded.length > 0, 'still returns a (truncated) result')
  t.ok(
    expanded.every(function (s) { return /^[ab]+$/.test(s); }),
    'results are valid expansions'
  )
  t.ok(
    endTime - startTime < 5000,
    `Expected time (${endTime - startTime}ms) to be less than 5000ms`
  )

  // The bound is a single accumulator, not a per-level limit, so it holds no
  // matter how many brace groups are chained - not `groups * maxLength`.
  var groupCounts = [100, 1500, 5000]
  for (var i = 0; i < groupCounts.length; i++) {
    var groups = groupCounts[i]
    var groupTotal = totalLength(expand('{a,b}'.repeat(groups)))
    t.ok(
      groupTotal <= 4000000,
      `Expected total length (${groupTotal}) to stay bounded at ${groups} groups`
    )
  }

  t.end();
})

// Expanding the tail iteratively (rather than recursing once per brace group)
// keeps native stack depth constant, so deeply chained input that used to throw
// `RangeError: Maximum call stack size exceeded` around ~2,700 groups now
// returns a bounded result.
test('deep chaining does not overflow the stack', function(t) {
  var str = '{a,b}'.repeat(50000)
  t.doesNotThrow(function () {
    var expanded = expand(str)
    t.ok(expanded.length > 0, 'still returns a (truncated) result')
    t.ok(
      totalLength(expanded) <= 4000000,
      'output stays bounded'
    )
  })

  t.end();
})

test('maxLength option bounds output size', function (t) {
  var str = '{a,b}'.repeat(1500)
  var expanded = expand(str, { maxLength: 100000 })
  var total = totalLength(expanded)
  t.ok(
    total <= 100000,
    `Expected total length (${total}) to respect maxLength`
  )

  // The `${...}` literal branch combines its body with the expanded tail and
  // must be bounded the same way.
  var dollar = '${x}' + '{a,b}'.repeat(20)
  var expandedDollar = expand(dollar, { maxLength: 100000 })
  var dollarLength = totalLength(expandedDollar)
  t.ok(
    dollarLength <= 100000,
    `Expected total length (${dollarLength}) to respect maxLength`
  )

  // A literal or non-expanding tail is appended to every combined prefix, so
  // it is bounded the same way too.
  var tails = [
    '{a,b}'.repeat(20) + 'x'.repeat(100),
    '{a,b}'.repeat(20) + '{x}' + 'y'.repeat(100)
  ]
  for (var i = 0; i < tails.length; i++) {
    var tailLength = totalLength(expand(tails[i], { maxLength: 100000 }))
    t.ok(
      tailLength <= 100000,
      `Expected total length (${tailLength}) to respect maxLength`
    )
  }

  t.end();
})

test('expansions under the limits are untouched', function (t) {
  // 2^16 results of 16 characters each stay below both `max` and `maxLength`.
  var expanded = expand('{a,b}'.repeat(16))
  t.equal(expanded.length, 65536, 'every combination is kept')
  t.equal(expanded[0], 'a'.repeat(16), 'first combination')
  t.equal(expanded[expanded.length - 1], 'b'.repeat(16), 'last combination')

  t.deepEqual(expand('a{b,c}d{e,f}g', { maxLength: 100 }),
    ['abdeg', 'abdfg', 'acdeg', 'acdfg'], 'small inputs are unaffected')
  t.end();
})
