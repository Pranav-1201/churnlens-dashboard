import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { DEFAULT_CUSTOMER_FEATURES } from "@/types/api";
import { scoreCustomer } from "./score";

const answer = { probability: 0.4, prediction: 1, risk_level: "HIGH RISK", threshold_used: 0.18, shap_values: {} };
const reply = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });
const fetchMock = vi.fn();
const quick = { deadline: 200, pause: 1 };

beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
});

describe("scoring one customer", () => {
  it("returns the API's answer unchanged", async () => {
    fetchMock.mockResolvedValue(reply(200, answer));
    expect(await scoreCustomer(DEFAULT_CUSTOMER_FEATURES, quick)).toEqual(answer);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual(DEFAULT_CUSTOMER_FEATURES);
  });

  it("waits for a sleeping service", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("refused")).mockResolvedValueOnce(reply(503)).mockResolvedValue(reply(200, answer));
    expect(await scoreCustomer(DEFAULT_CUSTOMER_FEATURES, quick)).toEqual(answer);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("gives up at the deadline", async () => {
    fetchMock.mockRejectedValue(new TypeError("refused"));
    await expect(scoreCustomer(DEFAULT_CUSTOMER_FEATURES, { deadline: 30, pause: 5 })).rejects.toMatchObject({ problem: "unreachable" });
  });

  it.each([[429, "busy"], [422, "invalid"], [500, "failed"]])("does not repeat a %i answer", async (status, problem) => {
    fetchMock.mockResolvedValue(reply(status));
    await expect(scoreCustomer(DEFAULT_CUSTOMER_FEATURES, quick)).rejects.toMatchObject({ problem });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
