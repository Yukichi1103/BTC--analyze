import { expect, test } from "vitest";
import { rsi } from "./analysis";

test("Wilder RSIの初期平均と次の平滑化を手計算値で確認する", () => {
  expect(rsi([10, 12, 11, 14], 3)).toBeCloseTo(83.333333, 5);
  expect(rsi([10, 12, 11, 14, 12], 3)).toBeCloseTo(55.555556, 5);
  expect(rsi([10, 10, 10, 10], 3)).toBe(50);
  expect(rsi([10, 12, 11], 3)).toBeNull();
});
