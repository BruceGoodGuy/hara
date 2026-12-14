/**
 * @hara/core — pure domain logic (targets, macros, menu solver, scaling).
 * Rule: no I/O, no network, no global clock. Everything here is deterministic
 * and unit-tested, so it can run in the API Worker and in the browser.
 */
export * from "./targets";
export * from "./adaptive";
export * from "./portions";
export * from "./quota";
export * from "./recipes";
export * from "./menu";
export * from "./rebalance";
