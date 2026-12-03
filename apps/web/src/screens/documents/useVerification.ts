/**
 * What has actually been verified, from the API (Verification status and the Dashboard):
 * the account (GET …/account), documents (GET …/documents, with the shared counting rule),
 * the bank connection (GET …/bank) and Anika's payslip check (the live estimate's income status).
 */
import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { accountStatus, bankConnection } from '../../integrations/lumio/client';
import type { AccountStatus, BankConnectionView } from '../../integrations/lumio/types';
import { storedKinds, useDocuments } from './documentStore';
import { allDocs, buildDocGroups, documentProgress } from './requiredDocs';

export type CheckState = 'done' | 'todo' | 'review' | 'optional' | 'unknown';

export function useVerification() {
  const { state, assessment } = useApp();
  const { docs } = useDocuments();
  const [account, setAccount] = useState<AccountStatus | null | undefined>(undefined);
  const [bank, setBank] = useState<BankConnectionView | null | undefined>(undefined);

  useEffect(() => {
    let live = true;
    accountStatus().then(a => { if (live) setAccount(a); }).catch(() => { if (live) setAccount(null); });
    bankConnection().then(b => { if (live) setBank(b); }).catch(() => { if (live) setBank(null); });
    return () => { live = false; };
  }, []);

  const groups = useMemo(() => buildDocGroups(state, assessment, storedKinds(docs)), [state, assessment, docs]);
  const progress = useMemo(() => documentProgress(groups), [groups]);
  const hasPayslipsDoc = allDocs(groups).some(d => d.id === 'payslips');
  const income = assessment?.income.status ?? 'unverified';
  const statementsKind = state.loanUse === 'business' ? 'biz_bank_statements' : 'bank_statements';
  const statements = (docs ?? []).filter(d => d.kind === statementsKind).length;

  const accountState: CheckState = account === undefined ? 'unknown' : account?.verified ? 'done' : 'todo';
  const docsState: CheckState = docs === null ? 'unknown' : progress.outstanding.length ? 'todo' : 'done';
  const payslipState: CheckState = !hasPayslipsDoc ? 'optional'
    : income === 'verified' ? 'done'
    : income === 'unverified' ? 'todo'
    : 'review';
  const bankState: CheckState = bank === undefined ? 'unknown' : bank?.status === 'connected' || statements > 0 ? 'done' : 'optional';

  return {
    account, bank, docs, groups, progress, income, hasPayslipsDoc, statements,
    states: { account: accountState, documents: docsState, payslips: payslipState, bank: bankState },
    loading: account === undefined || bank === undefined || docs === null,
  };
}
