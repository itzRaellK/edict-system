import { themeOrder, useTheme } from '../design-system/theme';
import { Button, type ButtonSize } from '../design-system/primitives';

const labels = { 'dark-gray': 'Dark Gray', 'dark-blue': 'Dark Blue', light: 'Light' };
export function ThemeSettings({size='md'}:{size?:ButtonSize}) {
  const { theme, cycleTheme, transitioning } = useTheme();
  const next = themeOrder[(themeOrder.indexOf(theme) + 1) % themeOrder.length];
  return <Button iconOnly size={size} className={`theme-toggle ${transitioning ? 'theme-changing' : ''}`} label="Alternar tema" title={`${labels[theme]} → ${labels[next]}`} icon="palette" onClick={cycleTheme} aria-busy={transitioning} />;
}
