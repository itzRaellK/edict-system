import { themeOrder, useTheme } from '../design-system/theme';
import { IconButton } from '../design-system/primitives';

const labels = { 'dark-gray': 'Dark Gray', 'dark-blue': 'Dark Blue', light: 'Light' };
export function ThemeSettings() {
  const { theme, cycleTheme, transitioning } = useTheme();
  const next = themeOrder[(themeOrder.indexOf(theme) + 1) % themeOrder.length];
  return <IconButton className={`theme-toggle ${transitioning ? 'theme-changing' : ''}`} label="Alternar tema" title={`${labels[theme]} → ${labels[next]}`} icon="palette" onClick={cycleTheme} aria-busy={transitioning} />;
}
