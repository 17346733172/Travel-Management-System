import React from 'react';

export const EmptyDocumentSvg: React.FC<{ text?: string }> = ({ text = '暂无单据' }) => {
  return (
    <div className="flex flex-col items-center justify-center py-6">
      <svg width="88" height="84" viewBox="0 0 88 84" fill="none" xmlns="http://www.w3.org/2000/svg">
        {/* 蓝色与绿色环绕丝带 */}
        <path
          d="M16 48C14 34 26 16 49 14C63 13 72 19 74 26"
          stroke="#2B62F6"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <path
          d="M72 44C71 58 55 71 34 70C23 69 17 62 16 54"
          stroke="#22C55E"
          strokeWidth="5"
          strokeLinecap="round"
        />
        {/* 蓝底手托起纸张 */}
        <path
          d="M34 65C34 59 39 50 45 48C48 47 50 51 48 56L54 57C56 59 54 66 47 67L34 65Z"
          fill="#2B62F6"
        />
        {/* 浅蓝倾斜单据卡片 */}
        <g transform="rotate(-6 44 40)">
          <rect x="26" y="18" width="36" height="44" rx="4" fill="#DCE8FF" stroke="#93B4FD" strokeWidth="1.5" />
          <rect x="33" y="26" width="22" height="7" rx="2" fill="#3B82F6" />
          <rect x="33" y="38" width="22" height="3" rx="1.5" fill="#FFFFFF" />
          <rect x="33" y="45" width="16" height="3" rx="1.5" fill="#FFFFFF" />
          <rect x="33" y="52" width="12" height="3" rx="1.5" fill="#FFFFFF" />
        </g>
      </svg>
      <span className="mt-1 text-xs text-[#9CA3AF]">{text}</span>
    </div>
  );
};
