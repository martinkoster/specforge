// SPDX-License-Identifier: Apache-2.0
// Large interactive card (start wizard, US-017; intent start options, US-131): the title is the accessible name, the
// explanation its description. Without a handler the card is disabled with the reason as tooltip.
import type { LucideIcon } from 'lucide-react';
import { Icon } from './icons.js';

const UNAVAILABLE = 'Not available yet';

export interface StartCardProps {
  id: string;
  icon: LucideIcon;
  title: string;
  text: string;
  onClick?: () => void;
  /** Why the card is disabled (e.g. limited mode); defaults to "Not available yet". */
  disabledReason?: string | null;
}

export function StartCard({ id, icon, title, text, onClick, disabledReason }: StartCardProps) {
  const disabled = !onClick || !!disabledReason;
  return (
    <button
      type="button"
      className="start-card"
      aria-labelledby={`start-${id}-title`}
      aria-describedby={`start-${id}-text`}
      disabled={disabled}
      title={disabled ? (disabledReason ?? UNAVAILABLE) : undefined}
      onClick={() => onClick?.()}
    >
      <Icon icon={icon} size={24} className="start-card-icon" />
      <span id={`start-${id}-title`} className="start-card-title">
        {title}
      </span>
      <span id={`start-${id}-text`} className="start-card-text">
        {text}
      </span>
    </button>
  );
}
