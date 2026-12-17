import * as matchers from "@testing-library/jest-dom/matchers";
import type {} from "@testing-library/jest-dom/vitest"; // matcher types only

// Extend the global `expect` the test files actually call (globals: true).
// "@testing-library/jest-dom/vitest" extends whatever `import { expect } from
// "vitest"` gives it, and in some runs that was not the same instance: every
// jest-dom matcher then failed with "Invalid Chai property".
expect.extend(matchers);
