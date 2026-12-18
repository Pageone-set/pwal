/**
 * Decides what to do with a new capture given nearby inbox items and transactions. Pure.
 *
 * Order (CLAUDE.md → dedup):
 *  1. Idempotency is handled by the caller (external_id UNIQUE, INSERT OR IGNORE).
 *  2. Transfer-leg merge: two captures for the two sides of one move between own accounts
 *     (same amount, ±10 min) become ONE pending TRANSFER.
 *  3. Fuzzy duplicate: same amount, ±10 min of an existing transaction → DUPLICATE.
 *  4. Otherwise a new PENDING item.
 */

export const MATCH_WINDOW_MS = 10 * 60 * 1000;

type Kind = 'INCOME' | 'EXPENSE' | 'TRANSFER';

export interface CaptureCandidate {
  /** Channel it came from; the same movement seen by two channels is collapsed. */
  source: string;
  type: Kind;
  amount: number;
  adminFee: number;
  accountId: string | null;
  toAccountId: string | null;
  date: number;
  confidence: number;
}

export interface OpenPending {
  id: string;
  source: string;
  type: Kind;
  amount: number;
  admin_fee: number;
  account_id: string | null;
  to_account_id: string | null;
  transaction_date: number;
  confidence_score: number;
}

export interface NearbyTx {
  id: string;
  type: string;
  amount: number;
  account_id: string;
  to_account_id: string | null;
  transaction_date: number;
}

/** The two legs of a transfer, from either kind of capture. */
interface Legs {
  from: string | null;
  to: string | null;
}

function legsOf(t: {
  type: Kind;
  accountId: string | null;
  toAccountId: string | null;
}): Legs | null {
  if (t.type === 'TRANSFER') return { from: t.accountId, to: t.toAccountId };
  if (t.type === 'EXPENSE') return { from: t.accountId, to: null };
  return { from: null, to: t.accountId }; // INCOME
}

const agrees = (a: string | null, b: string | null) => a === null || b === null || a === b;

/**
 * Combines two legs when they can describe one own-account transfer. At least one side
 * must be a TRANSFER already, or they must be an EXPENSE and an INCOME on two different
 * own accounts. Returns null when they cannot be the same move.
 */
export function combineLegs(
  a: { type: Kind; accountId: string | null; toAccountId: string | null },
  b: { type: Kind; accountId: string | null; toAccountId: string | null },
): Legs | null {
  const la = legsOf(a);
  const lb = legsOf(b);
  if (!la || !lb) return null;
  const anyTransfer = a.type === 'TRANSFER' || b.type === 'TRANSFER';
  const expenseIncome =
    (a.type === 'EXPENSE' && b.type === 'INCOME') || (a.type === 'INCOME' && b.type === 'EXPENSE');
  if (!anyTransfer && !expenseIncome) return null;
  if (!agrees(la.from, lb.from) || !agrees(la.to, lb.to)) return null;
  const from = la.from ?? lb.from;
  const to = la.to ?? lb.to;
  if (from !== null && from === to) return null;
  // Two plain legs must name both sides, otherwise it is just two unrelated movements.
  if (!anyTransfer && (from === null || to === null)) return null;
  return { from, to };
}

export type ImportPlan =
  | { kind: 'insert' }
  | {
      kind: 'merge';
      pendingId: string;
      accountId: string | null;
      toAccountId: string | null;
      adminFee: number;
      confidence: number;
    }
  | { kind: 'corroborate'; pendingId: string; confidence: number }
  | { kind: 'duplicate'; transactionId: string };

const near = (a: number, b: number) => Math.abs(a - b) <= MATCH_WINDOW_MS;

export function planImport(
  c: CaptureCandidate,
  pending: readonly OpenPending[],
  txs: readonly NearbyTx[],
): ImportPlan {
  // 2a. Same movement already staged from the OTHER channel (notification vs email): keep
  //     one item and raise its confidence. Same channel twice is two real payments.
  const echo = pending.find(
    (p) =>
      p.source !== c.source &&
      p.type === c.type &&
      p.amount === c.amount &&
      near(p.transaction_date, c.date) &&
      agrees(p.account_id, c.accountId) &&
      agrees(p.to_account_id, c.toAccountId),
  );
  if (echo) {
    return {
      kind: 'corroborate',
      pendingId: echo.id,
      confidence: Math.min(1, Math.max(echo.confidence_score, c.confidence) + 0.15),
    };
  }

  // 2b. Merge with the other leg of the same transfer (closest in time first).
  const legsCandidates = pending
    .filter((p) => p.amount === c.amount && near(p.transaction_date, c.date))
    .sort((x, y) => Math.abs(x.transaction_date - c.date) - Math.abs(y.transaction_date - c.date));
  for (const p of legsCandidates) {
    const legs = combineLegs(c, {
      type: p.type,
      accountId: p.account_id,
      toAccountId: p.to_account_id,
    });
    if (legs) {
      return {
        kind: 'merge',
        pendingId: p.id,
        accountId: legs.from,
        toAccountId: legs.to,
        // The fee is charged on the sending side; keep whichever leg reported one.
        adminFee: Math.max(p.admin_fee, c.adminFee),
        // Two independent sources agreeing raise confidence.
        confidence: Math.min(1, Math.max(p.confidence_score, c.confidence) + 0.1),
      };
    }
  }

  // 3. Fuzzy duplicate of a recorded transaction; prefer one on the same account.
  const sameAmount = txs.filter((t) => t.amount === c.amount && near(t.transaction_date, c.date));
  const touches = (t: NearbyTx) =>
    [c.accountId, c.toAccountId].some(
      (id) => id !== null && (id === t.account_id || id === t.to_account_id),
    );
  const dup = sameAmount.find(touches) ?? sameAmount[0];
  if (dup) return { kind: 'duplicate', transactionId: dup.id };

  return { kind: 'insert' };
}
