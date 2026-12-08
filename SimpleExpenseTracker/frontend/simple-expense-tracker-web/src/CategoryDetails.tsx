import { useEffect, useState } from "react";
import { api, type Page, type Transaction } from "./api";
import { money } from "./format";
import { ownerLabel } from "./family";
import Modal from "./Modal";
import type { CategoryStat } from "./Statistics";

export default function CategoryDetails({ category, query, monthLabel, revision, onClose }: {
  category: CategoryStat; query: string; monthLabel: string; revision: number; onClose: () => void;
}) {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<Page<Transaction>>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError(""); setResult(undefined);
    api<Page<Transaction>>(`/transactions?${query}&type=Expense&categoryId=${category.categoryId}&sort=AmountDescending&page=${page}&pageSize=50`, { signal: controller.signal })
      .then(data => { if (!controller.signal.aborted) setResult(data); })
      .catch((e: Error) => { if (e.name !== "AbortError") setError(e.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [category.categoryId, query, page, revision, retry]);
  return <Modal title={`${category.categoryName}支出明細`} onClose={onClose}>
    <p className="muted">{monthLabel} · 沿用目前歸屬篩選 · 金額由高到低</p>
    {loading ? <p role="status" className="empty">正在讀取分類明細…</p> : error ? <div className="error" role="alert">{error}<button onClick={() => error.includes("帳本已還原") ? window.location.reload() : setRetry(v => v + 1)}>重新載入</button></div> : result && <>
      <p className="category-detail-count">共 {result.total} 筆支出</p>
      {!result.items.length && <p className="empty">目前沒有符合條件的支出。</p>}
      <ol className="category-detail-list" start={(page - 1) * 50 + 1}>
        {result.items.map(t => <li key={t.id}><div className="category-detail-copy"><strong>{t.note || t.categoryName}</strong><p className="muted">{t.transactionDate.slice(0, 10).replaceAll("-", "/")} · {t.accountName} · {ownerLabel(t)}</p>{t.recurringTransactionId && <small className="recurring-badge">↻ 固定收支</small>}</div><strong className="category-detail-amount">{money(t.amount)}</strong></li>)}
      </ol>
      {result.total > 50 && <div className="pagination"><button disabled={page === 1} onClick={() => setPage(v => v - 1)}>上一頁</button><span>{page} / {Math.ceil(result.total / 50)}</span><button disabled={page * 50 >= result.total} onClick={() => setPage(v => v + 1)}>下一頁</button></div>}
    </>}
  </Modal>;
}
