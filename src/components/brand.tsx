import { Dumbbell } from 'lucide-react';
import { messages } from '@/lib/messages.pt-BR';

export function Brand() {
  return (
    <div className="gg-brand">
      <span><Dumbbell size={22} aria-hidden /></span>
      {messages.app.name}
    </div>
  );
}
