import { useEffect, useState } from 'react';
import { User } from 'lucide-react';

interface ProfileAvatarProps {
  src?: string | null;
  name?: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<ProfileAvatarProps['size']>, { box: string; text: string; icon: string }> = {
  xs: { box: 'w-5 h-5 rounded-full', text: 'text-[9px]', icon: 'w-3 h-3' },
  sm: { box: 'w-8 h-8 rounded-full', text: 'text-[11px]', icon: 'w-3.5 h-3.5' },
  md: { box: 'w-12 h-12 rounded-2xl', text: 'text-sm', icon: 'w-5 h-5' },
  lg: { box: 'w-16 h-16 rounded-full', text: 'text-lg', icon: 'w-7 h-7' },
};

function getInitials(name?: string): string {
  const clean = (name || '').trim();
  if (!clean) return '';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export function ProfileAvatar({ src, name, size = 'md', className = '' }: ProfileAvatarProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const safeSrc = typeof src === 'string' && /^https:\/\//i.test(src.trim()) ? src.trim() : null;
  const styles = SIZE_CLASSES[size];
  const initials = getInitials(name);

  if (safeSrc && !failed) {
    return (
      <img
        src={safeSrc}
        alt={name || 'Pirofaayilii'}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`${styles.box} object-cover object-center border border-[#F0C65C]/65 bg-[#0F291E] shrink-0 ${className}`}
      />
    );
  }

  return (
    <div
      className={`${styles.box} digital-tile border border-[#F0C65C]/40 flex items-center justify-center shrink-0 select-none ${className}`}
      aria-hidden="true"
    >
      {initials ? (
        <span className={`font-display font-extrabold text-[#FBE28E] tracking-tight ${styles.text}`}>
          {initials}
        </span>
      ) : (
        <User className={`${styles.icon} text-[#F0C65C]`} />
      )}
    </div>
  );
}
