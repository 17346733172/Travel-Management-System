import React from 'react';
import { ChevronLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

interface TopBarProps {
  title: string;
  showBack?: boolean;
  onBack?: () => void;
  rightSlot?: React.ReactNode;
}

export const TopBar: React.FC<TopBarProps> = ({ title, showBack = false, onBack, rightSlot }) => {
  const navigate = useNavigate();

  return (
    <div className="mb-4 flex items-center justify-between">
      <div className="flex items-center gap-2">
        {showBack && (
          <button
            type="button"
            onClick={() => (onBack ? onBack() : navigate(-1))}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 bg-white text-[#2E3750] hover:bg-gray-50"
            aria-label="返回"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
        )}
        <h1 className="text-xl font-bold tracking-tight text-[#1F2430]">{title}</h1>
      </div>

      {rightSlot && <div className="flex items-center gap-2">{rightSlot}</div>}
    </div>
  );
};
