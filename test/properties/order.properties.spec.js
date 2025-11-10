const fc = require('fast-check');

const { subtotal } = require('../../src/subtotal');
const { discounts } = require('../../src/discounts');
const { total } = require('../../src/total');
const { tax } = require('../../src/tax');
const { delivery } = require('../../src/delivery');

// These arbitrary generators provide primitive building blocks for constructing orders and contexts in property-based tests
//
// To learn more about primitives: https://fast-check.dev/docs/core-blocks/arbitraries/primitives
// To learn more about combiners: https://fast-check.dev/docs/core-blocks/arbitraries/combiners
const skuArb = fc.constantFrom('P6-POTATO', 'P12-POTATO', 'P24-POTATO', 'P6-SAUER', 'P12-SAUER');
const addOnArb = fc.constantFrom('sour-cream', 'fried-onion', 'bacon-bits');
const fillingArb = fc.constantFrom('potato', 'sauerkraut', 'sweet-cheese', 'mushroom');
const kindArb = fc.constantFrom('hot', 'frozen');
const tierArb = fc.constantFrom('guest', 'regular', 'vip');
const zoneArb = fc.constantFrom('local', 'outer');

// This composite arbitrary generator builds an order item object using the primitive building blocks defined above
// Each field in the object below specifies the arbitrary generator to use for that field
//
// To learn more about composite arbitraries: https://fast-check.dev/docs/core-blocks/arbitraries/composites
const orderItemArb = fc.record({
  // e.g., this will use the kindArb to generate a value for the 'kind' field
  kind: kindArb,
  sku: skuArb,
  title: fc.string(),
  filling: fillingArb,
  qty: fc.constantFrom(6, 12, 24),
  unitPriceCents: fc.integer({ min: 500, max: 3000 }),
  addOns: fc.array(addOnArb, { maxLength: 3 })
});

// We use the orderItemArb defined above to build an order object that contains an array of order items
const orderArb = fc.record({
  // we specify the maximum and minimum length of the items array here
  items: fc.array(orderItemArb, { minLength: 1, maxLength: 5 })
});

const contextArb = fc.record({
  tier: tierArb,
  zone: zoneArb,
  rush: fc.boolean(),
  couponCode: fc.option(fc.constantFrom('SAVE5', 'HALFOFF', 'FREESHIP'))
});

// ------------------------------------------------------------------------------
// To test discounts, tax, delivery and total, you will need to add more
// arbitraries to represent the context in which an order is placed.
//
// You will find the following building blocks helpful:
//
// fc.boolean() - to represent true/false flags
// fc.constantFrom(...) - to represent enumerated values
// fc.record({ ... }) - to build composite objects
// fc.optional(...) - to represent optional fields
// ------------------------------------------------------------------------------


describe('Property-Based Tests for Orders', () => {
  describe('Invariants', () => {
    
    // Here's an example preservation property!
    it('subtotal should always be non-negative integer', () => {
      fc.assert(
        fc.property(orderArb, (order) => {
          const result = subtotal(order);
          return result >= 0 && Number.isInteger(result);
        }),
        { numRuns: 50 }
      );
    });

    // ---------------------------------------------------------------------------
    // Add more invariant properties for discounts, tax, delivery, and total here
    // You can adapt the starter code below.
    // Feel free to copy, paste, and modify as needed multiple times.
    // ---------------------------------------------------------------------------
    //
    // it('subtotal should always be non-negative integer', () => {
    //   fc.assert(
    //     fc.property(, (order) => { // add the appropriate arbitraries here
    //       const result = subtotal(order); // change this to the function you are testing
    //       return result >= 0 && Number.isInteger(result); // add the property you want to verify
    //     }),
    //     { numRuns: 50 } // you can adjust the number of runs as needed
    //   );
    // });
    it('subtotal should not decrease when adding items', () => {
      fc.assert(
        fc.property(orderArb, orderItemArb, (order, newItem) => {
          const before = subtotal(order);
          const after = subtotal({ items: [...order.items, newItem] });
          return after >= before;
        }),
        { numRuns: 50 }
      );
    });

    it('discounted subtotal should be non-negative and not exceed original', () => {
      fc.assert(
        fc.property(orderArb, contextArb, (order, ctx) => {
          const pre = subtotal(order);
          const disc = discounts(order, ctx);
          return disc >= 0 && disc <= pre;
        }),
        { numRuns: 50 }
      );
    });

    it('frozen-only orders should have zero tax', () => {
      fc.assert(
        fc.property(orderArb, (order) => {
          const allFrozen = order.items.every(i => i.kind === 'frozen');
          const result = tax(order);
          return !allFrozen || result === 0;
        }),
        { numRuns: 50 }
      );
    });

    it('volume discounts should never increase subtotal', () => {
      fc.assert(
        fc.property(orderArb, contextArb, (order, ctx) => {
          const pre = subtotal(order);
          const disc = discounts(order, ctx);
          return disc <= pre;
        }),
        { numRuns: 50 }
      );
    });

    it('delivery should respect free shipping thresholds', () => {
      fc.assert(
        fc.property(orderArb, contextArb, (order, ctx) => {
          const discounted = discounts(order, ctx);
          const fee = delivery(order, ctx);

          const threshold =
            ctx.tier === 'vip' ? 3000 :
            ctx.tier === 'regular' ? 4000 : 5000;

          if (discounted >= threshold) {
            return fee === (ctx.rush ? 299 : 0);
          }
          return true;
        }),
        { numRuns: 50 }
      );
    });

    it('rush delivery should always add 2.99 surcharge', () => {
      fc.assert(
        fc.property(orderArb, contextArb, (order, ctx) => {
          const normalCtx = { ...ctx, rush: false };
          const rushCtx = { ...ctx, rush: true };
          const normalFee = delivery(order, normalCtx);
          const rushFee = delivery(order, rushCtx);
          return rushFee === normalFee + 299;
        }),
        { numRuns: 50 }
      );
    });

    it('coupon should not make discounted subtotal negative', () => {
      fc.assert(
        fc.property(orderArb, contextArb, (order, ctx) => {
          const disc = discounts(order, ctx);
          return disc >= 0;
        }),
        { numRuns: 50 }
      );
    });

    it('tax should never be negative', () => {
      fc.assert(
        fc.property(orderArb, (order) => {
          const result = tax(order);
          return result >= 0;
        }),
        { numRuns: 50 }
      );
    });

    it('delivery fee should be non-negative', () => {
      fc.assert(
        fc.property(orderArb, contextArb, (order, ctx) => {
          const fee = delivery(order, ctx);
          return fee >= 0;
        }),
        { numRuns: 50 }
      );
    });

    it('total should equal sum of discounts + tax + delivery', () => {
      fc.assert(
        fc.property(orderArb, contextArb, (order, ctx) => {
          const d = discounts(order, ctx);
          const t = tax(order, ctx);
          const f = delivery(order, ctx);
          const tot = total(order, ctx);
          return tot === d + t + f;
        }),
        { numRuns: 50 }
      );
    });

    it('total should always be non-negative', () => {
      fc.assert(
        fc.property(orderArb, contextArb, (order, ctx) => {
          const result = total(order, ctx);
          return result >= 0;
        }),
        { numRuns: 50 }
      );
    });

  });
});
