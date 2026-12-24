/**
 * The Customer page: recorded customers need no service, and the decision shown is the API's
 * own (roadmap Q14, finding N6) unless the visitor has changed the inputs.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ScoreError } from "@/services/score";
import { usePipelineStore } from "@/stores/pipelineStore";
import { loadResults, stubLayout } from "@/test/results";
import Customer from "./Customer";

const scoreCustomer = vi.hoisted(() => vi.fn());
vi.mock("@/services/score", async (original) => ({
  ...(await original<typeof import("@/services/score")>()),
  scoreCustomer,
}));

const results = loadResults();
const answer = (over = {}) => ({
  probability: 0.3, prediction: 1, risk_level: "HIGH RISK", threshold_used: 0.18, shap_values: { tenure: 0.5 }, ...over,
});
const show = (search = "") => render(<MemoryRouter initialEntries={[`/customer${search}`]}><Customer /></MemoryRouter>);
const edit = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const score = () => fireEvent.click(screen.getByRole("button", { name: "Score this customer" }));

beforeEach(() => {
  stubLayout();
  usePipelineStore.setState({ phase: "complete", results, resultsSource: "snapshot" });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  scoreCustomer.mockReset();
});

describe("recorded customers", () => {
  it("are shown at once, with what really happened", () => {
    show();
    expect(screen.getByText("Contact this customer.")).toBeTruthy();
    expect(screen.getByText(/real customer from the held-out data/)).toBeTruthy();
    expect(scoreCustomer).not.toHaveBeenCalled();
  });

  it("can be switched", () => {
    show();
    const safe = results.customer_shap.find((r) => r.prediction === 0)!;
    edit(/recorded customer/, String(safe.index));
    expect(screen.getByText("Leave this customer alone.")).toBeTruthy();
    expect(screen.getByLabelText("Months as a customer")).toHaveValue(String(safe.customer.tenure));
  });
});

describe("a customer the visitor describes", () => {
  it("has a total that follows the months and the monthly charge, until the visitor types one", async () => {
    scoreCustomer.mockResolvedValue(answer());
    show();
    edit(/Monthly charge/, "80.5");
    edit(/Months as a customer/, "3");
    expect(screen.getByLabelText(/Total charged/)).toHaveValue("241.5");
    edit(/Months as a customer/, "x");
    expect(screen.getByLabelText(/Total charged/)).toHaveValue("241.5");
    edit(/Months as a customer/, "4");
    edit(/Total charged/, "300");
    score();
    await vi.waitFor(() => expect(scoreCustomer).toHaveBeenCalled());
    expect(scoreCustomer.mock.calls[0][0]).toMatchObject({ tenure: 4, MonthlyCharges: 80.5, TotalCharges: 300 });
  });

  it("is sent with the edited values, and services follow the internet choice", async () => {
    scoreCustomer.mockResolvedValue(answer());
    show();
    edit(/Months as a customer/, "7");
    edit(/^Internet service/, "No");
    expect(screen.getByText(/You changed the customer/)).toBeTruthy();
    score();
    await vi.waitFor(() => expect(screen.getByText("30.0%")).toBeTruthy());
    const sent = scoreCustomer.mock.calls[0][0];
    expect(sent).toMatchObject({ tenure: 7, InternetService: "No", TechSupport: "No internet service" });
    expect(sent).not.toHaveProperty("Churn");
    expect(screen.queryByText(/real customer/)).toBeNull();
  });

  it.each([
    [{ probability: 0.1, prediction: 1, threshold_used: 0.07 }, "Contact this customer."],
    [{ probability: 0.4, prediction: 0, threshold_used: 0.5 }, "Leave this customer alone."],
  ])("gets the decision the API made: %o", async (over, text) => {
    scoreCustomer.mockResolvedValue(answer(over));
    show();
    score();
    await vi.waitFor(() => expect(screen.getByText(`${(over.probability * 100).toFixed(1)}%`)).toBeTruthy());
    expect(screen.getByText(text)).toBeTruthy();
  });

  it("gets the decision for the visitor's own inputs when they changed them", async () => {
    scoreCustomer.mockResolvedValue(answer({ probability: 0.3, prediction: 1 }));
    show("?success=10"); // the line moves to 53%
    score();
    await vi.waitFor(() => expect(screen.getByText("30.0%")).toBeTruthy());
    expect(screen.getByText("Leave this customer alone.")).toBeTruthy();
  });

  it("is refused before sending when a number cannot be used", () => {
    show();
    edit(/Months as a customer/, "90");
    expect(screen.getByRole("alert").textContent).toMatch(/0 to 72/);
    expect(screen.getByRole("button", { name: "Score this customer" })).toBeDisabled();
  });
});

describe("when the service is slow or away", () => {
  it("says it is waking after four seconds", async () => {
    vi.useFakeTimers();
    scoreCustomer.mockReturnValue(new Promise(() => {}));
    show();
    score();
    expect(screen.queryByText(/about a minute/)).toBeNull();
    await vi.advanceTimersByTimeAsync(4100);
    expect(screen.getByText(/about a minute/)).toBeTruthy();
  });

  it.each([["unreachable", /could not be reached/], ["busy", /Wait a minute/]] as const)("explains %s and offers a retry", async (problem, text) => {
    scoreCustomer.mockRejectedValueOnce(new ScoreError(problem)).mockResolvedValue(answer());
    show();
    score();
    expect((await screen.findByRole("alert")).textContent).toMatch(text);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await vi.waitFor(() => expect(screen.getByText("30.0%")).toBeTruthy());
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
