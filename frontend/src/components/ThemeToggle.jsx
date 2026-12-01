import { Moon, Sun } from 'lucide-react';
import { cn } from '@/lib/utils';
import { toggleTheme, useTheme } from '@/lib/theme';

// Sun / moon button in the top bar: switches the whole app between light and dark.
export function ThemeToggle({ className }) {
  const dark = useTheme() === 'dark';
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode';
  return (
    <button type="button" onClick={toggleTheme} aria-label={label} title={label}
      className={cn('inline-flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground', className)}>
      {dark ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
    </button>
  );
}
