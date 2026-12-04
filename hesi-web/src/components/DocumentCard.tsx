import React from 'react';
import { ChevronRight } from 'lucide-react';
import type { DocumentItem } from '../types';
import { formatDateShort, formatYuan } from '../utils/money';

const STATUS_BADGE: Record<string, string> = {
  DRAFT: 'bg-gray-100 text-gray-600',
  PENDING_APPROVAL: 'bg-amber-50 text-amber-600 border border-amber-200',
  PENDING_PAYMENT: 'bg-purple-50 text-purple-600 border border-purple-200',
  COMPLETED: 'bg-emerald-50 text-emerald-600 border border-emerald-200',
  REJECTED: 'bg-rose-50 text-rose-600 border border-rose-200',
};

export const DocumentCard: React.FC<{
  doc: DocumentItem;
  onClick: () => void;
}> = ({ doc, onClick }) => {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center justify-between rounded-xl border border-[#F0F2F7] bg-[#FAFBFE] p-3 text-left transition active:scale-[0.99]"
    >
      <div className="min-w-0 flex-1 pr-3">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-medium text-[#1F2430]">{doc.title}</span>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-gray-500">
          <span className="rounded bg-blue-50 px-1.5 py-0.5 text-[#2B62F6]">{doc.templateLabel}</span>
          <span>{doc.docNo}</span>
          <span>{formatDateShort(doc.createdAt)}</span>
          {doc.applicant && <span>· {doc.applicant.name}</span>}
        </div>
      </div>

      <div className="flex shrink-0 flex-col items-end gap-1">
        <span className="text-sm font-semibold text-[#1F2430]">{formatYuan(doc.amount)}</span>
        <div className="flex items-center gap-1">
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${
              STATUS_BADGE[doc.status] || 'bg-gray-100 text-gray-600'
            }`}
          >
            {doc.statusLabel}
          </span>
          <ChevronRight className="h-3.5 w-3.5 text-gray-300" />
        </div>
      </div>
    </button>
  );
};
