import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import CategoryDetails from "./CategoryDetails";

beforeEach(() => { HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); }; HTMLDialogElement.prototype.close = vi.fn(); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const category = { categoryId: 3, categoryName: "餐飲", amount: 1000, percentage: 20 };
const row = (id: number, amount: number, note: string) => ({ id, amount, note, transactionDate: "2026-12-08", categoryName: "餐飲", accountName: "現金", ownership: "Shared" });
const response = (items: unknown[], total = items.length) => ({ ok: true, status: 200, json: async () => ({ items, total, page: 1, pageSize: 50 }) });
it("keeps the selected month and ownership, requests global sorting and paginates", async () => {
  const fetchMock = vi.fn().mockResolvedValueOnce(response([row(1, 900, "晚餐聚餐"), row(2, 100, "早餐")], 51)).mockResolvedValueOnce(response([row(3, 1, "其他小額餐費")], 51));
  vi.stubGlobal("fetch", fetchMock);
  render(<CategoryDetails category={category} query="year=2026&month=12&ownership=Shared" monthLabel="2026 年 12 月" revision={0} onClose={vi.fn()} />);
  await screen.findByText("晚餐聚餐");
  const url = new URL(fetchMock.mock.calls[0][0], "http://localhost");
  expect(Object.fromEntries(url.searchParams)).toMatchObject({ year: "2026", month: "12", ownership: "Shared", categoryId: "3", type: "Expense", sort: "AmountDescending", page: "1" });
  expect(screen.getAllByRole("listitem")[0]).toHaveTextContent("晚餐聚餐");
  expect(screen.getByText("共 51 筆支出")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "下一頁" }));
  await screen.findByText("其他小額餐費");
  expect(fetchMock.mock.calls[1][0]).toContain("page=2");
  expect(screen.queryByText("晚餐聚餐")).not.toBeInTheDocument();
});
it("shows an error with retry and a meaningful empty state", async () => {
  const fetchMock = vi.fn().mockRejectedValueOnce(new TypeError("offline")).mockResolvedValueOnce(response([]));
  vi.stubGlobal("fetch", fetchMock);
  render(<CategoryDetails category={category} query="year=2026&month=12" monthLabel="2026 年 12 月" revision={0} onClose={vi.fn()} />);
  await screen.findByRole("alert"); fireEvent.click(screen.getByRole("button", { name: "重新載入" }));
  await waitFor(() => expect(screen.getByText("目前沒有符合條件的支出。")).toBeInTheDocument());
});
