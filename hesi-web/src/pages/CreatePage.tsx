import React from 'react';
import { AiAssistantCard } from '../components/AiAssistantCard';
import { MobileShell } from '../components/MobileShell';

export const CreatePage: React.FC = () => {
  return (
    <MobileShell>
      <div className="h-[calc(100vh-56px-32px)] min-h-[560px] lg:h-[calc(100vh-56px-48px)]">
        <AiAssistantCard />
      </div>
    </MobileShell>
  );
};
